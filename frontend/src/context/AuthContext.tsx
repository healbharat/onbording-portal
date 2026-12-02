import * as React from 'react';
import type { CandidateRecord, SetupStep, UserRecord } from '@workdesk/shared';
import { useQueryClient } from '@tanstack/react-query';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { ApiClientError, apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';

export interface SessionSnapshot {
  user: UserRecord;
  candidate: CandidateRecord | null;
  setupStep: SetupStep;
}

export interface AuthState {
  firebaseUser: FirebaseUser | null;
  user: UserRecord | null;
  candidate: CandidateRecord | null;
  setupStep: SetupStep | null;
  loading: boolean;
  accountDisabled: boolean;
  error: string | null;
  refreshSession: (forceTokenRefresh?: boolean) => Promise<SessionSnapshot | null>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [firebaseUser, setFirebaseUser] = React.useState<FirebaseUser | null>(null);
  const [user, setUser] = React.useState<UserRecord | null>(null);
  const [candidate, setCandidate] = React.useState<CandidateRecord | null>(null);
  const [setupStep, setSetupStep] = React.useState<SetupStep | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [accountDisabled, setAccountDisabled] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fetchSeqRef = React.useRef(0);

  const fetchBackendProfile = React.useCallback(
    async (forceTokenRefresh = false): Promise<SessionSnapshot | null> => {
      const seq = ++fetchSeqRef.current;

      if (!auth.currentUser) {
        setUser(null);
        setCandidate(null);
        setSetupStep(null);
        setAccountDisabled(false);
        setLoading(false);
        return null;
      }

      try {
        setError(null);
        const res = await apiRequest<SessionSnapshot>(
          '/auth/me',
          {},
          { forceRefreshToken: forceTokenRefresh }
        );

        // Discard stale responses if a newer fetch started while this one was in flight
        if (seq !== fetchSeqRef.current) {
          return res.data;
        }

        setUser(res.data.user);
        setCandidate(res.data.candidate);
        setSetupStep(res.data.setupStep);
        setAccountDisabled(res.data.user.accountStatus !== 'ACTIVE');
        return res.data;
      } catch (err) {
        if (seq !== fetchSeqRef.current) {
          return null;
        }
        if (err instanceof ApiClientError && err.code === 'ACCOUNT_DISABLED') {
          setAccountDisabled(true);
          setUser(null);
          setCandidate(null);
        } else if (
          err instanceof ApiClientError &&
          (err.status === 401 || err.code === 'SESSION_REVOKED')
        ) {
          await signOut(auth);
          queryClient.clear();
          setUser(null);
          setCandidate(null);
          setSetupStep(null);
        } else {
          setError(err instanceof Error ? err.message : 'Failed to load session');
        }
        return null;
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [queryClient]
  );

  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        setLoading(true);
        await fetchBackendProfile(false);
      } else {
        fetchSeqRef.current++;
        queryClient.clear();
        setUser(null);
        setCandidate(null);
        setSetupStep(null);
        setAccountDisabled(false);
        setLoading(false);
      }
    });
    return () => unsub();
  }, [fetchBackendProfile, queryClient]);

  const logout = React.useCallback(async () => {
    fetchSeqRef.current++;
    await signOut(auth);
    queryClient.clear();
    setUser(null);
    setCandidate(null);
    setSetupStep(null);
    setAccountDisabled(false);
  }, [queryClient]);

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
