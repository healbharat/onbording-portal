import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/auth/RouteGuards';
import { Skeleton } from '@/components/ui/Skeleton';
import { AuthProvider } from '@/context/AuthContext';
import { AdminLayout } from '@/layouts/AdminLayout';
import { StudentLayout } from '@/layouts/StudentLayout';
import { StudentSetupLayout } from '@/layouts/StudentSetupLayout';

// Auth & Public (lazy-loaded for code splitting)
const LandingRedirectPage = React.lazy(() =>
  import('@/pages/auth/StatusPages').then((m) => ({ default: m.LandingRedirectPage }))
);
const LoginPage = React.lazy(() =>
  import('@/pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const ForgotPasswordPage = React.lazy(() =>
  import('@/pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = React.lazy(() =>
  import('@/pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const VerifyEmailCallbackPage = React.lazy(() =>
  import('@/pages/auth/StatusPages').then((m) => ({ default: m.VerifyEmailCallbackPage }))
);
const UnauthorizedPage = React.lazy(() =>
  import('@/pages/auth/StatusPages').then((m) => ({ default: m.UnauthorizedPage }))
);
const AccountDisabledPage = React.lazy(() =>
  import('@/pages/auth/StatusPages').then((m) => ({ default: m.AccountDisabledPage }))
);
const VerifyDocumentPage = React.lazy(() =>
  import('@/pages/public/VerifyDocumentPage').then((m) => ({ default: m.VerifyDocumentPage }))
);

// Student Setup & Portal
const VerifyEmailStepPage = React.lazy(() =>
  import('@/pages/student/VerifyEmailStepPage').then((m) => ({ default: m.VerifyEmailStepPage }))
);
const ChangePasswordStepPage = React.lazy(() =>
  import('@/pages/student/ChangePasswordStepPage').then((m) => ({
    default: m.ChangePasswordStepPage,
  }))
);
const ProfileWizardStepPage = React.lazy(() =>
  import('@/pages/student/ProfileWizardStepPage').then((m) => ({
    default: m.ProfileWizardStepPage,
  }))
);
const StudentDashboardPage = React.lazy(() =>
  import('@/pages/student/StudentDashboardPage').then((m) => ({ default: m.StudentDashboardPage }))
);
const StudentProfilePage = React.lazy(() =>
  import('@/pages/student/StudentProfilePage').then((m) => ({ default: m.StudentProfilePage }))
);
const StudentSettingsPage = React.lazy(() =>
  import('@/pages/student/StudentSettingsPage').then((m) => ({ default: m.StudentSettingsPage }))
);
const StudentNotificationsPage = React.lazy(() =>
  import('@/pages/student/StudentNotificationsPage').then((m) => ({
    default: m.StudentNotificationsPage,
  }))
);
const StudentOnboardingPage = React.lazy(() =>
  import('@/pages/student/StudentOnboardingPage').then((m) => ({
    default: m.StudentOnboardingPage,
  }))
);
const StudentOfferLetterPage = React.lazy(() =>
  import('@/pages/student/StudentOfferLetterPage').then((m) => ({
    default: m.StudentOfferLetterPage,
  }))
);
const StudentDocumentsPage = React.lazy(() =>
  import('@/pages/student/StudentDocumentsPage').then((m) => ({ default: m.StudentDocumentsPage }))
);
const StudentAgreementsPage = React.lazy(() =>
  import('@/pages/student/StudentAgreementsPage').then((m) => ({
    default: m.StudentAgreementsPage,
  }))
);
const StudentPoliciesPage = React.lazy(() =>
  import('@/pages/student/StudentPoliciesPage').then((m) => ({ default: m.StudentPoliciesPage }))
);
const StudentRecordsPage = React.lazy(() =>
  import('@/pages/student/StudentRecordsPage').then((m) => ({ default: m.StudentRecordsPage }))
);
const StudentSupportPage = React.lazy(() =>
  import('@/pages/student/StudentSupportPage').then((m) => ({ default: m.StudentSupportPage }))
);
const StudentExitRequestPage = React.lazy(() =>
  import('@/pages/student/StudentExitRequestPage').then((m) => ({
    default: m.StudentExitRequestPage,
  }))
);

// Admin Portal
const AdminDashboardPage = React.lazy(() =>
  import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AllCandidatesPage = React.lazy(() =>
  import('@/pages/admin/AllCandidatesPage').then((m) => ({ default: m.AllCandidatesPage }))
);
const CreateCandidatePage = React.lazy(() =>
  import('@/pages/admin/CreateCandidatePage').then((m) => ({ default: m.CreateCandidatePage }))
);
const CandidateDetailPage = React.lazy(() =>
  import('@/pages/admin/CandidateDetailPage').then((m) => ({ default: m.CandidateDetailPage }))
);
const DepartmentsPage = React.lazy(() =>
  import('@/pages/admin/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage }))
);
const BatchesPage = React.lazy(() =>
  import('@/pages/admin/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const AuditLogsPage = React.lazy(() =>
  import('@/pages/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const CompanySettingsPage = React.lazy(() =>
  import('@/pages/admin/CompanySettingsPage').then((m) => ({ default: m.CompanySettingsPage }))
);
const AdminAccountSettingsPage = React.lazy(() =>
  import('@/pages/admin/AdminAccountSettingsPage').then((m) => ({
    default: m.AdminAccountSettingsPage,
  }))
);
const AdminNotificationsPage = React.lazy(() =>
  import('@/pages/admin/AdminAccountSettingsPage').then((m) => ({
    default: m.AdminNotificationsPage,
  }))
);
const OnboardingManagementPage = React.lazy(() =>
  import('@/pages/admin/OnboardingManagementPage').then((m) => ({
    default: m.OnboardingManagementPage,
  }))
);
const OnboardingSetupCenterPage = React.lazy(() =>
  import('@/pages/admin/OnboardingSetupCenterPage').then((m) => ({
    default: m.OnboardingSetupCenterPage,
  }))
);
const OfferLettersPage = React.lazy(() =>
  import('@/pages/admin/OfferLettersPage').then((m) => ({ default: m.OfferLettersPage }))
);
const WorkflowsPage = React.lazy(() =>
  import('@/pages/admin/WorkflowsPage').then((m) => ({ default: m.WorkflowsPage }))
);
const DocumentsVerificationPage = React.lazy(() =>
  import('@/pages/admin/DocumentsVerificationPage').then((m) => ({
    default: m.DocumentsVerificationPage,
  }))
);
const AgreementsPage = React.lazy(() =>
  import('@/pages/admin/AgreementsPage').then((m) => ({ default: m.AgreementsPage }))
);
const PoliciesPage = React.lazy(() =>
  import('@/pages/admin/PoliciesPage').then((m) => ({ default: m.PoliciesPage }))
);
const EmailManagementPage = React.lazy(() =>
  import('@/pages/admin/EmailManagementPage').then((m) => ({ default: m.EmailManagementPage }))
);
const AdminSupportTicketsPage = React.lazy(() =>
  import('@/pages/admin/AdminSupportTicketsPage').then((m) => ({
    default: m.AdminSupportTicketsPage,
  }))
);
const AutomatedRemindersPage = React.lazy(() =>
  import('@/pages/admin/AutomatedRemindersPage').then((m) => ({
    default: m.AutomatedRemindersPage,
  }))
);
const AdminRecordsVaultPage = React.lazy(() =>
  import('@/pages/admin/AdminRecordsVaultPage').then((m) => ({
    default: m.AdminRecordsVaultPage,
  }))
);
const ReportsAnalyticsPage = React.lazy(() =>
  import('@/pages/admin/ReportsAnalyticsPage').then((m) => ({ default: m.ReportsAnalyticsPage }))
);
const ExitManagementPage = React.lazy(() =>
  import('@/pages/admin/ExitManagementPage').then((m) => ({ default: m.ExitManagementPage }))
);
const SystemSettingsPage = React.lazy(() =>
  import('@/pages/admin/SystemSettingsPage').then((m) => ({ default: m.SystemSettingsPage }))
);
const PrivacyRequestsPage = React.lazy(() =>
  import('@/pages/admin/PrivacyAndOpsPages').then((m) => ({ default: m.PrivacyRequestsPage }))
);
const RolesPermissionsPage = React.lazy(() =>
  import('@/pages/admin/PrivacyAndOpsPages').then((m) => ({ default: m.RolesPermissionsPage }))
);
const SystemHealthPage = React.lazy(() =>
  import('@/pages/admin/PrivacyAndOpsPages').then((m) => ({ default: m.SystemHealthPage }))
);
const ProductionReadinessPage = React.lazy(() =>
  import('@/pages/admin/PrivacyAndOpsPages').then((m) => ({ default: m.ProductionReadinessPage }))
);
const InterviewDashboardPage = React.lazy(() =>
  import('@/pages/admin/interviews/InterviewDashboardPage').then((m) => ({
    default: m.InterviewDashboardPage,
  }))
);
const ScheduleInterviewPage = React.lazy(() =>
  import('@/pages/admin/interviews/ScheduleInterviewPage').then((m) => ({
    default: m.ScheduleInterviewPage,
  }))
);
const InterviewCalendarPage = React.lazy(() =>
  import('@/pages/admin/interviews/InterviewCalendarPage').then((m) => ({
    default: m.InterviewCalendarPage,
  }))
);
const InterviewEmailHistoryPage = React.lazy(() =>
  import('@/pages/admin/interviews/InterviewEmailHistoryPage').then((m) => ({
    default: m.InterviewEmailHistoryPage,
  }))
);
const HrStaffManagementPage = React.lazy(() =>
  import('@/pages/admin/HrStaffManagementPage').then((m) => ({
    default: m.HrStaffManagementPage,
  }))
);
const HrLayout = React.lazy(() =>
  import('@/layouts/HrLayout').then((m) => ({ default: m.HrLayout }))
);
const HrProfilePage = React.lazy(() =>
  import('@/pages/hr/HrProfilePage').then((m) => ({ default: m.HrProfilePage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteFallback() {
  return (
    <div className="p-6">
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <React.Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingRedirectPage />} />
              <Route path="/admin/login" element={<LoginPage mode="ADMIN" />} />
              <Route path="/hr/login" element={<LoginPage mode="INTERVIEW_HR" />} />
              <Route path="/student/login" element={<LoginPage mode="STUDENT" />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/verify-email" element={<VerifyEmailCallbackPage />} />
              <Route path="/verify/document/:token" element={<VerifyDocumentPage />} />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />
              <Route path="/account-disabled" element={<AccountDisabledPage />} />

              {/* Student Mandatory Setup Routes */}
              <Route element={<ProtectedRoute allowedRole="STUDENT" />}>
                <Route path="/student/setup" element={<StudentSetupLayout />}>
                  <Route path="verify-email" element={<VerifyEmailStepPage />} />
                  <Route path="change-password" element={<ChangePasswordStepPage />} />
                  <Route path="profile" element={<ProfileWizardStepPage />} />
                  <Route path="review" element={<ProfileWizardStepPage />} />
                </Route>
              </Route>

              {/* Student Main Routes (Requires Full Setup Completion) */}
              <Route element={<ProtectedRoute allowedRole="STUDENT" requireSetupComplete />}>
                <Route path="/student" element={<StudentLayout />}>
                  <Route index element={<Navigate to="/student/dashboard" replace />} />
                  <Route path="dashboard" element={<StudentDashboardPage />} />
                  <Route path="profile" element={<StudentProfilePage />} />
                  <Route path="settings" element={<StudentSettingsPage />} />
                  <Route path="notifications" element={<StudentNotificationsPage />} />
                  <Route path="onboarding" element={<StudentOnboardingPage />} />
                  <Route path="onboarding/tasks/:taskId" element={<StudentOnboardingPage />} />
                  <Route path="offer-letter" element={<StudentOfferLetterPage />} />
                  <Route path="documents" element={<StudentDocumentsPage />} />
                  <Route path="agreements" element={<StudentAgreementsPage />} />
                  <Route path="policies" element={<StudentPoliciesPage />} />
                  <Route path="records" element={<StudentRecordsPage />} />
                  <Route path="support" element={<StudentSupportPage />} />
                  <Route path="exit-request" element={<StudentExitRequestPage />} />
                </Route>
              </Route>

              {/* Admin Routes */}
              <Route element={<ProtectedRoute allowedRole="ADMIN" />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard" element={<AdminDashboardPage />} />
                  <Route path="candidates" element={<AllCandidatesPage />} />
                  <Route path="candidates/create" element={<CreateCandidatePage />} />
                  <Route path="candidates/:uid" element={<CandidateDetailPage />} />
                  <Route path="departments" element={<DepartmentsPage />} />
                  <Route path="batches" element={<BatchesPage />} />
                  <Route path="notifications" element={<AdminNotificationsPage />} />
                  <Route path="audit-logs" element={<AuditLogsPage />} />
                  <Route path="company-settings" element={<CompanySettingsPage />} />
                  <Route path="onboarding-setup" element={<OnboardingSetupCenterPage />} />
                  <Route path="account-settings" element={<AdminAccountSettingsPage />} />

                  {/* Phase 2 Admin Modules */}
                  <Route path="onboarding" element={<OnboardingManagementPage />} />
                  <Route path="offer-letters" element={<OfferLettersPage />} />
                  <Route path="onboarding-tasks" element={<WorkflowsPage />} />
                  <Route path="documents" element={<DocumentsVerificationPage />} />
                  <Route path="agreements" element={<AgreementsPage />} />
                  <Route path="policies" element={<PoliciesPage />} />
                  <Route path="workflows" element={<WorkflowsPage />} />

                  {/* Phase 3 Admin Modules */}
                  <Route path="email-management" element={<EmailManagementPage />} />
                  <Route path="support-tickets" element={<AdminSupportTicketsPage />} />
                  <Route path="reminders" element={<AutomatedRemindersPage />} />
                  <Route path="records" element={<AdminRecordsVaultPage />} />
                  <Route path="reports" element={<ReportsAnalyticsPage />} />
                  <Route path="exit-management" element={<ExitManagementPage />} />
                  <Route path="privacy-requests" element={<PrivacyRequestsPage />} />
                  <Route path="roles-permissions" element={<RolesPermissionsPage />} />
                  <Route path="system-settings" element={<SystemSettingsPage />} />
                  <Route path="system-health" element={<SystemHealthPage />} />
                  <Route path="readiness" element={<ProductionReadinessPage />} />

                  {/* Independent Interview Management Module */}
                  <Route path="interviews" element={<InterviewDashboardPage mode="dashboard" />} />
                  <Route path="interviews/create" element={<ScheduleInterviewPage />} />
                  <Route path="interviews/all" element={<InterviewDashboardPage mode="all" />} />
                  <Route path="interviews/calendar" element={<InterviewCalendarPage />} />
                  <Route path="interviews/results" element={<InterviewDashboardPage mode="results" />} />
                  <Route path="interviews/emails" element={<InterviewEmailHistoryPage />} />
                  <Route path="hr-staff" element={<HrStaffManagementPage />} />
                </Route>
              </Route>

              {/* HR Interview Staff Routes (Strictly Isolated Interview Management) */}
              <Route element={<ProtectedRoute allowedRole="INTERVIEW_HR" />}>
                <Route path="/hr" element={<HrLayout />}>
                  <Route index element={<Navigate to="/hr/dashboard" replace />} />
                  <Route
                    path="dashboard"
                    element={<InterviewDashboardPage mode="dashboard" basePath="/hr/interviews" />}
                  />
                  <Route
                    path="interviews/create"
                    element={<ScheduleInterviewPage basePath="/hr/interviews" />}
                  />
                  <Route
                    path="interviews/all"
                    element={<InterviewDashboardPage mode="all" basePath="/hr/interviews" />}
                  />
                  <Route
                    path="interviews/calendar"
                    element={<InterviewCalendarPage basePath="/hr/interviews" />}
                  />
                  <Route
                    path="interviews/results"
                    element={<InterviewDashboardPage mode="results" basePath="/hr/interviews" />}
                  />
                  <Route
                    path="interviews/emails"
                    element={<InterviewEmailHistoryPage basePath="/hr/interviews" />}
                  />
                  <Route path="profile" element={<HrProfilePage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </React.Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
export default App;
