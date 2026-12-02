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
  allowedRole: AppRole;
  requireSetupComplete?: boolean;
}) {
  const { firebaseUser, user, loading, accountDisabled } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageLoader />;
  }

  if (accountDisabled) {
    return <Navigate to="/account-disabled" replace />;
  }

  if (!firebaseUser || !user) {
    const loginPath = allowedRole === 'ADMIN' ? '/admin/login' : '/student/login';
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  if (user.accountStatus !== 'ACTIVE') {
    return <Navigate to="/account-disabled" replace />;
  }

  if (user.role !== allowedRole) {
    return <Navigate to="/unauthorized" replace />;
  }

  if (allowedRole === 'STUDENT' && requireSetupComplete) {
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
