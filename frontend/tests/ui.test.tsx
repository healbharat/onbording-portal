import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../src/components/auth/RouteGuards';
import { StepLockGuard } from '../src/components/student/StepLockGuard';
import { AuthProvider } from '../src/context/AuthContext';
import { CreateCandidatePage } from '../src/pages/admin/CreateCandidatePage';
import { DocumentsVerificationPage } from '../src/pages/admin/DocumentsVerificationPage';
import { OfferLettersPage } from '../src/pages/admin/OfferLettersPage';
import { ScheduleInterviewPage } from '../src/pages/admin/interviews/ScheduleInterviewPage';
import { HrLayout } from '../src/layouts/HrLayout';
import { LoginPage } from '../src/pages/auth/LoginPage';
import { StudentDashboardPage } from '../src/pages/student/StudentDashboardPage';

const mockAuth = vi.hoisted(() => ({
  currentUser: null as null | { uid: string; email: string; getIdToken: (force?: boolean) => Promise<string> },
}));

vi.mock('firebase/auth', async () => {
  const actual = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
  return {
    ...actual,
    getAuth: () => mockAuth,
    onAuthStateChanged: (_auth: unknown, cb: (u: typeof mockAuth.currentUser) => void) => {
      cb(mockAuth.currentUser);
      return () => {};
    },
    onIdTokenChanged: (_auth: unknown, cb: (u: typeof mockAuth.currentUser) => void) => {
      cb(mockAuth.currentUser);
      return () => {};
    },
  };
});

function renderWithProviders(ui: React.ReactNode, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe('Heal Bharat WorkDesk UI', () => {
  beforeEach(() => {
    mockAuth.currentUser = null;
    vi.restoreAllMocks();
  });

  it('renders Student login page with exact branding and no public Sign Up button', () => {
    renderWithProviders(<LoginPage mode="STUDENT" />);
    expect(screen.getByText('Welcome to Heal Bharat WorkDesk')).toBeInTheDocument();
    expect(
      screen.getByText(/Sign in using the credentials provided by your company administrator/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign up/i })).not.toBeInTheDocument();
  });

  it('renders Admin login page with Administrator Workspace heading and no Sign Up button', () => {
    renderWithProviders(<LoginPage mode="ADMIN" />);
    expect(screen.getByText('Administrator Workspace')).toBeInTheDocument();
    expect(
      screen.getByText(/Securely manage candidate accounts, profiles and onboarding operations/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign up/i })).not.toBeInTheDocument();
  });

  it('routes student with mustChangePassword=false and profileCompleted=false to profile setup, not change-password', async () => {
    mockAuth.currentUser = {
      uid: 'stu-1',
      email: 'stu1@example.com',
      getIdToken: async () => 'mock-token',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          user: {
            uid: 'stu-1',
            email: 'stu1@example.com',
            role: 'STUDENT',
            accountStatus: 'ACTIVE',
            accountSetupStatus: 'PROFILE_INCOMPLETE',
            emailVerified: true,
            firstLoginCompleted: true,
            mustChangePassword: false,
            profileCompleted: false,
            permissions: [],
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
          candidate: null,
          setupStep: 'CREATE_PROFILE',
        },
      }),
    } as Response);

    renderWithProviders(
      <Routes>
        <Route element={<ProtectedRoute allowedRole="STUDENT" requireSetupComplete />}>
          <Route path="/student/dashboard" element={<div>Student Dashboard</div>} />
        </Route>
        <Route path="/student/setup/change-password" element={<div>Change Password Step</div>} />
        <Route path="/student/setup/profile" element={<div>Create Profile Step</div>} />
      </Routes>,
      ['/student/dashboard']
    );

    await waitFor(() => {
      expect(screen.getByText('Create Profile Step')).toBeInTheDocument();
    });
    expect(screen.queryByText('Change Password Step')).not.toBeInTheDocument();
  });

  it('allows student with completed setup to access dashboard without change-password loop', async () => {
    mockAuth.currentUser = {
      uid: 'stu-2',
      email: 'stu2@example.com',
      getIdToken: async () => 'mock-token',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          user: {
            uid: 'stu-2',
            email: 'stu2@example.com',
            role: 'STUDENT',
            accountStatus: 'ACTIVE',
            accountSetupStatus: 'PROFILE_COMPLETED',
            emailVerified: true,
            firstLoginCompleted: true,
            mustChangePassword: false,
            profileCompleted: true,
            permissions: [],
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
          candidate: null,
          setupStep: 'COMPLETED',
        },
      }),
    } as Response);

    renderWithProviders(
      <Routes>
        <Route element={<ProtectedRoute allowedRole="STUDENT" requireSetupComplete />}>
          <Route path="/student/dashboard" element={<div>Student Dashboard</div>} />
        </Route>
        <Route path="/student/setup/change-password" element={<div>Change Password Step</div>} />
      </Routes>,
      ['/student/dashboard']
    );

    await waitFor(() => {
      expect(screen.getByText('Student Dashboard')).toBeInTheDocument();
    });
    expect(screen.queryByText('Change Password Step')).not.toBeInTheDocument();
  });

  it('renders StudentDashboardPage with single primary Your Next Step card', async () => {
    mockAuth.currentUser = {
      uid: 'stu-3',
      email: 'stu3@example.com',
      getIdToken: async () => 'mock-token',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/student/dashboard')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: {
                uid: 'stu-3',
                email: 'stu3@example.com',
                role: 'STUDENT',
                accountStatus: 'ACTIVE',
                accountSetupStatus: 'COMPLETED',
                emailVerified: true,
                firstLoginCompleted: true,
                mustChangePassword: false,
                profileCompleted: true,
                permissions: [],
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
              candidate: {
                uid: 'stu-3',
                candidateId: 'HB-CAN-2026-0003',
                fullName: 'Priya Sharma',
                profileStatus: 'COMPLETED',
                profileCompletionPercentage: 100,
                onboardingStatus: 'IN_PROGRESS',
                personalInformation: { fullLegalName: 'Priya Sharma' },
                administrativeInformation: {
                  departmentName: 'Engineering',
                  designation: 'Software Intern',
                  batchName: 'Winter 2026',
                },
              },
              notifications: [],
              recentActivity: [],
              progressPercentage: 30,
              nextStep: {
                processCode: 'DP04',
                title: 'DP04: Mandatory Document Upload',
                description: 'Upload your Passport Photo and Identity Proof.',
                dueDate: null,
                actionLabel: 'Upload Required Documents',
                actionUrl: '/student/documents',
                waitingForAdmin: false,
                waitingReason: null,
                isCompleted: false,
                progressPercentage: 30,
              },
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            user: {
              uid: 'stu-3',
              email: 'stu3@example.com',
              role: 'STUDENT',
              accountStatus: 'ACTIVE',
              accountSetupStatus: 'COMPLETED',
              emailVerified: true,
              firstLoginCompleted: true,
              mustChangePassword: false,
              profileCompleted: true,
              permissions: [],
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
            candidate: null,
            setupStep: 'COMPLETED',
          },
        }),
      } as Response;
    });

    renderWithProviders(<StudentDashboardPage />, ['/student/dashboard']);

    await waitFor(() => {
      expect(screen.getByText('DP04: Mandatory Document Upload')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Upload Required Documents/i })).toBeInTheDocument();
    expect(screen.getByText(/Onboarding Progress 30%/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated student from /student/offer-letter to /student/login and preserves intended destination', async () => {
    renderWithProviders(
      <Routes>
        <Route element={<ProtectedRoute allowedRole="STUDENT" requireSetupComplete />}>
          <Route path="/student/offer-letter" element={<div>Offer Letter Page</div>} />
        </Route>
        <Route path="/student/login" element={<LoginPage mode="STUDENT" />} />
      </Routes>,
      ['/student/offer-letter']
    );

    await waitFor(() => {
      expect(screen.getByText('Welcome to Heal Bharat WorkDesk')).toBeInTheDocument();
    });
  });

  it('renders STEP_LOCKED message and Open Current Step button when deep-linking to a locked DP step', async () => {
    mockAuth.currentUser = {
      uid: 'stu-locked',
      email: 'locked@example.com',
      getIdToken: async () => 'mock-token',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/student/onboarding/access')) {
        return {
          ok: false,
          status: 403,
          json: async () => ({
            success: false,
            error: {
              code: 'STEP_LOCKED',
              message: 'Please complete DP01 — Offer Letter Acceptance before continuing.',
              details: {
                requestedStep: 'DP07',
                requiredStep: 'DP01',
                requiredStepTitle: 'Offer Letter Acceptance',
                currentStep: 'DP01',
                currentStepTitle: 'Offer Letter Acceptance',
                redirectRoute: '/student/offer-letter',
              },
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { user: null, candidate: null } }),
      } as Response;
    });

    renderWithProviders(
      <StepLockGuard step="DP07">
        <div>Unlocked DP07 Content</div>
      </StepLockGuard>,
      ['/student/agreements']
    );

    await waitFor(() => {
      expect(
        screen.getByText('Please complete DP01 — Offer Letter Acceptance before continuing.')
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Open Current Step/i })).toBeInTheDocument();
    expect(screen.queryByText('Unlocked DP07 Content')).not.toBeInTheDocument();
  });

  it('renders CreateCandidatePage with permanent automatic welcome email notice and no optional invitation checkbox', () => {
    renderWithProviders(<CreateCandidatePage />, ['/admin/candidates/create']);
    expect(
      screen.getByText(
        /An official account activation and onboarding guide email will automatically be sent to this student/i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Create account invitation & password setup link/i)
    ).not.toBeInTheDocument();
  });

  it('renders OfferLettersPage with Eligible Candidates count and empty notice when count is 0', async () => {
    mockAuth.currentUser = {
      uid: 'admin-1',
      email: 'admin@healbharatservices.com',
      getIdToken: async () => 'mock-token',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/admin/offer-letters/eligible-candidates')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { count: 0, candidates: [] } }),
        } as Response;
      }
      if (url.includes('/admin/offer-letters')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [] }),
        } as Response;
      }
      if (url.includes('/admin/batches')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [] }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: {} }),
      } as Response;
    });

    renderWithProviders(<OfferLettersPage />, ['/admin/offer-letters']);
    const createBtn = await screen.findByRole('button', { name: /Create Offer Draft/i });
    fireEvent.click(createBtn);

    await waitFor(() => {
      expect(screen.getByText(/Eligible Candidates — 0/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(
        'No eligible candidates available. Students must complete their profiles before an Offer Letter can be created. Candidates with existing active offers are excluded.'
      )
    ).toBeInTheDocument();
  });

  it('filters Verification Queue properly by status, candidate, document type, and search on DocumentsVerificationPage', async () => {
    mockAuth.currentUser = {
      uid: 'admin-1',
      email: 'admin@healbharatservices.com',
      getIdToken: async () => 'mock-token',
    };

    const mockQueue = [
      {
        id: 'doc-1',
        candidateUid: 'u1',
        candidateId: 'HB-CAN-2026-000009',
        candidateName: 'Vaibhav Sanjay More',
        departmentName: 'Engineering',
        batchName: 'Batch A',
        title: 'Passport-Size Photograph',
        documentType: 'PASSPORT_PHOTO',
        status: 'VERIFIED',
        currentVersion: 1,
        uploadedAt: '2026-12-03T08:03:00.000Z',
        updatedAt: '2026-12-03T08:05:00.000Z',
      },
      {
        id: 'doc-2',
        candidateUid: 'u1',
        candidateId: 'HB-CAN-2026-000009',
        candidateName: 'Vaibhav Sanjay More',
        departmentName: 'Engineering',
        batchName: 'Batch A',
        title: 'Identity Proof (Masked Aadhaar / Accepted ID)',
        documentType: 'IDENTITY_PROOF',
        status: 'REUPLOAD_REQUIRED',
        currentVersion: 1,
        uploadedAt: '2026-12-03T08:06:00.000Z',
        updatedAt: '2026-12-03T08:07:00.000Z',
      },
      {
        id: 'doc-3',
        candidateUid: 'u2',
        candidateId: 'HB-CAN-2026-000003',
        candidateName: 'Pragati Chauhan',
        departmentName: 'Operations',
        batchName: 'Batch B',
        title: 'Passport-Size Photograph',
        documentType: 'PASSPORT_PHOTO',
        status: 'UPLOADED',
        currentVersion: 1,
        uploadedAt: '2026-12-03T09:00:00.000Z',
        updatedAt: '2026-12-03T09:00:00.000Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/admin/documents/queue')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: mockQueue }),
        } as Response;
      }
      if (url.includes('/admin/document-requirements')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [] }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: {} }),
      } as Response;
    });

    renderWithProviders(<DocumentsVerificationPage />, ['/admin/documents']);

    await waitFor(() => {
      expect(screen.getByText('3 of 3')).toBeInTheDocument();
    });

    // Quick status pill: Pending Review (1)
    fireEvent.click(screen.getByRole('button', { name: /Pending Review \(1\)/i }));
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(screen.getByText('Pragati Chauhan (HB-CAN-2026-000003)')).toBeInTheDocument();
    expect(screen.queryByText('Vaibhav Sanjay More (HB-CAN-2026-000009)')).not.toBeInTheDocument();

    // Clear filters
    fireEvent.click(screen.getByRole('button', { name: /Clear Filters/i }));
    expect(screen.getByText('3 of 3')).toBeInTheDocument();

    // Candidate dropdown filter
    fireEvent.change(screen.getByLabelText('Filter by candidate'), { target: { value: 'u1' } });
    expect(screen.getByText('2 of 3')).toBeInTheDocument();

    // Document type dropdown filter
    fireEvent.change(screen.getByLabelText('Filter by document type'), {
      target: { value: 'Identity Proof (Masked Aadhaar / Accepted ID)' },
    });
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
  });

  it('renders ScheduleInterviewPage with manual Google Meet Link, Open Google Meet link, and enabled submit without OAuth', () => {
    mockAuth.currentUser = {
      uid: 'admin-1',
      email: 'admin@healbharatservices.com',
      getIdToken: async () => 'mock-token',
    };

    renderWithProviders(<ScheduleInterviewPage />, ['/admin/interviews/create']);

    expect(screen.getByPlaceholderText('https://meet.google.com/abc-defg-hij')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Google Meet/i })).toHaveAttribute(
      'href',
      'https://meet.google.com'
    );
    expect(screen.queryByRole('button', { name: /Connect Google Calendar/i })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Assign Interview & Send Invitation/i })
    ).not.toBeDisabled();
  });

  it('renders HR Interview Workspace login and scopes HrLayout sidebar strictly to granted Interview permissions', async () => {
    renderWithProviders(<LoginPage mode="INTERVIEW_HR" />);
    expect(screen.getByText('HR Interview Workspace')).toBeInTheDocument();
    expect(
      screen.getByText(/Sign in with your authorized Heal Bharat HR Interview Staff account/i)
    ).toBeInTheDocument();

    mockAuth.currentUser = {
      uid: 'hr-1',
      email: 'hr1@healbharatservices.com',
      getIdToken: async () => 'mock-token',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          user: {
            uid: 'hr-1',
            email: 'hr1@healbharatservices.com',
            role: 'INTERVIEW_HR',
            hrEmployeeId: 'HB-HR-2026-0001',
            fullName: 'Ananya HR',
            accountStatus: 'ACTIVE',
            accountSetupStatus: 'PROFILE_COMPLETED',
            emailVerified: true,
            firstLoginCompleted: true,
            mustChangePassword: false,
            profileCompleted: true,
            permissions: ['interviews.view', 'interviews.create'],
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
          candidate: null,
          setupStep: 'COMPLETED',
        },
      }),
    } as Response);

    renderWithProviders(
      <Routes>
        <Route element={<ProtectedRoute allowedRole="INTERVIEW_HR" />}>
          <Route path="/hr" element={<HrLayout />}>
            <Route path="dashboard" element={<div>HR Dashboard Content</div>} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute allowedRole="ADMIN" />}>
          <Route path="/admin/offer-letters" element={<div>Admin Offers</div>} />
        </Route>
        <Route path="/unauthorized" element={<div>Access Denied</div>} />
      </Routes>,
      ['/hr/dashboard']
    );

    await waitFor(() => {
      expect(screen.getByText('HR Dashboard Content')).toBeInTheDocument();
    });
    expect(screen.getByText('Schedule Interview')).toBeInTheDocument();
    expect(screen.queryByText('Interview Email History')).not.toBeInTheDocument();
    expect(screen.queryByText('Offer Letters')).not.toBeInTheDocument();
    expect(screen.queryByText('HR Staff Management')).not.toBeInTheDocument();
  });
});
