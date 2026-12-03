import crypto from 'node:crypto';
import {
  escapeHtml,
  type InterviewEmailEvent,
  type InterviewEventRecord,
  type InterviewRecord,
} from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';
import { Errors } from '../utils/errors.js';
import { sendEmail, type EmailSendResult } from './emailService.js';

export async function generateInterviewId(year = new Date().getFullYear()): Promise<string> {
  const counterRef = adminDb.collection('interviewCounters').doc(String(year));
  const seq = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? Number((snap.data() as { seq?: number }).seq || 0) : 0;
    const next = current + 1;
    tx.set(counterRef, { year, seq: next, updatedAt: new Date().toISOString() });
    return next;
  });
  return `HB-INT-${year}-${String(seq).padStart(6, '0')}`;
}

function getTimeZoneOffsetMinutes(timeZone: string, refDate: Date): number {
  if (timeZone === 'Asia/Kolkata' || timeZone === 'Asia/Calcutta') {
    return 330; // +05:30 fixed (India has no DST)
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(refDate);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    if (tzPart === 'GMT' || tzPart === 'UTC') return 0;
    const match = tzPart.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (!match) return 330;
    const sign = match[1] === '-' ? -1 : 1;
    const hours = Number(match[2] || 0);
    const mins = Number(match[3] || 0);
    return sign * (hours * 60 + mins);
  } catch {
    return 330;
  }
}

function formatOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

export function computeInterviewWindow(
  interviewDate: string,
  interviewStartTime: string,
  durationMinutes: number,
  timeZone = 'Asia/Kolkata'
): { startIso: string; endIso: string; displayTime: string; displayDate: string } {
  const [year, month, day] = interviewDate.split('-').map(Number);
  const [hour, minute] = interviewStartTime.split(':').map(Number);
  const approxUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const offsetMinutes = getTimeZoneOffsetMinutes(timeZone, approxUtc);
  const offsetStr = formatOffset(offsetMinutes);

  const startMs = Date.UTC(year, month - 1, day, hour, minute, 0) - offsetMinutes * 60_000;
  const endMs = startMs + durationMinutes * 60_000;

  const startIso = `${interviewDate}T${interviewStartTime}:00${offsetStr}`;
  const endLocal = new Date(endMs + offsetMinutes * 60_000);
  const endDate = endLocal.toISOString().slice(0, 10);
  const endTime = endLocal.toISOString().slice(11, 16);
  const endIso = `${endDate}T${endTime}:00${offsetStr}`;

  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const tzLabel = timeZone === 'Asia/Kolkata' ? 'IST' : timeZone;
  const displayTime = `${String(h12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${ampm} (${tzLabel})`;
  const displayDate = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return { startIso, endIso, displayTime, displayDate };
}

export async function checkInterviewerConflict(params: {
  interviewerEmail?: string | null;
  startIso: string;
  endIso: string;
  excludeDocId?: string;
}): Promise<InterviewRecord | null> {
  if (!params.interviewerEmail || !params.interviewerEmail.trim()) {
    return null;
  }
  const snap = await adminDb
    .collection('interviews')
    .where('interviewerEmail', '==', params.interviewerEmail.trim().toLowerCase())
    .get();

  const newStart = new Date(params.startIso).getTime();
  const newEnd = new Date(params.endIso).getTime();

  for (const doc of snap.docs) {
    const existing = doc.data() as InterviewRecord;
    if (params.excludeDocId && existing.id === params.excludeDocId) continue;
    if (!['SCHEDULED', 'RESCHEDULED'].includes(existing.status)) continue;

    const exStart = new Date(existing.startIso).getTime();
    const exEnd = new Date(existing.endIso).getTime();
    if (newStart < exEnd && newEnd > exStart) {
      return existing;
    }
  }
  return null;
}

export async function recordInterviewEvent(params: {
  interviewDocId: string;
  interviewId: string;
  eventType: string;
  description: string;
  actorUid: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const id = crypto.randomUUID();
  const record: InterviewEventRecord = {
    id,
    interviewDocId: params.interviewDocId,
    interviewId: params.interviewId,
    eventType: params.eventType,
    description: params.description,
    actorUid: params.actorUid,
    metadata: params.metadata,
    createdAt: new Date().toISOString(),
  };
  await adminDb.collection('interviewEvents').doc(id).set(record);
}

function wrapInterviewEmailHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#10243B;padding:22px 28px;color:#FFFFFF;">
              <div style="font-size:18px;font-weight:700;letter-spacing:0.2px;">Heal Bharat Services LLP</div>
              <div style="font-size:12px;color:#CBD5E1;margin-top:4px;">Interview Management &amp; Talent Selection</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:14px;line-height:1.65;color:#1E293B;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 28px;font-size:12px;color:#64748B;">
              <div style="font-weight:600;color:#0F172A;">Heal Bharat Services LLP</div>
              <div style="margin-top:4px;"><a href="https://healbharatservices.com" style="color:#2563EB;text-decoration:none;">https://healbharatservices.com</a></div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildInterviewEmailContent(
  eventKey: InterviewEmailEvent,
  interview: InterviewRecord,
  extra?: { reason?: string | null }
): { subject: string; html: string; text: string } {
  const { displayDate, displayTime } = computeInterviewWindow(
    interview.interviewDate,
    interview.interviewStartTime,
    interview.durationMinutes,
    interview.timeZone
  );
  const safeName = escapeHtml(interview.candidateName);
  const safePos = escapeHtml(interview.position);
  const safeId = escapeHtml(interview.interviewId);
  const safeInterviewer = escapeHtml(interview.interviewerName);
  const safeMeet = escapeHtml(interview.googleMeetLink || '');
  const safeInstr = interview.additionalInstructions
    ? escapeHtml(interview.additionalInstructions)
    : '';

  if (eventKey === 'INTERVIEW_INVITATION' || eventKey === 'INTERVIEW_RESCHEDULED' || eventKey === 'INTERVIEW_REMINDER') {
    const subject =
      eventKey === 'INTERVIEW_RESCHEDULED'
        ? `Interview Rescheduled | Heal Bharat Services LLP | ${interview.position}`
        : eventKey === 'INTERVIEW_REMINDER'
        ? `Interview Reminder | Heal Bharat Services LLP | ${interview.position}`
        : 'Interview Confirmation | Heal Bharat Services LLP';

    const intro =
      eventKey === 'INTERVIEW_RESCHEDULED'
        ? `Your online interview for the position of <strong>${safePos}</strong> has been rescheduled. Please review the updated schedule below.`
        : eventKey === 'INTERVIEW_REMINDER'
        ? `This is a friendly reminder regarding your upcoming online interview for the position of <strong>${safePos}</strong>.`
        : `We are pleased to invite you to an online interview for the position of <strong>${safePos}</strong>.`;

    const reasonHtml =
      eventKey === 'INTERVIEW_RESCHEDULED' && extra?.reason
        ? `<p style="margin:0 0 14px 0;"><strong>Reason for reschedule:</strong> ${escapeHtml(extra.reason)}</p>`
        : '';

    const bodyHtml = `
      <p style="margin:0 0 12px 0;">Dear ${safeName},</p>
      <p style="margin:0 0 12px 0;">Greetings from Heal Bharat Services LLP!</p>
      <p style="margin:0 0 16px 0;">${intro}</p>
      ${reasonHtml}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;">
        <tr><td style="padding:14px 16px;font-size:13px;">
          <div style="font-weight:700;color:#0F172A;margin-bottom:8px;">Interview Details</div>
          <div><strong>Interview ID:</strong> ${safeId}</div>
          <div><strong>Position:</strong> ${safePos}</div>
          <div><strong>Interview Date:</strong> ${escapeHtml(displayDate)}</div>
          <div><strong>Interview Time (IST):</strong> ${escapeHtml(displayTime)}</div>
          <div><strong>Duration:</strong> ${interview.durationMinutes} Minutes</div>
          <div><strong>Interviewer:</strong> ${safeInterviewer}</div>
          <div><strong>Google Meet Joining Link:</strong> <a href="${safeMeet}" style="color:#2563EB;">${safeMeet}</a></div>
        </td></tr>
      </table>
      ${
        interview.googleMeetLink
          ? `<p style="margin:0 0 20px 0;">
              <a href="${safeMeet}" style="display:inline-block;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:6px;">Join Google Meet Interview</a>
            </p>`
          : ''
      }
      ${safeInstr ? `<p style="margin:0 0 14px 0;"><strong>Additional Instructions:</strong><br/>${safeInstr}</p>` : ''}
      <div style="margin:0 0 14px 0;">
        <strong>Interview Instructions:</strong>
        <ul style="margin:6px 0 0 18px;padding:0;">
          <li>Join 5 minutes before the scheduled time.</li>
          <li>Use a stable internet connection.</li>
          <li>Ensure microphone and camera permissions work.</li>
          <li>Join from a quiet location.</li>
          <li>Keep relevant academic/project information ready.</li>
        </ul>
      </div>
      <p style="margin:14px 0 0 0;padding:10px 12px;background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px;font-size:13px;color:#1E3A8A;">
        <strong>No WorkDesk account or login is required to attend this interview.</strong>
      </p>
    `;

    const text = [
      `Dear ${interview.candidateName},`,
      '',
      'Greetings from Heal Bharat Services LLP!',
      eventKey === 'INTERVIEW_RESCHEDULED'
        ? `Your online interview for the position of ${interview.position} has been rescheduled.`
        : `We are pleased to invite you to an online interview for the position of ${interview.position}.`,
      '',
      'Interview Details:',
      `Interview ID: ${interview.interviewId}`,
      `Position: ${interview.position}`,
      `Interview Date: ${displayDate}`,
      `Interview Time (IST): ${displayTime}`,
      `Duration: ${interview.durationMinutes} Minutes`,
      `Interviewer: ${interview.interviewerName}`,
      `Google Meet Joining Link: ${interview.googleMeetLink || 'N/A'}`,
      '',
      'Instructions:',
      '- Join 5 minutes before the scheduled time.',
      '- Use a stable internet connection.',
      '- Ensure microphone and camera permissions work.',
      '- Join from a quiet location.',
      '- Keep relevant academic/project information ready.',
      '',
      'No WorkDesk account or login is required to attend this interview.',
      '',
      'Heal Bharat Services LLP',
      'https://healbharatservices.com',
    ].join('\n');

    return { subject, html: wrapInterviewEmailHtml(subject, bodyHtml), text };
  }

  if (eventKey === 'INTERVIEW_CANCELLED') {
    const subject = `Interview Cancelled | Heal Bharat Services LLP | ${interview.position}`;
    const bodyHtml = `
      <p style="margin:0 0 12px 0;">Dear ${safeName},</p>
      <p style="margin:0 0 12px 0;">Greetings from Heal Bharat Services LLP.</p>
      <p style="margin:0 0 12px 0;">We are writing to inform you that your scheduled interview (<strong>${safeId}</strong>) for the position of <strong>${safePos}</strong> on <strong>${escapeHtml(displayDate)}</strong> at <strong>${escapeHtml(displayTime)}</strong> has been cancelled.</p>
      ${extra?.reason ? `<p style="margin:0 0 12px 0;"><strong>Note:</strong> ${escapeHtml(extra.reason)}</p>` : ''}
      <p style="margin:0;">Our HR team will reach out if a new slot is scheduled. Thank you for your understanding.</p>
    `;
    const text = `Dear ${interview.candidateName},\n\nYour interview (${interview.interviewId}) for ${interview.position} on ${displayDate} at ${displayTime} has been cancelled.\n${extra?.reason ? `Note: ${extra.reason}\n` : ''}\nBest regards,\nHR Team\nHeal Bharat Services LLP\nhttps://healbharatservices.com`;
    return { subject, html: wrapInterviewEmailHtml(subject, bodyHtml), text };
  }

  if (eventKey === 'INTERVIEW_SELECTED') {
    const subject = 'Congratulations! You Have Been Selected | Heal Bharat Services LLP';
    const bodyHtml = `
      <p style="margin:0 0 12px 0;">Dear ${safeName},</p>
      <p style="margin:0 0 12px 0;">Warm greetings from Heal Bharat Services LLP!</p>
      <p style="margin:0 0 12px 0;">We are delighted to inform you that you have successfully completed our interview process and have been selected for the <strong>${safePos}</strong> opportunity.</p>
      <p style="margin:0 0 12px 0;"><strong>Congratulations on your achievement!</strong></p>
      <p style="margin:0 0 12px 0;"><strong>A Warm Welcome to the Heal Bharat Family!</strong></p>
      <p style="margin:0 0 12px 0;">We look forward to the opportunity to work with you and appreciate the time and effort you invested in the interview process.</p>
      <p style="margin:0 0 12px 0;">Our HR team will contact you separately regarding the next formal steps, applicable documentation and the official offer process.</p>
      <p style="margin:0 0 16px 0;font-size:13px;color:#475569;">Please note that this selection confirmation is not an employment or internship offer letter and does not itself confirm a joining date, stipend or other contractual terms.</p>
      <p style="margin:0;">Best regards,<br/><strong>HR Team</strong><br/>Heal Bharat Services LLP<br/>https://healbharatservices.com</p>
    `;
    const text = [
      `Dear ${interview.candidateName},`,
      '',
      'Warm greetings from Heal Bharat Services LLP!',
      `We are delighted to inform you that you have successfully completed our interview process and have been selected for the ${interview.position} opportunity.`,
      '',
      'Congratulations on your achievement!',
      'A Warm Welcome to the Heal Bharat Family!',
      '',
      'We look forward to the opportunity to work with you and appreciate the time and effort you invested in the interview process.',
      'Our HR team will contact you separately regarding the next formal steps, applicable documentation and the official offer process.',
      'Please note that this selection confirmation is not an employment or internship offer letter and does not itself confirm a joining date, stipend or other contractual terms.',
      '',
      'Best regards,',
      'HR Team',
      'Heal Bharat Services LLP',
      'https://healbharatservices.com',
    ].join('\n');
    return { subject, html: wrapInterviewEmailHtml(subject, bodyHtml), text };
  }

  if (eventKey === 'INTERVIEW_REJECTED') {
    const subject = 'Update on Your Interview | Heal Bharat Services LLP';
    const bodyHtml = `
      <p style="margin:0 0 12px 0;">Dear ${safeName},</p>
      <p style="margin:0 0 12px 0;">Thank you for taking the time to interview with Heal Bharat Services LLP for the <strong>${safePos}</strong> opportunity.</p>
      <p style="margin:0 0 12px 0;">We sincerely appreciate your interest in our organization and the effort you invested in the selection process.</p>
      <p style="margin:0 0 12px 0;">After careful consideration, we regret to inform you that we will not be moving forward with your application for this particular opportunity.</p>
      <p style="margin:0 0 16px 0;">We wish you every success in your future career and professional endeavors.</p>
      <p style="margin:0;">Best regards,<br/><strong>HR Team</strong><br/>Heal Bharat Services LLP<br/>https://healbharatservices.com</p>
    `;
    const text = [
      `Dear ${interview.candidateName},`,
      '',
      `Thank you for taking the time to interview with Heal Bharat Services LLP for the ${interview.position} opportunity.`,
      'We sincerely appreciate your interest in our organization and the effort you invested in the selection process.',
      'After careful consideration, we regret to inform you that we will not be moving forward with your application for this particular opportunity.',
      'We wish you every success in your future career and professional endeavors.',
      '',
      'Best regards,',
      'HR Team',
      'Heal Bharat Services LLP',
      'https://healbharatservices.com',
    ].join('\n');
    return { subject, html: wrapInterviewEmailHtml(subject, bodyHtml), text };
  }

  // INTERVIEW_ON_HOLD
  const subject = 'Interview Status Update | Heal Bharat Services LLP';
  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Dear ${safeName},</p>
    <p style="margin:0 0 12px 0;">Thank you for interviewing with Heal Bharat Services LLP for the <strong>${safePos}</strong> opportunity (Interview ID: <strong>${safeId}</strong>).</p>
    <p style="margin:0 0 12px 0;">Your application currently remains under review and a final decision has not yet been made.</p>
    <p style="margin:0 0 16px 0;">Our HR team will update you once a final decision is reached.</p>
    <p style="margin:0;">Best regards,<br/><strong>HR Team</strong><br/>Heal Bharat Services LLP<br/>https://healbharatservices.com</p>
  `;
  const text = `Dear ${interview.candidateName},\n\nYour application for ${interview.position} (${interview.interviewId}) remains under review and a final decision has not yet been made. Our HR team will update you once a final decision is reached.\n\nBest regards,\nHR Team\nHeal Bharat Services LLP\nhttps://healbharatservices.com`;
  return { subject, html: wrapInterviewEmailHtml(subject, bodyHtml), text };
}

export async function dispatchInterviewEmail(params: {
  eventKey: InterviewEmailEvent;
  interview: InterviewRecord;
  idempotencyKey: string;
  reason?: string | null;
}): Promise<EmailSendResult> {
  const { subject, html, text } = buildInterviewEmailContent(
    params.eventKey,
    params.interview,
    { reason: params.reason }
  );

  const result = await sendEmail({
    to: params.interview.candidateEmail,
    subject,
    html,
    text,
    eventKey: params.eventKey,
    candidateUid: null,
    candidateId: params.interview.interviewId,
    candidateName: params.interview.candidateName,
    idempotencyKey: params.idempotencyKey,
    skipBrandWrapper: true,
  });

  const nextEmailStatus = result.sent
    ? 'PROVIDER_ACCEPTED'
    : !result.configured
    ? 'QUEUED'
    : 'FAILED';

  await adminDb.collection('interviews').doc(params.interview.id).update({
    emailStatus: nextEmailStatus,
    lastEmailLogId: result.logId || params.interview.lastEmailLogId,
    lastEmailEvent: params.eventKey,
    updatedAt: new Date().toISOString(),
  });

  return result;
}

export function assertValidStatusTransition(params: {
  currentStatus: InterviewRecord['status'];
  targetDecision: 'SELECTED' | 'REJECTED' | 'ON_HOLD';
  overrideBeforeCompletion: boolean;
  overrideReason?: string | null;
}): void {
  const { currentStatus, targetDecision, overrideBeforeCompletion, overrideReason } = params;
  if (currentStatus === 'SELECTED' || currentStatus === 'REJECTED') {
    throw Errors.conflict(
      `Interview is already closed with final decision ${currentStatus}. Duplicate final decisions are blocked.`
    );
  }
  if (currentStatus === 'CANCELLED') {
    throw Errors.conflict('Cannot record a final decision on a cancelled interview.');
  }
  const completedStates = ['INTERVIEW_COMPLETED', 'RESULT_PENDING', 'ON_HOLD'];
  if (!completedStates.includes(currentStatus)) {
    if (!overrideBeforeCompletion) {
      throw Errors.badRequest(
        `Interview must be marked completed before finalizing a ${targetDecision} decision (current status: ${currentStatus}).`
      );
    }
    if (!overrideReason || overrideReason.trim().length < 5) {
      throw Errors.badRequest(
        'An administrative override reason (minimum 5 characters) is required to finalize before completion.'
      );
    }
  }
}
