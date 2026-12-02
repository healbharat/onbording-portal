import { Badge } from './Badge';

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();

  if (
    ['ACTIVE', 'COMPLETED', 'VERIFIED', 'SUCCESS', 'PROFILE_COMPLETED'].includes(normalized)
  ) {
    return <Badge variant="success">{normalized.replace(/_/g, ' ')}</Badge>;
  }

  if (
    [
      'PENDING',
      'DRAFT',
      'IN_PROGRESS',
      'AWAITING_ASSIGNMENT',
      'EMAIL_VERIFICATION_PENDING',
      'PASSWORD_CHANGE_PENDING',
      'PROFILE_INCOMPLETE',
      'UPCOMING',
      'UNDER_REVIEW',
    ].includes(normalized)
  ) {
    return <Badge variant="warning">{normalized.replace(/_/g, ' ')}</Badge>;
  }

  if (['DISABLED', 'REJECTED', 'DECLINED', 'WITHDRAWN', 'FAILURE', 'LOCKED'].includes(normalized)) {
    return <Badge variant="error">{normalized.replace(/_/g, ' ')}</Badge>;
  }

  return <Badge variant="default">{normalized.replace(/_/g, ' ')}</Badge>;
}
