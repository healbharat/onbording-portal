import * as React from 'react';
import type { CandidateRecord, SetupStep, UserRecord } from '@workdesk/shared';
import { onIdTokenChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { ApiClientError, apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';

export interface AuthState {
  firebaseUser: FirebaseUser | null;
  user: UserRecord | null;
  candidate: CandidateRecord | null;
  setupStep: SetupStep | null;
  loading: boolean;
  accountDisabled: boolean;
  error: string | null;
  refreshSession: (forceTokenRefresh?: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = React.useState<FirebaseUser | null>(null);
  const [user, setUser] = React.useState<UserRecord | null>(null);
  const [candidate, setCandidate] = React.useState<CandidateRecord | null>(null);
  const [setupStep, setSetupStep] = React.useState<SetupStep | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [accountDisabled, setAccountDisabled] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const fetchBackendProfile = React.useCallback(async (forceTokenRefresh = false) => {
    if (!auth.currentUser) {
      setUser(null);
      setCandidate(null);
      setSetupStep(null);
      setAccountDisabled(false);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const res = await apiRequest<{
        user: UserRecord;
        candidate: CandidateRecord | null;
        setupStep: SetupStep;
      }>('/auth/me', {}, { forceRefreshToken: forceTokenRefresh });

      setUser(res.data.user);
      setCandidate(res.data.candidate);
      setSetupStep(res.data.setupStep);
      setAccountDisabled(res.data.user.accountStatus !== 'ACTIVE');
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'ACCOUNT_DISABLED') {
        setAccountDisabled(true);
        setUser(null);
        setCandidate(null);
      } else if (err instanceof ApiClientError && (err.status === 401 || err.code === 'SESSION_REVOKED')) {
        await signOut(auth);
        setUser(null);
        setCandidate(null);
        setSetupStep(null);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load session');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        setLoading(true);
        await fetchBackendProfile(false);
      } else {
        setUser(null);
        setCandidate(null);
        setSetupStep(null);
        setAccountDisabled(false);
        setLoading(false);
      }
    });
    return () => unsub();
  }, [fetchBackendProfile]);

  const logout = React.useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setCandidate(null);
    setSetupStep(null);
    setAccountDisabled(false);
  }, []);

  const value = React.useMemo<AuthState>(
    () => ({
      firebaseUser,
      user,
      candidate,
      setupStep,
      loading,
      accountDisabled,
      error,
      refreshSession: fetchBackendProfile,
      logout,
    }),
    [firebaseUser, user, candidate, setupStep, loading, accountDisabled, error, fetchBackendProfile, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
