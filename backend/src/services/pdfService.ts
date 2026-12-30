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

export const OFFER_PDF_TEMPLATE_VERSION = 'v3-adaptive-a4';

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

  type AdaptiveBlock = {
    measure: (scale: number) => number;
    draw: (page: (typeof pages)[number], topY: number, scale: number) => void;
    baseGap: number;
    gapWeight: number;
    minGap?: number;
  };

  const renderAdaptivePage = (
    page: (typeof pages)[number],
    startY: number,
    minY: number,
    blocks: AdaptiveBlock[],
    targetFillRatio = 0.88
  ) => {
    const availableHeight = startY - minY;
    const measureTotal = (scale: number) => {
      let h = 0;
      blocks.forEach((b, i) => {
        h += b.measure(scale);
        if (i < blocks.length - 1) {
          h += b.baseGap;
        }
      });
      return h;
    };

    // First check if content overflows at scale 1.0; if so, tighten smoothly
    let scale = 1.0;
    let contentH = measureTotal(scale);
    if (contentH > availableHeight) {
      for (const candidateScale of [0.95, 0.9, 0.85, 0.8, 0.76, 0.72]) {
        scale = candidateScale;
        contentH = measureTotal(scale);
        if (contentH <= availableHeight) break;
      }
    }

    const rawSlack = Math.max(0, availableHeight - contentH);
    const desiredExtra = Math.min(rawSlack, Math.max(0, availableHeight * targetFillRatio - contentH));
    const totalWeight = blocks.slice(0, -1).reduce((acc, b) => acc + b.gapWeight, 0);
    const overflowCompress = contentH > availableHeight ? Math.max(0.35, availableHeight / contentH) : 1;

    let curY = startY;
    blocks.forEach((b, i) => {
      const blockH = b.measure(scale);
      b.draw(page, curY, scale);
      curY -= blockH;
      if (i < blocks.length - 1) {
        let gap = b.baseGap * scale;
        if (rawSlack > 0 && totalWeight > 0) {
          gap = b.baseGap + (desiredExtra * b.gapWeight) / totalWeight;
        } else if (contentH > availableHeight) {
          gap = Math.max(b.minGap ?? 4, gap * overflowCompress);
        }
        curY -= gap;
      }
    });
  };

  const makeTitleBlock = (
    title: string,
    opts?: { size?: number; underline?: boolean; baseGap?: number; gapWeight?: number }
  ): AdaptiveBlock => {
    const baseSize = opts?.size ?? 20;
    const baseGap = opts?.baseGap ?? 16;
    const gapWeight = opts?.gapWeight ?? 1.0;
    return {
      measure: (scale) => {
        const size = baseSize * Math.max(0.88, scale);
        const lines = wrapText(title, boldFont, size, contentWidth);
        return lines.length * (size * 1.25) + (opts?.underline ? 8 : 0);
      },
      draw: (page, topY, scale) => {
        const size = baseSize * Math.max(0.88, scale);
        const lines = wrapText(title, boldFont, size, contentWidth);
        let y = topY;
        for (const line of lines) {
          page.drawText(line, { x: marginX, y, size, font: boldFont, color: navy });
          y -= size * 1.25;
        }
        if (opts?.underline) {
          page.drawLine({
            start: { x: marginX, y: y + size * 0.45 },
            end: { x: marginX + contentWidth, y: y + size * 0.45 },
            thickness: 1.5,
            color: accentBlue,
          });
        }
      },
      baseGap,
      gapWeight,
      minGap: 8,
    };
  };

  const makeHeadingBlock = (
    title: string,
    opts?: { size?: number; underline?: boolean; baseGap?: number; gapWeight?: number }
  ): AdaptiveBlock => {
    const baseSize = opts?.size ?? 16.5;
    const baseGap = opts?.baseGap ?? 12;
    const gapWeight = opts?.gapWeight ?? 0.9;
    return {
      measure: (scale) => {
        const size = baseSize * Math.max(0.88, scale);
        return size * 1.25 + (opts?.underline ? 6 : 0);
      },
      draw: (page, topY, scale) => {
        const size = baseSize * Math.max(0.88, scale);
        page.drawText(title, { x: marginX, y: topY, size, font: boldFont, color: navy });
        if (opts?.underline) {
          page.drawLine({
            start: { x: marginX, y: topY - 6 },
            end: { x: marginX + contentWidth, y: topY - 6 },
            thickness: 1.2,
            color: accentBlue,
          });
        }
      },
      baseGap,
      gapWeight,
      minGap: 6,
    };
  };

  const makeParagraphBlock = (
    text: string,
    opts?: {
      size?: number;
      bold?: boolean;
      italic?: boolean;
      color?: ReturnType<typeof rgb>;
      lineFactor?: number;
      baseGap?: number;
      gapWeight?: number;
      indent?: number;
    }
  ): AdaptiveBlock => {
    const baseSize = opts?.size ?? 13.2;
    const f = opts?.bold ? boldFont : opts?.italic ? italicFont : font;
    const color = opts?.color ?? textDark;
    const lineFactor = opts?.lineFactor ?? 1.52;
    const indent = opts?.indent ?? 0;
    const baseGap = opts?.baseGap ?? 14;
    const gapWeight = opts?.gapWeight ?? 1.0;
    return {
      measure: (scale) => {
        const size = baseSize * Math.max(0.78, scale);
        const lh = size * lineFactor * Math.max(0.82, scale);
        const lines = wrapText(text, f, size, contentWidth - indent);
        return lines.length * lh;
      },
      draw: (page, topY, scale) => {
        const size = baseSize * Math.max(0.78, scale);
        const lh = size * lineFactor * Math.max(0.82, scale);
        const lines = wrapText(text, f, size, contentWidth - indent);
        let y = topY;
        for (const line of lines) {
          if (line) {
            page.drawText(line, { x: marginX + indent, y, size, font: f, color });
          }
          y -= lh;
        }
      },
      baseGap,
      gapWeight,
      minGap: 4,
    };
  };

  const makeBulletsBlock = (
    items: string[],
    opts?: {
      size?: number;
      lineFactor?: number;
      itemGap?: number;
      baseGap?: number;
      gapWeight?: number;
    }
  ): AdaptiveBlock => {
    const baseSize = opts?.size ?? 13;
    const lineFactor = opts?.lineFactor ?? 1.5;
    const baseItemGap = opts?.itemGap ?? 5;
    const baseGap = opts?.baseGap ?? 14;
    const gapWeight = opts?.gapWeight ?? 1.1;
    return {
      measure: (scale) => {
        const size = baseSize * Math.max(0.88, scale);
        const lh = size * lineFactor * Math.max(0.9, scale);
        const itemGap = baseItemGap * scale;
        let h = 0;
        items.forEach((item, idx) => {
          const lines = wrapText(item, font, size, contentWidth - 20);
          h += lines.length * lh;
          if (idx < items.length - 1) h += itemGap;
        });
        return h;
      },
      draw: (page, topY, scale) => {
        const size = baseSize * Math.max(0.88, scale);
        const lh = size * lineFactor * Math.max(0.9, scale);
        const itemGap = baseItemGap * scale;
        let y = topY;
        items.forEach((item, idx) => {
          const lines = wrapText(item, font, size, contentWidth - 20);
          lines.forEach((line, lIdx) => {
            if (lIdx === 0) {
              page.drawText('•', {
                x: marginX + 4,
                y,
                size: size + 1.5,
                font: boldFont,
                color: accentBlue,
              });
            }
            page.drawText(line, { x: marginX + 20, y, size, font, color: textDark });
            y -= lh;
          });
          if (idx < items.length - 1) y -= itemGap;
        });
      },
      baseGap,
      gapWeight,
      minGap: 6,
    };
  };

  // ============================================================================
  // PAGE 1: OFFICIAL OFFER LETTER, CANDIDATE BLOCK & STRUCTURED DETAILS CARD
  // Preserve top HBS wave/logo banner (y >= 720) & bottom gradient bar (y <= 24)
  // ============================================================================
  page1.drawRectangle({ x: 0, y: 24, width: 595.5, height: 696, color: white });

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

  const metaCardBlock: AdaptiveBlock = {
    measure: (scale) => 62 * Math.max(0.9, scale),
    draw: (page, topY, scale) => {
      const h = 62 * Math.max(0.9, scale);
      const rectTop = topY + 10;
      page.drawRectangle({
        x: marginX,
        y: rectTop - h,
        width: contentWidth,
        height: h,
        color: cardBg,
        borderColor: cardBorder,
        borderWidth: 0.9,
      });
      page.drawText(`Issue Date: ${formatOfferDisplayDate(offer.issueDate)}`, {
        x: marginX + 14,
        y: rectTop - h * 0.37,
        size: 12.5,
        font: boldFont,
        color: textDark,
      });
      page.drawText(`Candidate ID: ${offer.candidateId}`, {
        x: marginX + 14,
        y: rectTop - h * 0.76,
        size: 12.5,
        font: boldFont,
        color: textDark,
      });

      const refText = `Offer Ref: ${offer.offerReferenceNumber} (v${offer.currentVersion})`;
      const validText = `Offer Valid Until: ${formatOfferDisplayDate(offer.expiryDate)}`;
      page.drawText(refText, {
        x: marginX + contentWidth - 14 - font.widthOfTextAtSize(refText, 12),
        y: rectTop - h * 0.37,
        size: 12,
        font,
        color: textMuted,
      });
      page.drawText(validText, {
        x: marginX + contentWidth - 14 - boldFont.widthOfTextAtSize(validText, 12),
        y: rectTop - h * 0.76,
        size: 12,
        font: boldFont,
        color: accentBlue,
      });
    },
    baseGap: 18,
    gapWeight: 1.1,
    minGap: 10,
  };

  const roleBannerBlock: AdaptiveBlock = {
    measure: (scale) => {
      const size = 16.5 * Math.max(0.85, scale);
      const lineH = size * 1.28;
      const lines = wrapText(offer.designation, boldFont, size, contentWidth - 32);
      return 32 + lines.length * lineH;
    },
    draw: (page, topY, scale) => {
      const size = 16.5 * Math.max(0.85, scale);
      const lineH = size * 1.28;
      const lines = wrapText(offer.designation, boldFont, size, contentWidth - 32);
      const h = 32 + lines.length * lineH;
      const rectTop = topY + 10;
      page.drawRectangle({
        x: marginX,
        y: rectTop - h,
        width: contentWidth,
        height: h,
        color: rowAlt,
        borderColor: accentBlue,
        borderWidth: 1,
      });
      page.drawRectangle({
        x: marginX,
        y: rectTop - h,
        width: 4.5,
        height: h,
        color: accentBlue,
      });
      let textY = rectTop - 21;
      for (const line of lines) {
        page.drawText(line, {
          x: marginX + 16,
          y: textY,
          size,
          font: boldFont,
          color: navy,
        });
        textY -= lineH;
      }
      page.drawText(`at ${offer.companyLegalName || 'Heal Bharat Services LLP'}`, {
        x: marginX + 16,
        y: rectTop - h + 10,
        size: 12,
        font,
        color: textMuted,
      });
    },
    baseGap: 16,
    gapWeight: 1.1,
    minGap: 6,
  };

  const detailsTableBlock: AdaptiveBlock = {
    measure: (scale) => {
      const baseRowH = 31 * Math.max(0.76, scale);
      let total = 0;
      for (const [, value] of detailRows) {
        const valLines = wrapText(value, boldFont, 12.2, contentWidth - 190);
        total += Math.max(baseRowH, 14 + valLines.length * 15);
      }
      return total;
    },
    draw: (page, topY, scale) => {
      const baseRowH = 31 * Math.max(0.76, scale);
      const rowHeights = detailRows.map(([, value]) => {
        const valLines = wrapText(value, boldFont, 12.2, contentWidth - 190);
        return Math.max(baseRowH, 14 + valLines.length * 15);
      });
      const tableHeight = rowHeights.reduce((a, b) => a + b, 0);
      const tableTop = topY + 10;

      page.drawRectangle({
        x: marginX,
        y: tableTop - tableHeight,
        width: contentWidth,
        height: tableHeight,
        color: white,
        borderColor: cardBorder,
        borderWidth: 0.9,
      });

      let rowY = tableTop;
      detailRows.forEach(([label, value], idx) => {
        const rH = rowHeights[idx]!;
        if (idx % 2 === 0) {
          page.drawRectangle({
            x: marginX + 0.5,
            y: rowY - rH + 0.5,
            width: contentWidth - 1,
            height: rH - 1,
            color: cardBg,
          });
        }
        if (idx > 0) {
          page.drawLine({
            start: { x: marginX, y: rowY },
            end: { x: marginX + contentWidth, y: rowY },
            thickness: 0.5,
            color: cardBorder,
          });
        }
        page.drawText(label, {
          x: marginX + 14,
          y: rowY - 20,
          size: 12.5,
          font: boldFont,
          color: textMuted,
        });
        const valLines = wrapText(value, boldFont, 12.5, contentWidth - 190);
        valLines.forEach((vLine, vIdx) => {
          page.drawText(vLine, {
            x: marginX + 178,
            y: rowY - 20 - vIdx * 16,
            size: 12.5,
            font: boldFont,
            color: textDark,
          });
        });
        rowY -= rH;
      });
    },
    baseGap: 16,
    gapWeight: 1.2,
    minGap: 8,
  };

  const p1Blocks: AdaptiveBlock[] = [
    makeTitleBlock('OFFICIAL INTERNSHIP / TRAINING OFFER LETTER', {
      size: 20,
      underline: true,
      baseGap: 18,
      gapWeight: 1.0,
    }),
    metaCardBlock,
    makeParagraphBlock(`Dear ${offer.candidateFullName},`, {
      size: 14.5,
      bold: true,
      color: navy,
      baseGap: 6,
      gapWeight: 0.5,
    }),
    makeParagraphBlock('Congratulations!', {
      size: 14,
      bold: true,
      color: accentBlue,
      baseGap: 6,
      gapWeight: 0.5,
    }),
    makeParagraphBlock('We are delighted to inform you that you have been selected for the position of:', {
      size: 13.2,
      lineFactor: 1.5,
      baseGap: 10,
      gapWeight: 0.7,
    }),
    roleBannerBlock,
    makeParagraphBlock(
      'Your profile, technical capabilities, communication skills, and overall performance during the interview process demonstrated strong potential and enthusiasm. We are excited to welcome you to our growing professional ecosystem.',
      { size: 13.2, lineFactor: 1.55, baseGap: 16, gapWeight: 1.2 }
    ),
    makeHeadingBlock('INTERNSHIP DETAILS', {
      size: 16,
      underline: true,
      baseGap: 12,
      gapWeight: 0.8,
    }),
    detailsTableBlock,
  ];

  if (offer.specialConditions?.trim()) {
    p1Blocks.push(
      makeParagraphBlock(`Additional Terms: ${offer.specialConditions.trim()}`, {
        size: 12.2,
        color: textMuted,
        lineFactor: 1.5,
        baseGap: 12,
        gapWeight: 0.8,
      })
    );
  }

  p1Blocks.push(
    makeParagraphBlock(
      'At Heal Bharat Services, we believe in innovation, discipline, learning, and performance-driven growth. During your internship/training journey, you will have the opportunity to work on real-world projects, collaborate with teams, and gain valuable industry exposure.',
      { size: 13.2, lineFactor: 1.55, baseGap: 0, gapWeight: 0 }
    )
  );

  renderAdaptivePage(page1, 692, 46, p1Blocks, 0.89);

  // ============================================================================
  // PAGE 2: IMPORTANT PROFESSIONAL NOTICE (Preserving Director Signature & ACR-1569 Stamp)
  // ============================================================================
  const page2 = pages[1];
  if (page2) {
    page2.drawRectangle({ x: 14, y: 435, width: 568, height: 370, color: white });
    const p2Blocks: AdaptiveBlock[] = [
      makeTitleBlock('IMPORTANT PROFESSIONAL NOTICE', {
        size: 19,
        underline: true,
        baseGap: 18,
        gapWeight: 1.0,
      }),
      makeParagraphBlock(
        'This opportunity is provided under a performance-based evaluation model. Selection into the program does not guarantee fixed stipend, incentives, PPO, employment conversion, or additional company benefits.',
        { size: 13.5, lineFactor: 1.55, baseGap: 16, gapWeight: 1.2 }
      ),
      makeParagraphBlock('All rewards, recognitions, and future opportunities are solely dependent upon:', {
        size: 13.5,
        bold: true,
        lineFactor: 1.5,
        baseGap: 12,
        gapWeight: 0.9,
      }),
      makeBulletsBlock(
        [
          'Performance & Productivity',
          'Learning Ability',
          'Task Completion Quality',
          'Discipline & Professional Conduct',
          'Team Collaboration',
          'Organizational Requirements',
        ],
        { size: 13.2, lineFactor: 1.52, itemGap: 6, baseGap: 16, gapWeight: 1.2 }
      ),
      makeParagraphBlock(
        'We look forward to having you onboard and wish you success in your professional journey with Heal Bharat Services.',
        { size: 13.5, lineFactor: 1.55, baseGap: 0, gapWeight: 0 }
      ),
    ];
    renderAdaptivePage(page2, 774, 448, p2Blocks, 0.88);
  }

  // ============================================================================
  // PAGE 3: ROLES, RESPONSIBILITIES & CORPORATE EXPECTATIONS
  // ============================================================================
  const page3 = pages[2];
  if (page3) {
    page3.drawRectangle({ x: 14, y: 72, width: 568, height: 734, color: white });
    const p3Blocks: AdaptiveBlock[] = [
      makeParagraphBlock('HEAL BHARAT SERVICES', {
        size: 12,
        bold: true,
        color: accentBlue,
        baseGap: 4,
        gapWeight: 0.3,
      }),
      makeTitleBlock('Roles, Responsibilities & Corporate Expectations', {
        size: 20,
        underline: true,
        baseGap: 16,
        gapWeight: 1.0,
      }),
      makeParagraphBlock(
        'As a selected Intern/Trainee, you are expected to maintain high professional standards throughout the internship/training period.',
        { size: 13, lineFactor: 1.5, baseGap: 14, gapWeight: 1.0 }
      ),
      makeHeadingBlock('PRIMARY RESPONSIBILITIES', {
        size: 16,
        baseGap: 10,
        gapWeight: 0.8,
      }),
      makeBulletsBlock(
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
        { size: 12.6, lineFactor: 1.48, itemGap: 4, baseGap: 14, gapWeight: 1.1 }
      ),
      makeHeadingBlock('PERFORMANCE EVALUATION PARAMETERS', {
        size: 16,
        baseGap: 8,
        gapWeight: 0.7,
      }),
      makeParagraphBlock('Your progress and eligibility for future opportunities will be assessed based on:', {
        size: 12.8,
        italic: true,
        color: textMuted,
        lineFactor: 1.48,
        baseGap: 10,
        gapWeight: 0.7,
      }),
      makeBulletsBlock(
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
        { size: 12.6, lineFactor: 1.48, itemGap: 4, baseGap: 14, gapWeight: 1.1 }
      ),
      makeHeadingBlock('CORPORATE COMMUNICATION', {
        size: 16,
        baseGap: 8,
        gapWeight: 0.7,
      }),
      makeParagraphBlock('Candidates are required to stay active on official communication platforms including:', {
        size: 12.8,
        lineFactor: 1.48,
        baseGap: 6,
        gapWeight: 0.5,
      }),
      makeParagraphBlock(
        'Email  •  WhatsApp  •  Discord  •  Company Portal  •  Internal Communication Channels',
        { size: 12.8, bold: true, color: navy, lineFactor: 1.48, baseGap: 10, gapWeight: 0.8 }
      ),
      makeParagraphBlock(
        'Failure to respond to official communication, complete assigned work, or maintain professional standards may impact onboarding continuation and future opportunities.',
        { size: 12.8, lineFactor: 1.5, baseGap: 0, gapWeight: 0 }
      ),
    ];
    renderAdaptivePage(page3, 774, 88, p3Blocks, 0.9);
  }

  // ============================================================================
  // PAGE 4: PERFORMANCE-BASED STIPEND & POLICY FRAMEWORK
  // ============================================================================
  const page4 = pages[3];
  if (page4) {
    page4.drawRectangle({ x: 14, y: 72, width: 568, height: 734, color: white });
    const p4Blocks: AdaptiveBlock[] = [
      makeParagraphBlock('HEAL BHARAT SERVICES', {
        size: 12,
        bold: true,
        color: accentBlue,
        baseGap: 4,
        gapWeight: 0.3,
      }),
      makeTitleBlock('Performance-Based Stipend & Policy Framework', {
        size: 20,
        underline: true,
        baseGap: 18,
        gapWeight: 1.0,
      }),
      makeHeadingBlock('PERFORMANCE-BASED STIPEND POLICY', {
        size: 16,
        baseGap: 10,
        gapWeight: 0.8,
      }),
      makeParagraphBlock('Heal Bharat Services follows a structured performance-based evaluation system.', {
        size: 13.2,
        italic: true,
        color: textMuted,
        lineFactor: 1.52,
        baseGap: 8,
        gapWeight: 0.6,
      }),
      makeParagraphBlock(
        'The organization does not guarantee fixed stipends or financial compensation to all candidates. Stipend eligibility depends entirely upon:',
        { size: 13.2, lineFactor: 1.52, baseGap: 12, gapWeight: 0.9 }
      ),
      makeBulletsBlock(
        [
          'Performance Evaluation',
          'Attendance & Participation',
          'Project Contributions',
          'Task Completion & Quality',
          'Communication & Professionalism',
          'Team Lead / Mentor Assessment',
          'Organizational Requirements',
        ],
        { size: 13, lineFactor: 1.5, itemGap: 5, baseGap: 16, gapWeight: 1.2 }
      ),
      makeParagraphBlock(
        'Candidates who fail to meet company expectations, deadlines, guidelines, or quality standards may not be eligible for:',
        { size: 13.2, lineFactor: 1.52, baseGap: 12, gapWeight: 0.9 }
      ),
      makeBulletsBlock(
        [
          'Stipend',
          'Incentives',
          'Certificates',
          'Recommendations',
          'PPO Opportunities',
          'Future Project Allocations',
        ],
        { size: 13, lineFactor: 1.5, itemGap: 5, baseGap: 18, gapWeight: 1.2 }
      ),
      makeHeadingBlock('DOCUMENT VERIFICATION REQUIREMENTS', {
        size: 16,
        baseGap: 10,
        gapWeight: 0.8,
      }),
      makeParagraphBlock('Selected candidates must submit valid documents including:', {
        size: 13,
        italic: true,
        color: textMuted,
        lineFactor: 1.5,
        baseGap: 10,
        gapWeight: 0.7,
      }),
      makeBulletsBlock(
        [
          'Aadhaar Card',
          'Academic Marksheet',
          'Passport Size Photograph',
          'Additional documents if requested',
        ],
        { size: 13, lineFactor: 1.5, itemGap: 5, baseGap: 14, gapWeight: 1.0 }
      ),
      makeParagraphBlock(
        'Submission of fake or misleading information may result in immediate cancellation of onboarding.',
        { size: 13, bold: true, color: navy, lineFactor: 1.52, baseGap: 0, gapWeight: 0 }
      ),
    ];
    renderAdaptivePage(page4, 774, 88, p4Blocks, 0.9);
  }

  // ============================================================================
  // PAGE 5: ACADEMIC & LEGAL NOTICES (Preserving Partner & Registration Logos)
  // ============================================================================
  const page5 = pages[4];
  if (page5) {
    page5.drawRectangle({ x: 14, y: 308, width: 568, height: 498, color: white });
    const dividerBlock: AdaptiveBlock = {
      measure: () => 2,
      draw: (page, topY) => {
        page.drawLine({
          start: { x: marginX, y: topY },
          end: { x: marginX + contentWidth, y: topY },
          thickness: 0.9,
          color: cardBorder,
        });
      },
      baseGap: 14,
      gapWeight: 0.8,
      minGap: 8,
    };

    const p5Blocks: AdaptiveBlock[] = [
      makeHeadingBlock('ACADEMIC FLEXIBILITY NOTICE', {
        size: 17,
        underline: true,
        baseGap: 14,
        gapWeight: 0.9,
      }),
      makeParagraphBlock(
        'Candidates appearing for college examinations, university activities, or academic commitments may request onboarding flexibility or delayed task allocation after discussion with the HR Department.',
        { size: 13.4, lineFactor: 1.55, baseGap: 18, gapWeight: 1.2 }
      ),
      makeHeadingBlock('LEGAL & ORGANIZATIONAL NOTICE', {
        size: 17,
        underline: true,
        baseGap: 14,
        gapWeight: 0.9,
      }),
      makeParagraphBlock('Heal Bharat Services reserves the right to:', {
        size: 13.4,
        bold: true,
        lineFactor: 1.5,
        baseGap: 10,
        gapWeight: 0.8,
      }),
      makeBulletsBlock(
        [
          'Modify onboarding timelines',
          'Delay project allocation',
          'Withdraw onboarding',
          'Reassign teams/projects',
          'Revoke benefits or certifications',
          'Update organizational policies',
        ],
        { size: 13.2, lineFactor: 1.52, itemGap: 5, baseGap: 12, gapWeight: 1.1 }
      ),
      makeParagraphBlock(
        'based on company requirements, verification status, performance evaluation, operational needs, or policy compliance.',
        { size: 13.2, lineFactor: 1.52, baseGap: 14, gapWeight: 1.0 }
      ),
      dividerBlock,
      makeParagraphBlock('Official Policies & Guidelines:', {
        size: 13,
        bold: true,
        color: navy,
        baseGap: 4,
        gapWeight: 0.3,
      }),
      makeParagraphBlock('https://www.healbharatservices.com/#/policies-guidelines', {
        size: 12.8,
        bold: true,
        color: accentBlue,
        baseGap: 0,
        gapWeight: 0,
      }),
    ];
    renderAdaptivePage(page5, 774, 326, p5Blocks, 0.9);
  }

  // ============================================================================
  // PAGE 6: CANDIDATE DECLARATION & ACCEPTANCE
  // ============================================================================
  const page6 = pages[5];
  if (page6) {
    page6.drawRectangle({ x: 14, y: 72, width: 568, height: 734, color: white });

    const signBoxBlock: AdaptiveBlock = {
      measure: () => 116,
      draw: (page, topY) => {
        const signBoxH = 116;
        const boxTop = topY + 10;
        page.drawRectangle({
          x: marginX,
          y: boxTop - signBoxH,
          width: contentWidth,
          height: signBoxH,
          color: cardBg,
          borderColor: cardBorder,
          borderWidth: 0.9,
        });

        page.drawText('Candidate Name:', {
          x: marginX + 16,
          y: boxTop - 28,
          size: 12.8,
          font: boldFont,
          color: textMuted,
        });
        const nameSize =
          boldFont.widthOfTextAtSize(offer.candidateFullName, 12.8) > contentWidth - 190
            ? 10.8
            : 12.8;
        const nameLines = wrapText(offer.candidateFullName, boldFont, nameSize, contentWidth - 190);
        nameLines.slice(0, 2).forEach((nLine, nIdx) => {
          page.drawText(nLine, {
            x: marginX + 175,
            y: boxTop - (nameLines.length > 1 ? 22 + nIdx * 13 : 28),
            size: nameSize,
            font: boldFont,
            color: textDark,
          });
        });

        page.drawText('Candidate Signature:', {
          x: marginX + 16,
          y: boxTop - 62,
          size: 12.8,
          font: boldFont,
          color: textMuted,
        });
        page.drawText(
          offer.status === 'ACCEPTED' && offer.respondedAt
            ? `Digitally Accepted (${offer.candidateId})`
            : '________________________________________',
          {
            x: marginX + 175,
            y: boxTop - 62,
            size: 12.8,
            font: offer.status === 'ACCEPTED' ? boldFont : font,
            color: textDark,
          }
        );

        page.drawText('Acceptance Date:', {
          x: marginX + 16,
          y: boxTop - 96,
          size: 12.8,
          font: boldFont,
          color: textMuted,
        });
        page.drawText(
          offer.status === 'ACCEPTED' && offer.respondedAt
            ? formatOfferDisplayDate(offer.respondedAt)
            : '________________________________________',
          {
            x: marginX + 175,
            y: boxTop - 96,
            size: 12.8,
            font,
            color: textDark,
          }
        );
      },
      baseGap: 18,
      gapWeight: 1.2,
      minGap: 10,
    };

    const p6Blocks: AdaptiveBlock[] = [
      makeParagraphBlock('HEAL BHARAT SERVICES', {
        size: 12,
        bold: true,
        color: accentBlue,
        baseGap: 4,
        gapWeight: 0.3,
      }),
      makeTitleBlock('Candidate Declaration & Acceptance', {
        size: 20.5,
        underline: true,
        baseGap: 18,
        gapWeight: 1.0,
      }),
      makeParagraphBlock(`I, ${offer.candidateFullName}, hereby confirm that:`, {
        size: 13.5,
        bold: true,
        color: navy,
        lineFactor: 1.52,
        baseGap: 14,
        gapWeight: 1.0,
      }),
      makeBulletsBlock(
        [
          'I have carefully read and understood all company policies, guidelines, and internship terms.',
          'I agree to maintain professionalism, confidentiality, discipline, and ethical conduct throughout the internship/training period.',
          'I understand that this opportunity follows a performance-based model and does not guarantee stipend, employment, incentives, or PPO.',
          'I understand that onboarding, certifications, project allocations, and organizational benefits are subject to performance evaluation and company policies.',
          'I confirm that all documents and information submitted by me are genuine and valid.',
          'I agree to comply with all official instructions and communication shared by Heal Bharat Services.',
        ],
        { size: 13.2, lineFactor: 1.52, itemGap: 8, baseGap: 18, gapWeight: 1.3 }
      ),
      signBoxBlock,
      makeParagraphBlock('Authorized By: HR Department, Heal Bharat Services', {
        size: 13,
        bold: true,
        color: navy,
        baseGap: 8,
        gapWeight: 0.6,
      }),
      makeParagraphBlock(
        'Official Website: https://www.healbharatservices.com  |  Policies & Guidelines: https://www.healbharatservices.com/#/policies-guidelines',
        { size: 11.8, color: textMuted, lineFactor: 1.5, baseGap: 12, gapWeight: 0.8 }
      ),
      makeParagraphBlock(
        '“Building Future Professionals Through Innovation, Learning & Performance.”',
        { size: 12.5, italic: true, color: accentBlue, baseGap: 0, gapWeight: 0 }
      ),
    ];

    renderAdaptivePage(page6, 774, 88, p6Blocks, 0.89);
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
