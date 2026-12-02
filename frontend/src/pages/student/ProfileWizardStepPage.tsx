import * as React from 'react';
import {
  addressInfoSchema,
  calculateProfileCompletion,
  educationalInfoSchema,
  emergencyContactSchema,
  INDIAN_STATES_AND_UTS,
  personalInfoSchema,
  professionalInfoSchema,
  studentProfileSubmitSchema,
  type CandidateRecord,
} from '@workdesk/shared';
import { CheckCircle2, Save, Upload } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ProgressBar } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 0, label: 'A. Personal Info' },
  { id: 1, label: 'B. Address' },
  { id: 2, label: 'C. Education' },
  { id: 3, label: 'D. Professional' },
  { id: 4, label: 'E. Emergency Contact' },
  { id: 5, label: 'F. Review & Submit' },
];

export function ProfileWizardStepPage() {
  const { user, candidate, refreshSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [step, setStep] = React.useState(location.pathname.endsWith('/review') ? 5 : 0);
  const [dirty, setDirty] = React.useState(false);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [draftMsg, setDraftMsg] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [declarationAccepted, setDeclarationAccepted] = React.useState(false);

  const [form, setForm] = React.useState({
    personalInformation: {
      profilePhotoUrl: '',
      firstName: '',
      middleName: '',
      lastName: '',
      fullLegalName: '',
      dateOfBirth: '',
      gender: '' as '' | 'MALE' | 'FEMALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY',
      mobileNumber: '',
      alternateMobileNumber: '',
      registeredEmail: user?.email || '',
      alternateEmail: '',
    },
    addressInformation: {
      addressLine1: '',
      addressLine2: '',
      city: '',
      district: '',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '',
    },
    educationalInformation: {
      collegeName: '',
      degree: '',
      branch: '',
      currentAcademicYear: '',
      semester: '',
      admissionYear: new Date().getFullYear() - 2,
      expectedGraduationYear: new Date().getFullYear() + 1,
      enrollmentNumber: '',
      collegeEmail: '',
      cgpaOrPercentage: '',
    },
    professionalInformation: {
      technicalSkillsText: '',
      nonTechnicalSkillsText: '',
      careerInterestsText: '',
      previousInternshipExperience: '',
      linkedInUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      professionalIntro: '',
    },
    emergencyContact: {
      contactPersonName: '',
      relationship: '',
      contactNumber: '',
    },
  });

  // Load saved draft from backend candidate record
  React.useEffect(() => {
    if (!candidate) return;
    const p = candidate.personalInformation || {};
    const a = candidate.addressInformation || {};
    const e = candidate.educationalInformation || {};
    const pr = candidate.professionalInformation || {};
    const ec = candidate.emergencyContact || {};

    setForm({
      personalInformation: {
        profilePhotoUrl: p.profilePhotoUrl || '',
        firstName: p.firstName || '',
        middleName: p.middleName || '',
        lastName: p.lastName || '',
        fullLegalName: p.fullLegalName || '',
        dateOfBirth: p.dateOfBirth || '',
        gender: (p.gender as '' | 'MALE' | 'FEMALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY') || '',
        mobileNumber: p.mobileNumber || '',
        alternateMobileNumber: p.alternateMobileNumber || '',
        registeredEmail: p.registeredEmail || user?.email || '',
        alternateEmail: p.alternateEmail || '',
      },
      addressInformation: {
        addressLine1: a.addressLine1 || '',
        addressLine2: a.addressLine2 || '',
        city: a.city || '',
        district: a.district || '',
        state: a.state || 'Maharashtra',
        country: a.country || 'India',
        pinCode: a.pinCode || '',
      },
      educationalInformation: {
        collegeName: e.collegeName || '',
        degree: e.degree || '',
        branch: e.branch || '',
        currentAcademicYear: e.currentAcademicYear || '',
        semester: e.semester || '',
        admissionYear: e.admissionYear || new Date().getFullYear() - 2,
        expectedGraduationYear: e.expectedGraduationYear || new Date().getFullYear() + 1,
        enrollmentNumber: e.enrollmentNumber || '',
        collegeEmail: e.collegeEmail || '',
        cgpaOrPercentage: e.cgpaOrPercentage || '',
      },
      professionalInformation: {
        technicalSkillsText: (pr.technicalSkills || []).join(', '),
        nonTechnicalSkillsText: (pr.nonTechnicalSkills || []).join(', '),
        careerInterestsText: (pr.careerInterests || []).join(', '),
        previousInternshipExperience: pr.previousInternshipExperience || '',
        linkedInUrl: pr.linkedInUrl || '',
        githubUrl: pr.githubUrl || '',
        portfolioUrl: pr.portfolioUrl || '',
        professionalIntro: pr.professionalIntro || '',
      },
      emergencyContact: {
        contactPersonName: ec.contactPersonName || '',
        relationship: ec.relationship || '',
        contactNumber: ec.contactNumber || '',
      },
    });
  }, [candidate, user?.email]);

  // Warn on unsaved changes
  React.useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const buildPayload = React.useCallback(() => {
    const splitTags = (s: string) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);

    return {
      personalInformation: form.personalInformation,
      addressInformation: form.addressInformation,
      educationalInformation: {
        ...form.educationalInformation,
        admissionYear: Number(form.educationalInformation.admissionYear),
        expectedGraduationYear: Number(form.educationalInformation.expectedGraduationYear),
      },
      professionalInformation: {
        technicalSkills: splitTags(form.professionalInformation.technicalSkillsText),
        nonTechnicalSkills: splitTags(form.professionalInformation.nonTechnicalSkillsText),
        careerInterests: splitTags(form.professionalInformation.careerInterestsText),
        previousInternshipExperience: form.professionalInformation.previousInternshipExperience,
        linkedInUrl: form.professionalInformation.linkedInUrl,
        githubUrl: form.professionalInformation.githubUrl,
        portfolioUrl: form.professionalInformation.portfolioUrl,
        professionalIntro: form.professionalInformation.professionalIntro,
      },
      emergencyContact: form.emergencyContact,
    };
  }, [form]);

  const liveCompletion = React.useMemo(
    () => calculateProfileCompletion(buildPayload() as Partial<CandidateRecord>),
    [buildPayload]
  );

  const saveDraft = async (silent = false) => {
    setSavingDraft(true);
    if (!silent) setDraftMsg(null);
    try {
      await apiRequest('/student/profile/save-draft', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setDirty(false);
      if (!silent) {
        setDraftMsg('Draft saved.');
        setTimeout(() => setDraftMsg(null), 2500);
      }
    } catch {
      if (!silent) setSubmitError('Failed to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const validateCurrentStep = (): boolean => {
    setFieldErrors({});
    const payload = buildPayload();
    const schemas = [
      personalInfoSchema,
      addressInfoSchema,
      educationalInfoSchema,
      professionalInfoSchema,
      emergencyContactSchema,
    ];
    const dataSlices = [
      payload.personalInformation,
      payload.addressInformation,
      payload.educationalInformation,
      payload.professionalInformation,
      payload.emergencyContact,
    ];

    if (step >= 5) return true;
    const res = schemas[step]!.safeParse(dataSlices[step]);
    if (!res.success) {
      const errs: Record<string, string> = {};
      for (const issue of res.error.issues) {
        const key = issue.path.join('.');
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return false;
    }
    return true;
  };

  const handleNext = async () => {
    if (!validateCurrentStep()) return;
    await saveDraft(true);
    setStep((s) => Math.min(5, s + 1));
  };

  const handleSubmitProfile = async () => {
    setSubmitError(null);
    const payload = { ...buildPayload(), declarationAccepted };
    const parsed = studentProfileSubmitSchema.safeParse(payload);
    if (!parsed.success) {
      setSubmitError(
        parsed.error.issues[0]?.message || 'Please complete all required fields before submitting.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/student/profile/submit', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setDirty(false);
      await refreshSession(true);
      navigate('/student/dashboard', { replace: true });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit profile');
    } finally {
      setSubmitting(false);
    }
  };

  if (user && !user.emailVerified) {
    return <Navigate to="/student/setup/verify-email" replace />;
  }
  if (user && user.mustChangePassword) {
    return <Navigate to="/student/setup/change-password" replace />;
  }
  if (user?.profileCompleted) {
    return <Navigate to="/student/dashboard" replace />;
  }

  return (
    <div className="space-y-5">
      {/* Progress & Section Tabs */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-semibold text-[#0F172A]">
                Step 03 — Create Your Candidate Profile
              </h1>
              <p className="text-xs text-[#64748B]">
                Required fields only count toward completion. Your progress is saved automatically between steps.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {draftMsg && <Badge variant="success">{draftMsg}</Badge>}
              <span className="text-xs font-semibold text-[#2563EB]">{liveCompletion}% Complete</span>
            </div>
          </div>
          <ProgressBar value={liveCompletion} />

          <div className="flex flex-wrap gap-1.5 pt-1">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={cn(
                  'rounded px-2.5 py-1 text-xs font-medium transition-colors',
                  step === s.id
                    ? 'bg-[#10243B] text-white'
                    : 'bg-slate-100 text-[#64748B] hover:text-[#0F172A]'
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {submitError && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {submitError}
        </div>
      )}

      {/* Section A: Personal Information */}
      {step === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Section A — Personal Information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-[#0F172A]">
                Profile Photograph (Optional — Max 2MB, JPEG/PNG/WebP)
              </label>
              <div className="flex items-center gap-4">
                {form.personalInformation.profilePhotoUrl ? (
                  <img
                    src={form.personalInformation.profilePhotoUrl}
                    alt="Profile preview"
                    className="h-14 w-14 rounded-full border border-[#E2E8F0] object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-[#64748B]">
                    Photo
                  </div>
                )}
                <button
                  type="button"
                  disabled
                  className="inline-flex cursor-not-allowed items-center gap-2 rounded-md border border-[#E2E8F0] bg-slate-50 px-3 py-1.5 text-xs font-medium text-[#64748B]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Photo Upload Disabled
                </button>
                <span className="text-xs text-[#64748B]">
                  Optional — requires external object storage (e.g. Supabase Free Storage).
                </span>
              </div>
              {fieldErrors.profilePhotoUrl && (
                <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.profilePhotoUrl}</p>
              )}
            </div>

            <Field
              label="First Name *"
              error={fieldErrors.firstName}
              value={form.personalInformation.firstName}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, firstName: v },
                }));
              }}
            />
            <Field
              label="Middle Name (Optional)"
              value={form.personalInformation.middleName}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, middleName: v },
                }));
              }}
            />
            <Field
              label="Last Name *"
              error={fieldErrors.lastName}
              value={form.personalInformation.lastName}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, lastName: v },
                }));
              }}
            />
            <Field
              label="Full Legal Name *"
              error={fieldErrors.fullLegalName}
              value={form.personalInformation.fullLegalName}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, fullLegalName: v },
                }));
              }}
            />
            <Field
              label="Date of Birth"
              type="date"
              value={form.personalInformation.dateOfBirth}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, dateOfBirth: v },
                }));
              }}
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Gender (Optional)
              </label>
              <Select
                value={form.personalInformation.gender}
                onChange={(e) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    personalInformation: {
                      ...f.personalInformation,
                      gender: e.target.value as typeof f.personalInformation.gender,
                    },
                  }));
                }}
              >
                <option value="">Prefer not to specify</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="NON_BINARY">Non-Binary</option>
                <option value="PREFER_NOT_TO_SAY">Prefer Not to Say</option>
              </Select>
            </div>
            <Field
              label="Mobile Number *"
              placeholder="9876543210"
              error={fieldErrors.mobileNumber}
              value={form.personalInformation.mobileNumber}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, mobileNumber: v },
                }));
              }}
            />
            <Field
              label="Alternate Mobile (Optional)"
              error={fieldErrors.alternateMobileNumber}
              value={form.personalInformation.alternateMobileNumber}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, alternateMobileNumber: v },
                }));
              }}
            />
            <Field
              label="Registered Email Address"
              value={form.personalInformation.registeredEmail}
              disabled
              onChange={() => {}}
            />
            <Field
              label="Alternate Email (Optional)"
              error={fieldErrors.alternateEmail}
              value={form.personalInformation.alternateEmail}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  personalInformation: { ...f.personalInformation, alternateEmail: v },
                }));
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Section B: Address */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Section B — Address Information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="Address Line 1 *"
                error={fieldErrors.addressLine1}
                value={form.addressInformation.addressLine1}
                onChange={(v) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    addressInformation: { ...f.addressInformation, addressLine1: v },
                  }));
                }}
              />
            </div>
            <div className="sm:col-span-2">
              <Field
                label="Address Line 2 (Optional)"
                value={form.addressInformation.addressLine2}
                onChange={(v) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    addressInformation: { ...f.addressInformation, addressLine2: v },
                  }));
                }}
              />
            </div>
            <Field
              label="City *"
              error={fieldErrors.city}
              value={form.addressInformation.city}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  addressInformation: { ...f.addressInformation, city: v },
                }));
              }}
            />
            <Field
              label="District *"
              error={fieldErrors.district}
              value={form.addressInformation.district}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  addressInformation: { ...f.addressInformation, district: v },
                }));
              }}
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">State *</label>
              <Select
                error={fieldErrors.state}
                value={form.addressInformation.state}
                onChange={(e) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    addressInformation: { ...f.addressInformation, state: e.target.value },
                  }));
                }}
              >
                {INDIAN_STATES_AND_UTS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </Select>
              {fieldErrors.state && <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.state}</p>}
            </div>
            <Field
              label="Country *"
              value={form.addressInformation.country}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  addressInformation: { ...f.addressInformation, country: v },
                }));
              }}
            />
            <Field
              label="PIN Code *"
              placeholder="424105"
              error={fieldErrors.pinCode}
              value={form.addressInformation.pinCode}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  addressInformation: { ...f.addressInformation, pinCode: v },
                }));
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Section C: Educational */}
      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Section C — Educational Information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="College / University Name *"
                error={fieldErrors.collegeName}
                value={form.educationalInformation.collegeName}
                onChange={(v) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    educationalInformation: { ...f.educationalInformation, collegeName: v },
                  }));
                }}
              />
            </div>
            <Field
              label="Degree / Qualification *"
              placeholder="e.g. B.Tech / B.E. / MCA"
              error={fieldErrors.degree}
              value={form.educationalInformation.degree}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, degree: v },
                }));
              }}
            />
            <Field
              label="Branch / Specialization *"
              placeholder="e.g. Computer Science"
              error={fieldErrors.branch}
              value={form.educationalInformation.branch}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, branch: v },
                }));
              }}
            />
            <Field
              label="Current Academic Year *"
              placeholder="e.g. 3rd Year / Final Year"
              error={fieldErrors.currentAcademicYear}
              value={form.educationalInformation.currentAcademicYear}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, currentAcademicYear: v },
                }));
              }}
            />
            <Field
              label="Semester *"
              placeholder="e.g. Semester 6"
              error={fieldErrors.semester}
              value={form.educationalInformation.semester}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, semester: v },
                }));
              }}
            />
            <Field
              label="Admission Year *"
              type="number"
              error={fieldErrors.admissionYear}
              value={String(form.educationalInformation.admissionYear)}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: {
                    ...f.educationalInformation,
                    admissionYear: Number(v),
                  },
                }));
              }}
            />
            <Field
              label="Expected Graduation Year *"
              type="number"
              error={fieldErrors.expectedGraduationYear}
              value={String(form.educationalInformation.expectedGraduationYear)}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: {
                    ...f.educationalInformation,
                    expectedGraduationYear: Number(v),
                  },
                }));
              }}
            />
            <Field
              label="College Enrollment Number *"
              error={fieldErrors.enrollmentNumber}
              value={form.educationalInformation.enrollmentNumber}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, enrollmentNumber: v },
                }));
              }}
            />
            <Field
              label="College Email (Optional)"
              error={fieldErrors.collegeEmail}
              value={form.educationalInformation.collegeEmail}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, collegeEmail: v },
                }));
              }}
            />
            <Field
              label="CGPA / Percentage (Optional)"
              value={form.educationalInformation.cgpaOrPercentage}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  educationalInformation: { ...f.educationalInformation, cgpaOrPercentage: v },
                }));
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Section D: Professional */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Section D — Professional Information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="Technical Skills * (comma separated)"
                placeholder="React, TypeScript, Node.js, Python"
                error={fieldErrors.technicalSkills}
                value={form.professionalInformation.technicalSkillsText}
                onChange={(v) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    professionalInformation: {
                      ...f.professionalInformation,
                      technicalSkillsText: v,
                    },
                  }));
                }}
              />
            </div>
            <Field
              label="Non-Technical Skills (comma separated)"
              placeholder="Communication, Team Collaboration"
              value={form.professionalInformation.nonTechnicalSkillsText}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  professionalInformation: {
                    ...f.professionalInformation,
                    nonTechnicalSkillsText: v,
                  },
                }));
              }}
            />
            <Field
              label="Career Interests (comma separated)"
              placeholder="Full Stack Engineering, AI Systems"
              value={form.professionalInformation.careerInterestsText}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  professionalInformation: {
                    ...f.professionalInformation,
                    careerInterestsText: v,
                  },
                }));
              }}
            />
            <Field
              label="LinkedIn Profile URL"
              placeholder="https://linkedin.com/in/..."
              error={fieldErrors.linkedInUrl}
              value={form.professionalInformation.linkedInUrl}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  professionalInformation: { ...f.professionalInformation, linkedInUrl: v },
                }));
              }}
            />
            <Field
              label="GitHub Profile URL"
              placeholder="https://github.com/..."
              error={fieldErrors.githubUrl}
              value={form.professionalInformation.githubUrl}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  professionalInformation: { ...f.professionalInformation, githubUrl: v },
                }));
              }}
            />
            <div className="sm:col-span-2">
              <Field
                label="Portfolio Website (Optional)"
                placeholder="https://..."
                error={fieldErrors.portfolioUrl}
                value={form.professionalInformation.portfolioUrl}
                onChange={(v) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    professionalInformation: { ...f.professionalInformation, portfolioUrl: v },
                  }));
                }}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Previous Internship Experience (Optional)
              </label>
              <Textarea
                value={form.professionalInformation.previousInternshipExperience}
                onChange={(e) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    professionalInformation: {
                      ...f.professionalInformation,
                      previousInternshipExperience: e.target.value,
                    },
                  }));
                }}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Short Professional Introduction * (minimum 20 characters)
              </label>
              <Textarea
                error={fieldErrors.professionalIntro}
                value={form.professionalInformation.professionalIntro}
                onChange={(e) => {
                  setDirty(true);
                  setForm((f) => ({
                    ...f,
                    professionalInformation: {
                      ...f.professionalInformation,
                      professionalIntro: e.target.value,
                    },
                  }));
                }}
              />
              {fieldErrors.professionalIntro && (
                <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.professionalIntro}</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Section E: Emergency Contact */}
      {step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle>Section E — Emergency Contact (Optional)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Contact Person Name"
              value={form.emergencyContact.contactPersonName}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  emergencyContact: { ...f.emergencyContact, contactPersonName: v },
                }));
              }}
            />
            <Field
              label="Relationship"
              placeholder="e.g. Parent / Guardian"
              value={form.emergencyContact.relationship}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  emergencyContact: { ...f.emergencyContact, relationship: v },
                }));
              }}
            />
            <Field
              label="Contact Number"
              error={fieldErrors.contactNumber}
              value={form.emergencyContact.contactNumber}
              onChange={(v) => {
                setDirty(true);
                setForm((f) => ({
                  ...f,
                  emergencyContact: { ...f.emergencyContact, contactNumber: v },
                }));
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Section F: Review & Submit */}
      {step === 5 && (
        <Card>
          <CardHeader>
            <CardTitle>Section F — Review &amp; Submit Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-xs">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded border border-[#E2E8F0] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#0F172A]">Personal Information</span>
                  <button type="button" onClick={() => setStep(0)} className="text-[#2563EB] hover:underline">
                    Edit
                  </button>
                </div>
                <p>Name: {form.personalInformation.fullLegalName || '—'}</p>
                <p>Mobile: {form.personalInformation.mobileNumber || '—'}</p>
                <p>Email: {form.personalInformation.registeredEmail}</p>
              </div>

              <div className="rounded border border-[#E2E8F0] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#0F172A]">Address</span>
                  <button type="button" onClick={() => setStep(1)} className="text-[#2563EB] hover:underline">
                    Edit
                  </button>
                </div>
                <p>{form.addressInformation.addressLine1 || '—'}</p>
                <p>
                  {form.addressInformation.city}, {form.addressInformation.state} —{' '}
                  {form.addressInformation.pinCode}
                </p>
              </div>

              <div className="rounded border border-[#E2E8F0] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#0F172A]">Education</span>
                  <button type="button" onClick={() => setStep(2)} className="text-[#2563EB] hover:underline">
                    Edit
                  </button>
                </div>
                <p>{form.educationalInformation.collegeName || '—'}</p>
                <p>
                  {form.educationalInformation.degree} ({form.educationalInformation.branch})
                </p>
                <p>Enrollment: {form.educationalInformation.enrollmentNumber || '—'}</p>
              </div>

              <div className="rounded border border-[#E2E8F0] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#0F172A]">Professional</span>
                  <button type="button" onClick={() => setStep(3)} className="text-[#2563EB] hover:underline">
                    Edit
                  </button>
                </div>
                <p>Skills: {form.professionalInformation.technicalSkillsText || '—'}</p>
                <p className="mt-1 line-clamp-2 text-[#64748B]">
                  {form.professionalInformation.professionalIntro || '—'}
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <input
                type="checkbox"
                checked={declarationAccepted}
                onChange={(e) => setDeclarationAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span className="text-xs leading-relaxed text-[#0F172A]">
                I hereby declare that all information provided in this candidate profile is true, accurate, and complete to the best of my knowledge.
              </span>
            </label>
          </CardContent>
        </Card>
      )}

      {/* Navigation Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            loading={savingDraft}
            onClick={() => void saveDraft(false)}
          >
            <Save className="h-3.5 w-3.5" />
            Save as Draft
          </Button>
        </div>

        {step < 5 ? (
          <Button type="button" variant="secondary" onClick={() => void handleNext()}>
            Next Step
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            loading={submitting}
            onClick={() => void handleSubmitProfile()}
          >
            <CheckCircle2 className="h-4 w-4" />
            Submit Profile &amp; Continue
          </Button>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  type = 'text',
  placeholder,
  disabled,
}: {
  label: string;
  value?: string;
  onChange: (val: string) => void;
  error?: string;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[#0F172A]">{label}</label>
      <Input
        type={type}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        error={error}
      />
      {error && <p className="mt-1 text-xs text-[#DC2626]">{error}</p>}
    </div>
  );
}
