import { LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function HrProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleRevokeAndLogout = async () => {
    try {
      await apiRequest('/auth/revoke-sessions', { method: 'POST' });
    } catch {
      // Proceed with local sign out even if token already expired
    }
    await logout();
    navigate('/hr/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My HR Profile"
        description="Your HR Interview Staff identity, role scope, and granted interview permissions."
        breadcrumbs={[
          { label: 'Interview Dashboard', to: '/hr/dashboard' },
          { label: 'My HR Profile' },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#2563EB]" />
            HR Staff Account Details
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs sm:grid-cols-2">
          <div>
            <p className="text-[#64748B]">HR Employee ID</p>
            <p className="font-mono font-semibold text-[#0F172A]">
              {user?.hrEmployeeId || '—'}
            </p>
          </div>
          <div>
            <p className="text-[#64748B]">Full Name</p>
            <p className="font-semibold text-[#0F172A]">{user?.fullName || '—'}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Official Email</p>
            <p className="font-medium text-[#0F172A]">{user?.email}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Designation</p>
            <p className="font-medium text-[#0F172A]">{user?.designation || 'HR Interview Staff'}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Role</p>
            <Badge variant="info">{user?.role}</Badge>
          </div>
          <div>
            <p className="text-[#64748B]">Last Login</p>
            <p className="text-[#0F172A]">
              {user?.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Current session'}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
            Assigned Interview Permissions ({user?.permissions?.length || 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(user?.permissions || []).map((perm) => (
              <Badge key={perm} variant="default">
                {perm}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-[#64748B]">
            Access is strictly scoped to Interview Management. Onboarding, Student Profiles, Offer
            Letters, and Company Settings are restricted to Company Administrators.
          </p>
          <Button variant="outline" size="sm" onClick={() => void handleRevokeAndLogout()}>
            <LogOut className="h-3.5 w-3.5" />
            Sign Out &amp; Revoke Sessions
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
