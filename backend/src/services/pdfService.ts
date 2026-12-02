import crypto from 'node:crypto';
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

export async function generateOfferPdfBuffer(offer: OfferLetterData) {
  const b = new PdfBuilder();
  await b.init(
    offer.companyLegalName || 'Heal Bharat Services LLP',
    `INTERNSHIP OFFER LETTER · Ref: ${offer.offerReferenceNumber} (v${offer.currentVersion})`
  );

  b.addHeading('Candidate & Offer Details');
  b.addKeyValue('Offer Reference', offer.offerReferenceNumber);
  b.addKeyValue('Issue Date', offer.issueDate);
  b.addKeyValue('Valid Until', offer.expiryDate);
  b.addKeyValue('Candidate Name', offer.candidateFullName);
  b.addKeyValue('Candidate ID', offer.candidateId);
  b.addKeyValue('Email Address', offer.candidateEmail);

  b.addHeading('Internship Assignment');
  b.addKeyValue('Designation', offer.designation);
  b.addKeyValue('Department', offer.departmentName || 'Assigned upon joining');
  b.addKeyValue('Batch', offer.batchName || '—');
  b.addKeyValue('Internship Type / Mode', `${offer.internshipType} / ${offer.internshipMode}`);
  b.addKeyValue('Reporting Manager', offer.reportingManager || 'To be assigned');
  b.addKeyValue('Duration', `${offer.internshipStartDate} to ${offer.internshipEndDate} (${offer.duration})`);
  b.addKeyValue('Working Hours', offer.workingHours);
  b.addKeyValue(
    'Stipend',
    offer.stipendType === 'PAID' && offer.stipendAmount
      ? `INR ${offer.stipendAmount} / month`
      : offer.stipendType
  );

  if (offer.joiningInstructions) {
    b.addHeading('Joining Instructions');
    b.addParagraph(offer.joiningInstructions);
  }

  if (offer.specialConditions) {
    b.addHeading('Special Conditions');
    b.addParagraph(offer.specialConditions);
  }

  b.addHeading('Authorized Signatory');
  b.addKeyValue('Signatory Name', offer.authorizedSignatoryName);
  b.addKeyValue('Signatory Designation', offer.authorizedSignatoryDesignation);
  b.addKeyValue('Registered Office', offer.companyAddress);

  return b.toBuffer();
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
