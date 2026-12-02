import { adminDb } from '../config/firebase.js';

/**
 * Generates a concurrency-safe unique Candidate ID in the format:
 * HB-CAN-YYYY-000001
 */
export async function generateCandidateId(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const counterRef = adminDb.collection('candidateCounters').doc(String(year));

  const nextSeq = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? Number(snap.data()?.lastSequence ?? 0) : 0;
    const next = current + 1;
    tx.set(
      counterRef,
      {
        year,
        lastSequence: next,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return next;
  });

  const padded = String(nextSeq).padStart(6, '0');
  return `HB-CAN-${year}-${padded}`;
}
