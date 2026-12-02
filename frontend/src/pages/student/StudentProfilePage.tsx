import * as React from 'react';
import { INDIAN_STATES_AND_UTS, type CandidateRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';

export function StudentProfilePage() {
  const { refreshSession } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = React.useState(false);
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: candidate, isLoading } = useQuery({
    queryKey: ['student-profile'],
    queryFn: async () => (await apiRequest<CandidateRecord>('/student/profile')).data,
  });

  const [form, setForm] = React.useState({
    profilePhotoUrl: '',
    firstName: '',
    middleName: '',
    lastName: '',
    fullLegalName: '',
    mobileNumber: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    district: '',
    state: 'Maharashtra',
    pinCode: '',
    collegeName: '',
    degree: '',
    branch: '',
    currentAcademicYear: '',
    semester: '',
    technicalSkillsText: '',
    nonTechnicalSkillsText: '',
    linkedInUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    professionalIntro: '',
  });

  React.useEffect(() => {
    if (!candidate) return;
    const p = candidate.personalInformation || {};
    const a = candidate.addressInformation || {};
    const e = candidate.educationalInformation || {};
    const pr = candidate.professionalInformation || {};
    setForm({
      profilePhotoUrl: p.profilePhotoUrl || '',
      firstName: p.firstName || '',
      middleName: p.middleName || '',
      lastName: p.lastName || '',
      fullLegalName: p.fullLegalName || '',
      mobileNumber: p.mobileNumber || '',
      addressLine1: a.addressLine1 || '',
      addressLine2: a.addressLine2 || '',
      city: a.city || '',
      district: a.district || '',
      state: a.state || 'Maharashtra',
      pinCode: a.pinCode || '',
      collegeName: e.collegeName || '',
      degree: e.degree || '',
      branch: e.branch || '',
      currentAcademicYear: e.currentAcademicYear || '',
      semester: e.semester || '',
      technicalSkillsText: (pr.technicalSkills || []).join(', '),
      nonTechnicalSkillsText: (pr.nonTechnicalSkills || []).join(', '),
      linkedInUrl: pr.linkedInUrl || '',
      githubUrl: pr.githubUrl || '',
      portfolioUrl: pr.portfolioUrl || '',
      professionalIntro: pr.professionalIntro || '',
    });
  }, [candidate]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);

    const split = (s: string) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);

    try {
      await apiRequest('/student/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          personalInformation: {
            profilePhotoUrl: form.profilePhotoUrl,
            firstName: form.firstName,
            middleName: form.middleName,
            lastName: form.lastName,
            fullLegalName: form.fullLegalName,
            mobileNumber: form.mobileNumber,
          },
          addressInformation: {
            addressLine1: form.addressLine1,
            addressLine2: form.addressLine2,
            city: form.city,
            district: form.district,
            state: form.state,
            pinCode: form.pinCode,
          },
          educationalInformation: {
            collegeName: form.collegeName,
            degree: form.degree,
            branch: form.branch,
            currentAcademicYear: form.currentAcademicYear,
            semester: form.semester,
          },
          professionalInformation: {
            technicalSkills: split(form.technicalSkillsText),
            nonTechnicalSkills: split(form.nonTechnicalSkillsText),
            linkedInUrl: form.linkedInUrl,
            githubUrl: form.githubUrl,
            portfolioUrl: form.portfolioUrl,
            professionalIntro: form.professionalIntro,
          },
        }),
      });
      setSavedMsg('Profile updated successfully.');
      await queryClient.invalidateQueries({ queryKey: ['student-profile'] });
      await refreshSession(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile"
        description="Update your personal, educational, and professional information. Protected administrative fields are read-only."
      />

      {savedMsg && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {/* Protected Read-Only Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Protected Organization Fields (Read-Only)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
          <div>
            <p className="text-[#64748B]">Candidate ID</p>
            <p className="font-mono font-semibold text-[#0F172A]">{candidate?.candidateId}</p>
          </div>
          <div>
            <p className="text-[#64748B]">Department</p>
            <p className="font-medium text-[#0F172A]">
              {candidate?.administrativeInformation?.departmentName || 'Unassigned'}
            </p>
          </div>
          <div>
            <p className="text-[#64748B]">Onboarding Status</p>
            <p className="font-medium text-[#0F172A]">{candidate?.onboardingStatus}</p>
          </div>
        </CardContent>
      </Card>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Personal &amp; Contact Information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-4 sm:col-span-2">
              {form.profilePhotoUrl ? (
                <img
                  src={form.profilePhotoUrl}
                  alt="Profile"
                  className="h-14 w-14 rounded-full border border-[#E2E8F0] object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-xs text-[#64748B]">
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
                External storage provider (e.g. Supabase Free Storage) is not configured.
              </span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">First Name</label>
              <Input
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Last Name</label>
              <Input
                value={form.lastName}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Full Legal Name</label>
              <Input
                value={form.fullLegalName}
                onChange={(e) => setForm((f) => ({ ...f, fullLegalName: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Mobile Number</label>
              <Input
                value={form.mobileNumber}
                onChange={(e) => setForm((f) => ({ ...f, mobileNumber: e.target.value }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Address &amp; Education</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Address Line 1</label>
              <Input
                value={form.addressLine1}
                onChange={(e) => setForm((f) => ({ ...f, addressLine1: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">City</label>
              <Input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">State</label>
              <Select
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              >
                {INDIAN_STATES_AND_UTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">PIN Code</label>
              <Input
                value={form.pinCode}
                onChange={(e) => setForm((f) => ({ ...f, pinCode: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">College</label>
              <Input
                value={form.collegeName}
                onChange={(e) => setForm((f) => ({ ...f, collegeName: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Degree</label>
              <Input
                value={form.degree}
                onChange={(e) => setForm((f) => ({ ...f, degree: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Branch</label>
              <Input
                value={form.branch}
                onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Skills &amp; Links</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Technical Skills (comma separated)
              </label>
              <Input
                value={form.technicalSkillsText}
                onChange={(e) => setForm((f) => ({ ...f, technicalSkillsText: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">LinkedIn URL</label>
              <Input
                value={form.linkedInUrl}
                onChange={(e) => setForm((f) => ({ ...f, linkedInUrl: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">GitHub URL</label>
              <Input
                value={form.githubUrl}
                onChange={(e) => setForm((f) => ({ ...f, githubUrl: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Professional Introduction
              </label>
              <Textarea
                value={form.professionalIntro}
                onChange={(e) => setForm((f) => ({ ...f, professionalIntro: e.target.value }))}
              />
            </div>
          </CardContent>
        </Card>

        <Button type="submit" variant="secondary" loading={saving}>
          <Save className="h-4 w-4" />
          Save Profile Changes
        </Button>
      </form>
    </div>
  );
}
