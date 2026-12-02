import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CandidateAgreementRecord,
  CandidateRecord,
  CompanySettings,
  ExitClearanceRecord,
  FinalDeclarationRecord,
  OfferAcceptanceRecord,
  OfferLetterData,
  OnboardingApprovalRecord,
  SignatureEvidenceRecord,
} from '@workdesk/shared';
import { formatCandidateDisplayName } from '@workdesk/shared';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

export function computeSha256(buffer: Buffer | string): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

class PdfBuilder {
  private doc!: PDFDocument;
  private page!: PDFPage;
  private font!: PDFFont;
  private boldFont!: PDFFont;
  private y = 780;
  private readonly margin = 50;
  private readonly maxWidth = 495;

  async init(title: string, subtitle: string) {
    this.doc = await PDFDocument.create();
    this.font = await this.doc.embedFont(StandardFonts.Helvetica);
    this.boldFont = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.addPage();
    this.drawHeader(title, subtitle);
  }

  private addPage() {
    this.page = this.doc.addPage([595, 842]); // A4
    this.y = 790;
  }

  private ensureSpace(needed = 24) {
    if (this.y - needed < 55) {
      this.addPage();
    }
  }

  private drawHeader(title: string, subtitle: string) {
    this.page.drawRectangle({
      x: 0,
      y: 782,
      width: 595,
      height: 60,
      color: rgb(0.063, 0.141, 0.231), // #10243B
    });
    this.page.drawText(title, {
      x: this.margin,
      y: 812,
      size: 14,
      font: this.boldFont,
      color: rgb(1, 1, 1),
    });
    this.page.drawText(subtitle, {
      x: this.margin,
      y: 794,
      size: 9,
      font: this.font,
      color: rgb(0.8, 0.85, 0.92),
    });
    this.y = 755;
  }

  addHeading(text: string) {
    this.ensureSpace(26);
    this.y -= 6;
    this.page.drawText(text, {
      x: this.margin,
      y: this.y,
      size: 11,
      font: this.boldFont,
      color: rgb(0.063, 0.141, 0.231),
    });
    this.y -= 16;
  }

  addKeyValue(label: string, value: string) {
    this.ensureSpace(16);
    this.page.drawText(`${label}:`, {
      x: this.margin,
      y: this.y,
      size: 9.5,
      font: this.boldFont,
      color: rgb(0.25, 0.3, 0.38),
    });
    this.page.drawText(value || '—', {
      x: this.margin + 145,
      y: this.y,
      size: 9.5,
      font: this.font,
      color: rgb(0.06, 0.09, 0.16),
    });
    this.y -= 15;
  }

  addParagraph(text: string, fontSize = 9.5) {
    const lines = wrapText(text, this.font, fontSize, this.maxWidth);
    for (const line of lines) {
      this.ensureSpace(14);
      if (line) {
        this.page.drawText(line, {
          x: this.margin,
          y: this.y,
          size: fontSize,
          font: this.font,
          color: rgb(0.06, 0.09, 0.16),
        });
      }
      this.y -= 13;
    }
    this.y -= 4;
  }

  async addSignatureBlock(
    method: string,
    signatureValue: string,
    signerName: string,
    signedAt: string,
    refId: string
  ) {
    this.ensureSpace(90);
    this.y -= 10;
    this.page.drawLine({
      start: { x: this.margin, y: this.y },
      end: { x: this.margin + this.maxWidth, y: this.y },
      thickness: 0.75,
      color: rgb(0.8, 0.84, 0.89),
    });
    this.y -= 18;

    if (method === 'DRAWN_CANVAS' && signatureValue.startsWith('data:image/png;base64,')) {
      try {
        const b64 = signatureValue.replace(/^data:image\/png;base64,/, '');
        const pngImage = await this.doc.embedPng(Buffer.from(b64, 'base64'));
        this.page.drawImage(pngImage, {
          x: this.margin,
          y: this.y - 36,
          width: 140,
          height: 36,
        });
        this.y -= 44;
      } catch {
        this.addKeyValue('Electronic Signature', `[Drawn Signature by ${signerName}]`);
      }
    } else {
      this.page.drawText(signatureValue, {
        x: this.margin,
        y: this.y,
        size: 13,
        font: this.boldFont,
        color: rgb(0.145, 0.388, 0.922),
      });
      this.y -= 18;
    }

    this.addKeyValue('Signed By', signerName);
    this.addKeyValue('Signature Method', method);
    this.addKeyValue('Signed Timestamp', signedAt);
    this.addKeyValue('Verification Reference', refId);
  }

  async addQrVerificationBlock(qrPngBuffer: Buffer, verifyUrl: string, docRef: string) {
    this.ensureSpace(85);
    this.y -= 10;
    const pngImg = await this.doc.embedPng(qrPngBuffer);
    this.page.drawImage(pngImg, {
      x: this.margin,
      y: this.y - 60,
      width: 60,
      height: 60,
    });
    this.page.drawText('Document Authenticity Verification', {
      x: this.margin + 72,
      y: this.y - 14,
      size: 9.5,
      font: this.boldFont,
      color: rgb(0.063, 0.141, 0.231),
    });
    this.page.drawText(`Reference: ${docRef}`, {
      x: this.margin + 72,
      y: this.y - 28,
      size: 8.5,
      font: this.font,
      color: rgb(0.25, 0.3, 0.38),
    });
    this.page.drawText(`Verify at: ${verifyUrl}`, {
      x: this.margin + 72,
      y: this.y - 42,
      size: 8,
      font: this.font,
      color: rgb(0.145, 0.388, 0.922),
    });
    this.y -= 72;
  }

  async toBuffer(): Promise<{ buffer: Buffer; sha256: string }> {
    const pages = this.doc.getPages();
    const total = pages.length;
    const genDate = new Date().toISOString().slice(0, 10);
    pages.forEach((p, idx) => {
      p.drawText(
        `Heal Bharat Services LLP (ACR-1569) · Generated ${genDate} · Page ${idx + 1} of ${total}`,
        {
          x: this.margin,
          y: 24,
          size: 7.5,
          font: this.font,
          color: rgb(0.45, 0.5, 0.58),
        }
      );
    });
    const bytes = await this.doc.save();
    const buffer = Buffer.from(bytes);
    return {
      buffer,
      sha256: computeSha256(buffer),
    };
  }
}

function resolveCanvaTemplatePath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../assets/canva-offer-template.pdf'),
    path.resolve(process.cwd(), 'assets/canva-offer-template.pdf'),
    path.resolve(process.cwd(), 'backend/assets/canva-offer-template.pdf'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Canva 6-page Offer Letter template (canva-offer-template.pdf) not found.');
}

function formatOfferDisplayDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatWorkMode(mode: string | undefined): string {
  if (!mode) return 'Remote';
  return mode.charAt(0).toUpperCase() + mode.slice(1).toLowerCase();
}

export async function generateOfferPdfBuffer(offer: OfferLetterData) {
  const templateBytes = fs.readFileSync(resolveCanvaTemplatePath());
  const doc = await PDFDocument.load(templateBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const pages = doc.getPages();
  const page1 = pages[0];
  if (!page1) {
    throw new Error('Canva Offer Letter template is missing Page 1.');
  }

  const textDark = rgb(0.08, 0.11, 0.17);
  const textMuted = rgb(0.22, 0.27, 0.35);

  // Clear only the dynamic body area on Page 1 while preserving the exact Canva top banner,
  // "OFFICIAL INTERNSHIP / TRAINING OFFER LETTER" heading + rule, and bottom gradient bar.
  page1.drawRectangle({
    x: 18,
    y: 24,
    width: 559,
    height: 645,
    color: rgb(1, 1, 1),
  });

  const left = 32;
  const maxWidth = 530;
  let y = 648;

  const drawLine = (text: string, opts?: { bold?: boolean; size?: number; color?: ReturnType<typeof rgb>; gap?: number }) => {
    const size = opts?.size ?? 10.5;
    const f = opts?.bold ? boldFont : font;
    const color = opts?.color ?? textDark;
    const gap = opts?.gap ?? 15;
    page1.drawText(text, { x: left, y, size, font: f, color });
    y -= gap;
  };

  const drawWrapped = (text: string, opts?: { bold?: boolean; size?: number; color?: ReturnType<typeof rgb>; lineGap?: number; afterGap?: number }) => {
    const size = opts?.size ?? 10.5;
    const f = opts?.bold ? boldFont : font;
    const color = opts?.color ?? textDark;
    const lineGap = opts?.lineGap ?? 14.5;
    const lines = wrapText(text, f, size, maxWidth);
    for (const line of lines) {
      if (y < 40) break;
      if (line) {
        page1.drawText(line, { x: left, y, size, font: f, color });
      }
      y -= lineGap;
    }
    y -= opts?.afterGap ?? 6;
  };

  // Top-right offer reference & version for audit traceability
  const refLabel = `Ref: ${offer.offerReferenceNumber} (v${offer.currentVersion})`;
  const refWidth = font.widthOfTextAtSize(refLabel, 9);
  page1.drawText(refLabel, {
    x: left + maxWidth - refWidth,
    y: 648,
    size: 9,
    font,
    color: textMuted,
  });

  drawLine(`Date : ${formatOfferDisplayDate(offer.issueDate)}`, { bold: true, size: 10.5, gap: 15 });
  drawLine(`Candidate ID : ${offer.candidateId}`, { bold: true, size: 10.5, gap: 22 });

  drawLine(offer.candidateFullName, { bold: true, size: 11, gap: 20 });
  drawLine('Congratulations!', { size: 10.5, gap: 20 });

  drawLine('We are delighted to inform you that you have been selected for the position of:', {
    size: 10.5,
    gap: 20,
  });

  drawLine(offer.designation, { bold: true, size: 11.5, gap: 15 });
  drawLine('at Heal Bharat Services.', { size: 10.5, gap: 20 });

  drawWrapped(
    'Your profile, technical capabilities, communication skills, and overall performance during the interview process demonstrated strong potential and enthusiasm. We are excited to welcome you to our growing professional ecosystem.',
    { size: 10.5, lineGap: 15, afterGap: 10 }
  );

  drawLine('INTERNSHIP DETAILS', { bold: true, size: 10.5, gap: 18 });
  drawLine(`Department : ${offer.departmentName || 'General'}`, { size: 10.5, gap: 15 });
  drawLine(`Duration : ${offer.duration} (${formatOfferDisplayDate(offer.internshipStartDate)} to ${formatOfferDisplayDate(offer.internshipEndDate)})`, {
    size: 10.5,
    gap: 15,
  });
  drawLine(`Joining Date : ${formatOfferDisplayDate(offer.internshipStartDate)}`, { size: 10.5, gap: 15 });
  drawLine(`Work Mode : ${formatWorkMode(offer.internshipMode)}`, { size: 10.5, gap: 15 });
  drawLine(`Onboarding Manager : ${offer.reportingManager || 'Assigned by HR'}`, { size: 10.5, gap: 15 });

  const stipendText =
    offer.stipendType === 'PAID' && offer.stipendAmount
      ? `INR ${offer.stipendAmount} / month`
      : 'Performance-Based (Unpaid / Evaluation Model)';
  drawLine(`Stipend : ${stipendText}`, { size: 10.5, gap: 15 });
  drawLine(`Offer Valid Until : ${formatOfferDisplayDate(offer.expiryDate)}`, { size: 10.5, gap: 18 });

  if (offer.specialConditions?.trim()) {
    drawWrapped(`Additional Terms : ${offer.specialConditions.trim()}`, {
      size: 9.8,
      color: textMuted,
      lineGap: 13.5,
      afterGap: 8,
    });
  }

  drawWrapped(
    'At Heal Bharat Services, we believe in innovation, discipline, learning, and performance-driven growth. During your internship/training journey, you will have the opportunity to work on real-world projects, collaborate with teams, and gain valuable industry exposure.',
    { size: 10.5, lineGap: 15, afterGap: 4 }
  );

  // Pages 2–5 are preserved verbatim from the official 6-page Canva template (including
  // Important Professional Notice, Director signature & ACR-1569 stamp, Roles & Expectations,
  // Stipend & Document Framework, Academic & Legal Notices, and Partner/Registration logos).

  // Page 6: Populate Candidate Declaration & Acceptance fields cleanly on the blank lines
  const page6 = pages[5];
  if (page6) {
    // Fill "I, ____, hereby confirm that:" line
    page6.drawRectangle({
      x: 41,
      y: 726,
      width: 264,
      height: 14,
      color: rgb(1, 1, 1),
    });
    page6.drawText(offer.candidateFullName, {
      x: 44,
      y: 729,
      size: 10,
      font: boldFont,
      color: textDark,
    });

    // Fill Candidate Name line
    page6.drawText(offer.candidateFullName, {
      x: 158,
      y: 453,
      size: 10,
      font: boldFont,
      color: textDark,
    });

    if (offer.status === 'ACCEPTED' && offer.respondedAt) {
      page6.drawText(`Digitally Accepted (${offer.candidateId})`, {
        x: 158,
        y: 420,
        size: 9.5,
        font,
        color: textDark,
      });
      page6.drawText(formatOfferDisplayDate(offer.respondedAt), {
        x: 158,
        y: 388,
        size: 9.5,
        font,
        color: textDark,
      });
    }
  }

  const bytes = await doc.save();
  const buffer = Buffer.from(bytes);
  return {
    buffer,
    sha256: computeSha256(buffer),
  };
}

export async function generateOfferAcceptancePdfBuffer(
  offer: OfferLetterData,
  acceptance: OfferAcceptanceRecord
) {
  const b = new PdfBuilder();
  await b.init(
    offer.companyLegalName || 'Heal Bharat Services LLP',
    `OFFER ACCEPTANCE ACKNOWLEDGEMENT · Ref: ${offer.offerReferenceNumber}`
  );

  b.addHeading('Offer Acceptance Confirmation');
  b.addKeyValue('Offer Reference', offer.offerReferenceNumber);
  b.addKeyValue('Offer Version', `v${acceptance.offerVersion}`);
  b.addKeyValue('Candidate ID', acceptance.candidateId);
  b.addKeyValue('Candidate Name', acceptance.candidateNameSnapshot);
  b.addKeyValue('Original Offer SHA-256', acceptance.documentSha256);
  b.addKeyValue('Accepted Timestamp', acceptance.acceptedAt);
  b.addKeyValue('Auth Confirmation Ref', acceptance.authConfirmationRef);
  b.addKeyValue('Request ID', acceptance.requestId);

  b.addHeading('Acceptance Declaration');
  b.addParagraph(acceptance.acceptanceDeclaration);

  return b.toBuffer();
}

export async function generateSignedAgreementPdfBuffer(
  agreement: CandidateAgreementRecord,
  signature: SignatureEvidenceRecord,
  company: CompanySettings
) {
  const b = new PdfBuilder();
  await b.init(
    company.companyLegalName || 'Heal Bharat Services LLP',
    `${agreement.title} · Ref: ${agreement.agreementReference} (v${agreement.templateVersion})`
  );

  b.addHeading('Agreement Metadata');
  b.addKeyValue('Agreement Reference', agreement.agreementReference);
  b.addKeyValue('Agreement Type', agreement.agreementType.replace(/_/g, ' '));
  b.addKeyValue('Candidate ID', agreement.candidateId);
  b.addKeyValue('Candidate Name', signature.candidateNameSnapshot);
  b.addKeyValue('Original Content Hash', signature.originalDocumentHash);

  b.addHeading('Agreement Terms');
  b.addParagraph(agreement.renderedContent);

  if (signature.acceptedClauses.length > 0) {
    b.addHeading('Acknowledged Mandatory Clauses');
    for (const c of signature.acceptedClauses) {
      b.addParagraph(`[ACKNOWLEDGED] ${c}`);
    }
  }

  b.addHeading('Candidate Electronic Acknowledgement & Signature');
  b.addParagraph(signature.signingDeclaration);
  await b.addSignatureBlock(
    signature.signatureMethod,
    signature.signatureValue,
    signature.candidateNameSnapshot,
    signature.signedAt,
    signature.id
  );

  return b.toBuffer();
}

export async function generateDeclarationPdfBuffer(
  declaration: FinalDeclarationRecord,
  candidate: CandidateRecord,
  company: CompanySettings
) {
  const b = new PdfBuilder();
  await b.init(
    company.companyLegalName || 'Heal Bharat Services LLP',
    `FINAL CANDIDATE DECLARATION · ${candidate.candidateId}`
  );

  b.addHeading('Candidate Information');
  b.addKeyValue('Candidate ID', candidate.candidateId);
  b.addKeyValue('Full Name', formatCandidateDisplayName(candidate));
  b.addKeyValue('Submission Timestamp', declaration.submittedAt);

  b.addHeading('Confirmed Onboarding Declarations');
  for (const item of declaration.confirmedItems) {
    b.addParagraph(`[CONFIRMED] ${item}`);
  }

  b.addHeading('Declaration Statement');
  b.addParagraph(declaration.declarationText);

  await b.addSignatureBlock(
    declaration.signatureMethod,
    declaration.signatureValue,
    declaration.candidateNameSnapshot,
    declaration.submittedAt,
    declaration.id
  );

  return b.toBuffer();
}

export async function generateCompletionAcknowledgementPdfBuffer(
  approval: OnboardingApprovalRecord,
  candidate: CandidateRecord,
  company: CompanySettings
) {
  const b = new PdfBuilder();
  await b.init(
    company.companyLegalName || 'Heal Bharat Services LLP',
    `ONBOARDING COMPLETION ACKNOWLEDGEMENT · ${approval.approvalReference}`
  );

  b.addHeading('Onboarding Approval Summary');
  b.addKeyValue('Approval Reference', approval.approvalReference);
  b.addKeyValue('Candidate ID', candidate.candidateId);
  b.addKeyValue('Candidate Name', formatCandidateDisplayName(candidate));
  b.addKeyValue('Designation', candidate.administrativeInformation?.designation || '—');
  b.addKeyValue('Department', candidate.administrativeInformation?.departmentName || '—');
  b.addKeyValue('Batch', candidate.administrativeInformation?.batchName || '—');
  b.addKeyValue('Approved By (Admin UID)', approval.approvedByUid);
  b.addKeyValue('Approval Timestamp', approval.approvedAt);

  if (approval.remarks) {
    b.addHeading('HR Remarks');
    b.addParagraph(approval.remarks);
  }

  b.addParagraph(
    'Note: This acknowledgement confirms completion of administrative onboarding requirements only and does not constitute an internship completion or experience certificate.'
  );

  return b.toBuffer();
}

export async function generateExitAcknowledgementPdfBuffer(
  exitRecord: ExitClearanceRecord,
  company: CompanySettings
) {
  const b = new PdfBuilder();
  await b.init(
    company.companyLegalName || 'Heal Bharat Services LLP',
    `EXIT & CLEARANCE ACKNOWLEDGEMENT · ${exitRecord.candidateId}`
  );

  b.addHeading('Exit & Clearance Summary');
  b.addKeyValue('Candidate ID', exitRecord.candidateId);
  b.addKeyValue('Candidate Name', exitRecord.candidateName);
  b.addKeyValue('Designation', exitRecord.designation || 'Intern');
  b.addKeyValue('Department', exitRecord.departmentName || '—');
  b.addKeyValue('Requested Exit Date', exitRecord.requestedExitDate);
  b.addKeyValue('Effective Exit Date', exitRecord.effectiveExitDate || exitRecord.requestedExitDate);
  b.addKeyValue('Exit Status', exitRecord.status);
  b.addKeyValue('Reason', exitRecord.reason);

  if (exitRecord.handoverDetails) {
    b.addHeading('Handover Summary');
    b.addParagraph(exitRecord.handoverDetails);
  }

  b.addHeading('Clearance Checklist');
  for (const item of exitRecord.checklist) {
    b.addParagraph(
      `[${item.completed ? 'COMPLETED' : 'PENDING'}] ${item.label}${item.notes ? ` — ${item.notes}` : ''}`
    );
  }

  if (exitRecord.adminRemarks) {
    b.addHeading('Administrative Remarks');
    b.addParagraph(exitRecord.adminRemarks);
  }

  return b.toBuffer();
}
