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
  const italicFont = await doc.embedFont(StandardFonts.HelveticaOblique);

  const pages = doc.getPages();
  const page1 = pages[0];
  if (!page1) {
    throw new Error('Canva Offer Letter template is missing Page 1.');
  }

  const navy = rgb(0.063, 0.141, 0.231); // #10243B
  const accentBlue = rgb(0.145, 0.388, 0.922); // #2563EB
  const textDark = rgb(0.09, 0.13, 0.2);
  const textMuted = rgb(0.32, 0.38, 0.48);
  const cardBg = rgb(0.973, 0.98, 0.988); // #F8FAFC
  const cardBorder = rgb(0.84, 0.87, 0.91); // #D6DEE8
  const rowAlt = rgb(0.945, 0.96, 0.98);
  const white = rgb(1, 1, 1);

  const marginX = 36;
  const contentWidth = 523; // 595.5 - 72

  const createPageHelpers = (page: (typeof pages)[number], minY = 82) => {
    let curY = 770;
    const setY = (nextY: number) => {
      curY = nextY;
    };
    const getY = () => curY;

    const drawHeading = (
      title: string,
      opts?: { size?: number; color?: ReturnType<typeof rgb>; afterGap?: number; underline?: boolean }
    ) => {
      const size = opts?.size ?? 15;
      const color = opts?.color ?? navy;
      page.drawText(title, { x: marginX, y: curY, size, font: boldFont, color });
      if (opts?.underline) {
        page.drawLine({
          start: { x: marginX, y: curY - 5 },
          end: { x: marginX + contentWidth, y: curY - 5 },
          thickness: 1.2,
          color: accentBlue,
        });
      }
      curY -= opts?.afterGap ?? 22;
    };

    const drawParagraph = (
      text: string,
      opts?: {
        size?: number;
        bold?: boolean;
        italic?: boolean;
        color?: ReturnType<typeof rgb>;
        lineHeight?: number;
        afterGap?: number;
        indent?: number;
      }
    ) => {
      const size = opts?.size ?? 12.2;
      const f = opts?.bold ? boldFont : opts?.italic ? italicFont : font;
      const color = opts?.color ?? textDark;
      const lineHeight = opts?.lineHeight ?? Math.round(size * 1.48 * 10) / 10;
      const indent = opts?.indent ?? 0;
      const lines = wrapText(text, f, size, contentWidth - indent);
      for (const line of lines) {
        if (curY < minY) break;
        if (line) {
          page.drawText(line, { x: marginX + indent, y: curY, size, font: f, color });
        }
        curY -= lineHeight;
      }
      curY -= opts?.afterGap ?? 8;
    };

    const drawBullets = (
      items: string[],
      opts?: { size?: number; lineHeight?: number; itemGap?: number; afterGap?: number }
    ) => {
      const size = opts?.size ?? 12;
      const lineHeight = opts?.lineHeight ?? 17.5;
      const itemGap = opts?.itemGap ?? 4;
      for (const item of items) {
        if (curY < minY) break;
        const lines = wrapText(item, font, size, contentWidth - 18);
        lines.forEach((line, idx) => {
          if (curY < minY) return;
          if (idx === 0) {
            page.drawText('•', { x: marginX + 4, y: curY, size: size + 1, font: boldFont, color: accentBlue });
          }
          page.drawText(line, { x: marginX + 18, y: curY, size, font, color: textDark });
          curY -= lineHeight;
        });
        curY -= itemGap;
      }
      curY -= opts?.afterGap ?? 6;
    };

    return { setY, getY, drawHeading, drawParagraph, drawBullets };
  };

  // ============================================================================
  // PAGE 1: OFFICIAL OFFER LETTER, CANDIDATE BLOCK & STRUCTURED DETAILS CARD
  // Preserve top HBS wave/logo banner (y >= 720) & bottom gradient bar (y <= 24)
  // ============================================================================
  page1.drawRectangle({ x: 0, y: 24, width: 595.5, height: 696, color: white });

  const p1 = createPageHelpers(page1, 44);
  p1.setY(696);

  // Main Title (19 pt Bold) + Accent Rule
  page1.drawText('OFFICIAL INTERNSHIP / TRAINING OFFER LETTER', {
    x: marginX,
    y: p1.getY(),
    size: 18.5,
    font: boldFont,
    color: navy,
  });
  page1.drawLine({
    start: { x: marginX, y: p1.getY() - 8 },
    end: { x: marginX + contentWidth, y: p1.getY() - 8 },
    thickness: 1.6,
    color: navy,
  });
  p1.setY(p1.getY() - 28);

  // Metadata / Candidate Header Card (2-column aligned)
  const metaCardTop = p1.getY();
  const metaCardHeight = 54;
  page1.drawRectangle({
    x: marginX,
    y: metaCardTop - metaCardHeight,
    width: contentWidth,
    height: metaCardHeight,
    color: cardBg,
    borderColor: cardBorder,
    borderWidth: 0.9,
  });
  page1.drawText(`Issue Date: ${formatOfferDisplayDate(offer.issueDate)}`, {
    x: marginX + 14,
    y: metaCardTop - 20,
    size: 12,
    font: boldFont,
    color: textDark,
  });
  page1.drawText(`Candidate ID: ${offer.candidateId}`, {
    x: marginX + 14,
    y: metaCardTop - 40,
    size: 12,
    font: boldFont,
    color: textDark,
  });

  const refText = `Offer Ref: ${offer.offerReferenceNumber} (v${offer.currentVersion})`;
  const validText = `Offer Valid Until: ${formatOfferDisplayDate(offer.expiryDate)}`;
  page1.drawText(refText, {
    x: marginX + contentWidth - 14 - font.widthOfTextAtSize(refText, 11.5),
    y: metaCardTop - 20,
    size: 11.5,
    font,
    color: textMuted,
  });
  page1.drawText(validText, {
    x: marginX + contentWidth - 14 - boldFont.widthOfTextAtSize(validText, 11.5),
    y: metaCardTop - 40,
    size: 11.5,
    font: boldFont,
    color: accentBlue,
  });
  p1.setY(metaCardTop - metaCardHeight - 24);

  // Candidate Greeting & Designation Hierarchy
  p1.drawParagraph(`Dear ${offer.candidateFullName},`, {
    size: 13.5,
    bold: true,
    color: navy,
    afterGap: 4,
  });
  p1.drawParagraph('Congratulations!', {
    size: 13,
    bold: true,
    color: accentBlue,
    afterGap: 6,
  });
  p1.drawParagraph('We are delighted to inform you that you have been selected for the position of:', {
    size: 12.5,
    lineHeight: 18,
    afterGap: 6,
  });

  // Highlighted Role Banner
  const roleBoxTop = p1.getY();
  const roleBoxHeight = 42;
  page1.drawRectangle({
    x: marginX,
    y: roleBoxTop - roleBoxHeight,
    width: contentWidth,
    height: roleBoxHeight,
    color: rowAlt,
    borderColor: accentBlue,
    borderWidth: 1,
  });
  page1.drawRectangle({
    x: marginX,
    y: roleBoxTop - roleBoxHeight,
    width: 4,
    height: roleBoxHeight,
    color: accentBlue,
  });
  page1.drawText(offer.designation, {
    x: marginX + 14,
    y: roleBoxTop - 20,
    size: 15,
    font: boldFont,
    color: navy,
  });
  page1.drawText(`at ${offer.companyLegalName || 'Heal Bharat Services LLP'}`, {
    x: marginX + 14,
    y: roleBoxTop - 35,
    size: 11.5,
    font,
    color: textMuted,
  });
  p1.setY(roleBoxTop - roleBoxHeight - 18);

  p1.drawParagraph(
    'Your profile, technical capabilities, communication skills, and overall performance during the interview process demonstrated strong potential and enthusiasm. We are excited to welcome you to our growing professional ecosystem.',
    { size: 12.5, lineHeight: 18.5, afterGap: 14 }
  );

  // Structured Internship Details Table
  p1.drawHeading('INTERNSHIP DETAILS', { size: 15, afterGap: 14, underline: true });

  const stipendText =
    offer.stipendType === 'PAID' && offer.stipendAmount
      ? `INR ${offer.stipendAmount} / month`
      : 'Performance-Based (Unpaid / Evaluation Model)';

  const detailRows: Array<[string, string]> = [
    ['Department', offer.departmentName || 'General'],
    ['Duration', `${offer.duration} (${formatOfferDisplayDate(offer.internshipStartDate)} to ${formatOfferDisplayDate(offer.internshipEndDate)})`],
    ['Joining Date', formatOfferDisplayDate(offer.internshipStartDate)],
    ['Work Mode', formatWorkMode(offer.internshipMode)],
    ['Onboarding Manager', offer.reportingManager || 'Assigned by HR'],
    ['Stipend', stipendText],
    ['Offer Valid Until', formatOfferDisplayDate(offer.expiryDate)],
  ];

  const rowH = 24;
  const tableTop = p1.getY() + 4;
  const tableHeight = detailRows.length * rowH;
  page1.drawRectangle({
    x: marginX,
    y: tableTop - tableHeight,
    width: contentWidth,
    height: tableHeight,
    color: white,
    borderColor: cardBorder,
    borderWidth: 0.9,
  });

  detailRows.forEach(([label, value], idx) => {
    const rowY = tableTop - idx * rowH;
    if (idx % 2 === 0) {
      page1.drawRectangle({
        x: marginX + 0.5,
        y: rowY - rowH + 0.5,
        width: contentWidth - 1,
        height: rowH - 1,
        color: cardBg,
      });
    }
    if (idx > 0) {
      page1.drawLine({
        start: { x: marginX, y: rowY },
        end: { x: marginX + contentWidth, y: rowY },
        thickness: 0.5,
        color: cardBorder,
      });
    }
    page1.drawText(label, {
      x: marginX + 12,
      y: rowY - 16,
      size: 11.8,
      font: boldFont,
      color: textMuted,
    });
    page1.drawText(value, {
      x: marginX + 175,
      y: rowY - 16,
      size: 12,
      font: boldFont,
      color: textDark,
    });
  });

  p1.setY(tableTop - tableHeight - 18);

  if (offer.specialConditions?.trim()) {
    p1.drawParagraph(`Additional Terms: ${offer.specialConditions.trim()}`, {
      size: 11.5,
      color: textMuted,
      lineHeight: 16.5,
      afterGap: 10,
    });
  }

  p1.drawParagraph(
    'At Heal Bharat Services, we believe in innovation, discipline, learning, and performance-driven growth. During your internship/training journey, you will have the opportunity to work on real-world projects, collaborate with teams, and gain valuable industry exposure.',
    { size: 12.2, lineHeight: 18, afterGap: 4 }
  );

  // ============================================================================
  // PAGE 2: IMPORTANT PROFESSIONAL NOTICE (Preserving Director Signature & ACR-1569 Stamp)
  // ============================================================================
  const page2 = pages[1];
  if (page2) {
    // Clear only the text block above the signature/stamp (y = 435..805)
    page2.drawRectangle({ x: 14, y: 435, width: 568, height: 370, color: white });
    const p2 = createPageHelpers(page2, 442);
    p2.setY(758);
    p2.drawHeading('IMPORTANT PROFESSIONAL NOTICE', { size: 16, afterGap: 22, underline: true });
    p2.drawParagraph(
      'This opportunity is provided under a performance-based evaluation model. Selection into the program does not guarantee fixed stipend, incentives, PPO, employment conversion, or additional company benefits.',
      { size: 12.5, lineHeight: 19, afterGap: 12 }
    );
    p2.drawParagraph(
      'All rewards, recognitions, and future opportunities are solely dependent upon:',
      { size: 12.5, bold: true, lineHeight: 18.5, afterGap: 10 }
    );
    p2.drawBullets(
      [
        'Performance & Productivity',
        'Learning Ability',
        'Task Completion Quality',
        'Discipline & Professional Conduct',
        'Team Collaboration',
        'Organizational Requirements',
      ],
      { size: 12.5, lineHeight: 18.5, itemGap: 4, afterGap: 12 }
    );
    p2.drawParagraph(
      'We look forward to having you onboard and wish you success in your professional journey with Heal Bharat Services.',
      { size: 12.5, lineHeight: 19, afterGap: 8 }
    );
  }

  // ============================================================================
  // PAGE 3: ROLES, RESPONSIBILITIES & CORPORATE EXPECTATIONS
  // ============================================================================
  const page3 = pages[2];
  if (page3) {
    page3.drawRectangle({ x: 14, y: 72, width: 568, height: 734, color: white });
    const p3 = createPageHelpers(page3, 86);
    p3.setY(762);
    p3.drawParagraph('HEAL BHARAT SERVICES', {
      size: 11.5,
      bold: true,
      color: accentBlue,
      afterGap: 4,
    });
    p3.drawHeading('Roles, Responsibilities & Corporate Expectations', {
      size: 18,
      afterGap: 20,
      underline: true,
    });
    p3.drawParagraph(
      'As a selected Intern/Trainee, you are expected to maintain high professional standards throughout the internship/training period.',
      { size: 12.2, lineHeight: 18, afterGap: 10 }
    );

    p3.drawHeading('PRIMARY RESPONSIBILITIES', { size: 14.5, afterGap: 16 });
    p3.drawBullets(
      [
        'Complete assigned tasks/projects within deadlines',
        'Maintain regular communication with mentors and reporting managers',
        'Participate in meetings, reviews, and collaborative sessions',
        'Follow organizational ethics, professionalism, and company culture',
        'Respect confidentiality of company data and internal information',
        'Maintain discipline, punctuality, and active participation',
        'Submit work reports, assignments, and deliverables as instructed',
        'Avoid plagiarism, unethical conduct, or misuse of company resources',
      ],
      { size: 12, lineHeight: 17.5, itemGap: 2, afterGap: 8 }
    );

    p3.drawHeading('PERFORMANCE EVALUATION PARAMETERS', { size: 14.5, afterGap: 14 });
    p3.drawParagraph(
      'Your progress and eligibility for future opportunities will be assessed based on:',
      { size: 12, italic: true, color: textMuted, lineHeight: 17, afterGap: 6 }
    );
    p3.drawBullets(
      [
        'Technical Knowledge & Practical Skills',
        'Communication & Collaboration',
        'Attendance & Professional Discipline',
        'Problem Solving Ability',
        'Learning Adaptability',
        'Team Contribution',
        'Task Completion Quality',
        'Innovation & Initiative',
      ],
      { size: 12, lineHeight: 17.5, itemGap: 2, afterGap: 8 }
    );

    p3.drawHeading('CORPORATE COMMUNICATION', { size: 14.5, afterGap: 14 });
    p3.drawParagraph(
      'Candidates are required to stay active on official communication platforms including:',
      { size: 12, lineHeight: 17.5, afterGap: 4 }
    );
    p3.drawParagraph(
      'Email  •  WhatsApp  •  Discord  •  Company Portal  •  Internal Communication Channels',
      { size: 12, bold: true, color: navy, lineHeight: 17.5, afterGap: 8 }
    );
    p3.drawParagraph(
      'Failure to respond to official communication, complete assigned work, or maintain professional standards may impact onboarding continuation and future opportunities.',
      { size: 12, lineHeight: 17.5, afterGap: 2 }
    );
  }

  // ============================================================================
  // PAGE 4: PERFORMANCE-BASED STIPEND & POLICY FRAMEWORK
  // ============================================================================
  const page4 = pages[3];
  if (page4) {
    page4.drawRectangle({ x: 14, y: 72, width: 568, height: 734, color: white });
    const p4 = createPageHelpers(page4, 86);
    p4.setY(762);
    p4.drawParagraph('HEAL BHARAT SERVICES', {
      size: 11.5,
      bold: true,
      color: accentBlue,
      afterGap: 4,
    });
    p4.drawHeading('Performance-Based Stipend & Policy Framework', {
      size: 18,
      afterGap: 22,
      underline: true,
    });

    p4.drawHeading('PERFORMANCE-BASED STIPEND POLICY', { size: 14.5, afterGap: 16 });
    p4.drawParagraph(
      'Heal Bharat Services follows a structured performance-based evaluation system.',
      { size: 12.2, italic: true, color: textMuted, lineHeight: 18, afterGap: 4 }
    );
    p4.drawParagraph(
      'The organization does not guarantee fixed stipends or financial compensation to all candidates. Stipend eligibility depends entirely upon:',
      { size: 12.2, lineHeight: 18, afterGap: 8 }
    );
    p4.drawBullets(
      [
        'Performance Evaluation',
        'Attendance & Participation',
        'Project Contributions',
        'Task Completion & Quality',
        'Communication & Professionalism',
        'Team Lead / Mentor Assessment',
        'Organizational Requirements',
      ],
      { size: 12, lineHeight: 17.5, itemGap: 3, afterGap: 10 }
    );

    p4.drawParagraph(
      'Candidates who fail to meet company expectations, deadlines, guidelines, or quality standards may not be eligible for:',
      { size: 12.2, lineHeight: 18, afterGap: 8 }
    );
    p4.drawBullets(
      [
        'Stipend',
        'Incentives',
        'Certificates',
        'Recommendations',
        'PPO Opportunities',
        'Future Project Allocations',
      ],
      { size: 12, lineHeight: 17.5, itemGap: 3, afterGap: 12 }
    );

    p4.drawHeading('DOCUMENT VERIFICATION REQUIREMENTS', { size: 14.5, afterGap: 14 });
    p4.drawParagraph('Selected candidates must submit valid documents including:', {
      size: 12,
      italic: true,
      color: textMuted,
      lineHeight: 17.5,
      afterGap: 6,
    });
    p4.drawBullets(
      [
        'Aadhaar Card',
        'Academic Marksheet',
        'Passport Size Photograph',
        'Additional documents if requested',
      ],
      { size: 12, lineHeight: 17.5, itemGap: 2, afterGap: 8 }
    );
    p4.drawParagraph(
      'Submission of fake or misleading information may result in immediate cancellation of onboarding.',
      { size: 12, bold: true, color: navy, lineHeight: 17.5, afterGap: 2 }
    );
  }

  // ============================================================================
  // PAGE 5: ACADEMIC & LEGAL NOTICES (Preserving Partner & Registration Logos)
  // ============================================================================
  const page5 = pages[4];
  if (page5) {
    // Clear only the upper text area (y = 308..806) above "Our Project Partners" / "Company Registered"
    page5.drawRectangle({ x: 14, y: 308, width: 568, height: 498, color: white });
    const p5 = createPageHelpers(page5, 344);
    p5.setY(762);
    p5.drawHeading('ACADEMIC FLEXIBILITY NOTICE', { size: 15, afterGap: 18, underline: true });
    p5.drawParagraph(
      'Candidates appearing for college examinations, university activities, or academic commitments may request onboarding flexibility or delayed task allocation after discussion with the HR Department.',
      { size: 12.5, lineHeight: 18.5, afterGap: 16 }
    );

    p5.drawHeading('LEGAL & ORGANIZATIONAL NOTICE', { size: 15, afterGap: 16, underline: true });
    p5.drawParagraph('Heal Bharat Services reserves the right to:', {
      size: 12.5,
      bold: true,
      lineHeight: 18,
      afterGap: 8,
    });
    p5.drawBullets(
      [
        'Modify onboarding timelines',
        'Delay project allocation',
        'Withdraw onboarding',
        'Reassign teams/projects',
        'Revoke benefits or certifications',
        'Update organizational policies',
      ],
      { size: 12.2, lineHeight: 18, itemGap: 3, afterGap: 8 }
    );
    p5.drawParagraph(
      'based on company requirements, verification status, performance evaluation, operational needs, or policy compliance.',
      { size: 12.2, lineHeight: 18, afterGap: 12 }
    );

    page5.drawLine({
      start: { x: marginX, y: p5.getY() },
      end: { x: marginX + contentWidth, y: p5.getY() },
      thickness: 0.8,
      color: cardBorder,
    });
    p5.setY(p5.getY() - 18);
    p5.drawParagraph('Official Policies & Guidelines:', {
      size: 12.2,
      bold: true,
      color: navy,
      afterGap: 2,
    });
    p5.drawParagraph('https://www.healbharatservices.com/#/policies-guidelines', {
      size: 12,
      bold: true,
      color: accentBlue,
      afterGap: 4,
    });
  }

  // ============================================================================
  // PAGE 6: CANDIDATE DECLARATION & ACCEPTANCE
  // ============================================================================
  const page6 = pages[5];
  if (page6) {
    page6.drawRectangle({ x: 14, y: 72, width: 568, height: 734, color: white });
    const p6 = createPageHelpers(page6, 86);
    p6.setY(762);
    p6.drawParagraph('HEAL BHARAT SERVICES', {
      size: 11.5,
      bold: true,
      color: accentBlue,
      afterGap: 4,
    });
    p6.drawHeading('Candidate Declaration & Acceptance', {
      size: 18.5,
      afterGap: 22,
      underline: true,
    });

    p6.drawParagraph(`I, ${offer.candidateFullName}, hereby confirm that:`, {
      size: 12.5,
      bold: true,
      color: navy,
      lineHeight: 18.5,
      afterGap: 10,
    });

    p6.drawBullets(
      [
        'I have carefully read and understood all company policies, guidelines, and internship terms.',
        'I agree to maintain professionalism, confidentiality, discipline, and ethical conduct throughout the internship/training period.',
        'I understand that this opportunity follows a performance-based model and does not guarantee stipend, employment, incentives, or PPO.',
        'I understand that onboarding, certifications, project allocations, and organizational benefits are subject to performance evaluation and company policies.',
        'I confirm that all documents and information submitted by me are genuine and valid.',
        'I agree to comply with all official instructions and communication shared by Heal Bharat Services.',
      ],
      { size: 12, lineHeight: 17.5, itemGap: 6, afterGap: 14 }
    );

    // Structured Acceptance Sign-off Box
    const signBoxTop = p6.getY();
    const signBoxH = 104;
    page6.drawRectangle({
      x: marginX,
      y: signBoxTop - signBoxH,
      width: contentWidth,
      height: signBoxH,
      color: cardBg,
      borderColor: cardBorder,
      borderWidth: 0.9,
    });

    page6.drawText('Candidate Name:', {
      x: marginX + 14,
      y: signBoxTop - 24,
      size: 12,
      font: boldFont,
      color: textMuted,
    });
    page6.drawText(offer.candidateFullName, {
      x: marginX + 165,
      y: signBoxTop - 24,
      size: 12,
      font: boldFont,
      color: textDark,
    });

    page6.drawText('Candidate Signature:', {
      x: marginX + 14,
      y: signBoxTop - 54,
      size: 12,
      font: boldFont,
      color: textMuted,
    });
    page6.drawText(
      offer.status === 'ACCEPTED' && offer.respondedAt
        ? `Digitally Accepted (${offer.candidateId})`
        : '________________________________________',
      {
        x: marginX + 165,
        y: signBoxTop - 54,
        size: 12,
        font: offer.status === 'ACCEPTED' ? boldFont : font,
        color: textDark,
      }
    );

    page6.drawText('Acceptance Date:', {
      x: marginX + 14,
      y: signBoxTop - 84,
      size: 12,
      font: boldFont,
      color: textMuted,
    });
    page6.drawText(
      offer.status === 'ACCEPTED' && offer.respondedAt
        ? formatOfferDisplayDate(offer.respondedAt)
        : '________________________________________',
      {
        x: marginX + 165,
        y: signBoxTop - 84,
        size: 12,
        font,
        color: textDark,
      }
    );

    p6.setY(signBoxTop - signBoxH - 22);

    p6.drawParagraph('Authorized By: HR Department, Heal Bharat Services', {
      size: 12,
      bold: true,
      color: navy,
      afterGap: 4,
    });
    p6.drawParagraph(
      'Official Website: https://www.healbharatservices.com  |  Policies & Guidelines: https://www.healbharatservices.com/#/policies-guidelines',
      { size: 11, color: textMuted, lineHeight: 16, afterGap: 10 }
    );
    p6.drawParagraph(
      '“Building Future Professionals Through Innovation, Learning & Performance.”',
      { size: 11.5, italic: true, color: accentBlue, afterGap: 2 }
    );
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
