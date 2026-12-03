import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { AppRole } from '@workdesk/shared';
import { useAuth } from '@/context/AuthContext';
import { Skeleton } from '@/components/ui/Skeleton';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
      <div className="w-full max-w-sm space-y-3 rounded-md border border-[#E2E8F0] bg-white p-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}

export function ProtectedRoute({
  allowedRole,
  requireSetupComplete = false,
}: {
  allowedRole: AppRole | AppRole[];
  requireSetupComplete?: boolean;
}) {
  const { firebaseUser, user, loading, accountDisabled } = useAuth();
  const location = useLocation();
  const allowedRoles = Array.isArray(allowedRole) ? allowedRole : [allowedRole];

  if (loading) {
    return <FullPageLoader />;
  }

  if (accountDisabled) {
    return <Navigate to="/account-disabled" replace />;
  }

  if (!firebaseUser || !user) {
    const primary = allowedRoles[0];
    const loginPath =
      primary === 'ADMIN'
        ? '/admin/login'
        : primary === 'INTERVIEW_HR'
        ? '/hr/login'
        : '/student/login';
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  if (user.accountStatus !== 'ACTIVE') {
    return <Navigate to="/account-disabled" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  if (user.role === 'STUDENT' && requireSetupComplete) {
    if (!user.emailVerified) {
      return <Navigate to="/student/setup/verify-email" replace />;
    }
    if (user.mustChangePassword) {
      return <Navigate to="/student/setup/change-password" replace />;
    }
    if (!user.profileCompleted) {
      return <Navigate to="/student/setup/profile" replace />;
    }
  }

  return <Outlet />;
}
