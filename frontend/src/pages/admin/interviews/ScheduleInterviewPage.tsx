import * as React from 'react';
import {
  isValidGoogleMeetUrl,
  type InterviewRecord,
  type InterviewType,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, Copy, ExternalLink, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';

export function ScheduleInterviewPage({
  basePath = '/admin/interviews',
}: {
  basePath?: string;
}) {
  const queryClient = useQueryClient();

  const { data: hrInterviewers } = useQuery({
    queryKey: ['admin-hr-interviewers'],
    queryFn: async () =>
      (
        await apiRequest<
          Array<{
            uid: string;
            hrEmployeeId: string;
            fullName: string;
            email: string;
            designation: string;
          }>
        >('/admin/interviews/hr-interviewers')
      ).data,
  });

  const [form, setForm] = React.useState({
    candidateName: '',
    candidateEmail: '',
    candidatePhone: '',
    position: '',
    department: '',
    interviewType: 'TECHNICAL' as InterviewType,
    interviewRound: '',
    interviewDate: '',
    interviewStartTime: '11:00',
    durationMinutes: 30,
    timeZone: 'Asia/Kolkata',
    interviewerName: '',
    interviewerEmail: '',
    assignedHrUid: '',
    googleMeetLink: '',
    additionalInstructions: '',
    internalNotes: '',
  });

  const [submissionKey, setSubmissionKey] = React.useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [createdResult, setCreatedResult] = React.useState<{
    interview: InterviewRecord;
    emailResult?: { sent: boolean; message: string };
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const meetLinkValid =
    !form.googleMeetLink.trim() || isValidGoogleMeetUrl(form.googleMeetLink.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    if (!isValidGoogleMeetUrl(form.googleMeetLink)) {
      setErrorMsg(
        'Please enter a valid HTTPS Google Meet link (e.g., https://meet.google.com/abc-defg-hij).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        interview: InterviewRecord;
        emailResult?: { sent: boolean; message: string };
      }>('/admin/interviews', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          candidatePhone: form.candidatePhone || null,
          department: form.department || null,
          interviewRound: form.interviewRound || null,
          interviewerEmail: form.interviewerEmail.trim() || null,
          assignedHrUid: form.assignedHrUid || null,
          googleMeetLink: form.googleMeetLink.trim(),
          additionalInstructions: form.additionalInstructions || null,
          internalNotes: form.internalNotes || null,
          idempotencyKey: submissionKey,
        }),
      });
      setCreatedResult(res.data);
      setSubmissionKey(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: ['admin-interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-interviews-dashboard'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to schedule interview');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyMeet = async (link: string) => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Schedule Interview"
        description="Schedule an independent online interview with a Google Meet link and send an automatic confirmation email. No WorkDesk account or login is required."
        breadcrumbs={[
          {
            label: basePath === '/hr/interviews' ? 'Interview Dashboard' : 'Dashboard',
            to: basePath === '/hr/interviews' ? '/hr/dashboard' : '/admin/dashboard',
          },
          { label: 'Schedule Interview' },
        ]}
        actions={
          <Link to={basePath === '/hr/interviews' ? '/hr/dashboard' : basePath}>
            <Button variant="outline" size="sm">
              View All Interviews
            </Button>
          </Link>
        }
      />

      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {createdResult && (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Interview Scheduled — {createdResult.interview.interviewId}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[#0F172A]">
            <p>
              <strong>Applicant:</strong> {createdResult.interview.candidateName} (
              {createdResult.interview.candidateEmail}) · <strong>Position:</strong>{' '}
              {createdResult.interview.position}
            </p>
            <p>
              <strong>Schedule:</strong> {createdResult.interview.interviewDate} at{' '}
              {createdResult.interview.interviewStartTime} ({createdResult.interview.timeZone}) ·{' '}
              {createdResult.interview.durationMinutes} min
            </p>
            {createdResult.interview.googleMeetLink && (
              <div className="flex flex-wrap items-center gap-2 rounded border border-[#E2E8F0] bg-white p-2.5">
                <Video className="h-4 w-4 text-[#2563EB]" />
                <a
                  href={createdResult.interview.googleMeetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[#2563EB] hover:underline"
                >
                  {createdResult.interview.googleMeetLink}
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyMeet(createdResult.interview.googleMeetLink!)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied ? 'Copied' : 'Copy Link'}
                </Button>
                <a
                  href={createdResult.interview.googleMeetLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button type="button" size="sm" variant="primary">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Meet
                  </Button>
                </a>
              </div>
            )}
            <p className="text-[#475569]">
              <strong>Email Status:</strong> {createdResult.interview.emailStatus} —{' '}
              {createdResult.emailResult?.message}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Interview Details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">
                Candidate Full Name *
              </label>
              <Input
                required
                value={form.candidateName}
                onChange={(e) => setForm((f) => ({ ...f, candidateName: e.target.value }))}
                placeholder="e.g. Aarav Sharma"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">
                Candidate Email Address *
              </label>
              <Input
                type="email"
                required
                value={form.candidateEmail}
                onChange={(e) => setForm((f) => ({ ...f, candidateEmail: e.target.value }))}
                placeholder="applicant@example.com"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">
                Candidate Phone Number
              </label>
              <Input
                value={form.candidatePhone}
                onChange={(e) => setForm((f) => ({ ...f, candidatePhone: e.target.value }))}
                placeholder="+91 9876543210"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">
                Position / Internship Role *
              </label>
              <Input
                required
                value={form.position}
                onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                placeholder="e.g. Full Stack Developer Intern"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">Department</label>
              <Input
                value={form.department}
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                placeholder="e.g. Software Engineering"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-[#0F172A]">Interview Type *</label>
                <Select
                  value={form.interviewType}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, interviewType: e.target.value as InterviewType }))
                  }
                >
                  <option value="TECHNICAL">Technical</option>
                  <option value="HR">HR</option>
                  <option value="GENERAL">General</option>
                  <option value="FINAL">Final</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#0F172A]">Interview Round</label>
                <Input
                  value={form.interviewRound}
                  onChange={(e) => setForm((f) => ({ ...f, interviewRound: e.target.value }))}
                  placeholder="e.g. Round 1"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">Interview Date *</label>
              <Input
                type="date"
                required
                value={form.interviewDate}
                onChange={(e) => setForm((f) => ({ ...f, interviewDate: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-medium text-[#0F172A]">Start Time *</label>
                <Input
                  type="time"
                  required
                  value={form.interviewStartTime}
                  onChange={(e) => setForm((f) => ({ ...f, interviewStartTime: e.target.value }))}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#0F172A]">Duration *</label>
                <Select
                  value={String(form.durationMinutes)}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))
                  }
                >
                  <option value="15">15 min</option>
                  <option value="30">30 min</option>
                  <option value="45">45 min</option>
                  <option value="60">60 min</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#0F172A]">Time Zone *</label>
                <Select
                  value={form.timeZone}
                  onChange={(e) => setForm((f) => ({ ...f, timeZone: e.target.value }))}
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </Select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">Interviewer Name *</label>
              <Input
                required
                value={form.interviewerName}
                onChange={(e) => setForm((f) => ({ ...f, interviewerName: e.target.value }))}
                placeholder="e.g. Priya Verma"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#0F172A]">
                Interviewer Email (Optional)
              </label>
              <Input
                type="email"
                value={form.interviewerEmail}
                onChange={(e) => setForm((f) => ({ ...f, interviewerEmail: e.target.value }))}
                placeholder="interviewer@healbharatservices.com"
              />
            </div>

            {hrInterviewers && hrInterviewers.length > 0 && (
              <div className="sm:col-span-2">
                <label className="mb-1 block font-medium text-[#0F172A]">
                  Assign HR Staff Owner (Optional)
                </label>
                <Select
                  value={form.assignedHrUid}
                  onChange={(e) => {
                    const uid = e.target.value;
                    const match = hrInterviewers.find((h) => h.uid === uid);
                    setForm((f) => ({
                      ...f,
                      assignedHrUid: uid,
                      interviewerName: f.interviewerName || match?.fullName || '',
                      interviewerEmail: f.interviewerEmail || match?.email || '',
                    }));
                  }}
                >
                  <option value="">Unassigned / General Interview</option>
                  {hrInterviewers.map((h) => (
                    <option key={h.uid} value={h.uid}>
                      {h.hrEmployeeId} — {h.fullName} ({h.designation})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <label className="block font-medium text-[#0F172A]">Google Meet Link *</label>
                <a
                  href="https://meet.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open Google Meet
                </a>
              </div>
              <Input
                type="url"
                required
                value={form.googleMeetLink}
                onChange={(e) => setForm((f) => ({ ...f, googleMeetLink: e.target.value }))}
                placeholder="https://meet.google.com/abc-defg-hij"
              />
              {!meetLinkValid && (
                <p className="mt-1 text-[11px] text-[#DC2626]">
                  Enter a valid HTTPS Google Meet URL (e.g., https://meet.google.com/abc-defg-hij).
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-[#0F172A]">
                Additional Instructions (Included in Invitation Email)
              </label>
              <Textarea
                value={form.additionalInstructions}
                onChange={(e) => setForm((f) => ({ ...f, additionalInstructions: e.target.value }))}
                placeholder="Optional topics to prepare, portfolio/GitHub link request..."
                rows={2}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-[#0F172A]">
                Internal Notes (Admin-Only — Never Sent to Applicant)
              </label>
              <Textarea
                value={form.internalNotes}
                onChange={(e) => setForm((f) => ({ ...f, internalNotes: e.target.value }))}
                placeholder="Internal HR notes or source reference..."
                rows={2}
              />
            </div>

            <div className="sm:col-span-2 flex items-center justify-between border-t border-[#E2E8F0] pt-4">
              <p className="text-[11px] text-[#64748B]">
                No WorkDesk candidate account, password, or DP01–DP10 workflow will be created.
              </p>
              <Button type="submit" variant="primary" disabled={submitting}>
                <CalendarPlus className="h-4 w-4" />
                {submitting ? 'Scheduling & Queueing Email...' : 'Assign Interview & Send Invitation'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
