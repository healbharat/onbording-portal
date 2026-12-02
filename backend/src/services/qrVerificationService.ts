import crypto from 'node:crypto';
import type { DocumentVerificationTokenRecord } from '@workdesk/shared';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { adminDb } from '../config/firebase.js';

export async function issueDocumentVerificationToken(params: {
  documentReference: string;
  documentType: string;
  documentTitle: string;
  issuingOrganization: string;
  candidateUid: string;
  version: number;
  sha256: string;
}): Promise<{ token: string; verifyUrl: string; qrPngBuffer: Buffer }> {
  const token = crypto.randomBytes(24).toString('base64url');
  const now = new Date().toISOString();

  const record: DocumentVerificationTokenRecord = {
    token,
    documentReference: params.documentReference,
    documentType: params.documentType,
    documentTitle: params.documentTitle,
    issuingOrganization: params.issuingOrganization,
    candidateUid: params.candidateUid,
    version: params.version,
    sha256: params.sha256,
    status: 'VALID',
    issuedAt: now,
    revokedAt: null,
    revokedBy: null,
  };

  await adminDb.collection('documentVerificationTokens').doc(token).set(record);

  const verifyUrl = `${env.appBaseUrl}/verify/document/${token}`;
  const qrPngBuffer = await QRCode.toBuffer(verifyUrl, {
    type: 'png',
    width: 120,
    margin: 1,
  });

  return { token, verifyUrl, qrPngBuffer };
}

export async function revokeDocumentVerificationToken(
  token: string,
  revokedByUid: string,
  reason: string
): Promise<void> {
  const ref = adminDb.collection('documentVerificationTokens').doc(token);
  const snap = await ref.get();
  if (!snap.exists) return;

  await ref.update({
    status: 'REVOKED',
    revokedAt: new Date().toISOString(),
    revokedBy: revokedByUid,
    revokeReason: reason,
  });
}
