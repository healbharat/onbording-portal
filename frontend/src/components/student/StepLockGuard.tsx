import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiClientError, apiRequest } from '@/lib/api';

interface AccessResponse {
  allowed: boolean;
  waitingForAdmin?: boolean;
  currentStep?: string;
  currentStepTitle?: string;
  redirectRoute?: string;
  message?: string;
}

interface StepLockedDetails {
  requestedStep?: string;
  requiredStep?: string;
  requiredStepTitle?: string;
  currentStep?: string;
  currentStepTitle?: string;
  redirectRoute?: string;
}

export function StepLockGuard({
  step,
  children,
}: {
  step: string;
  children: React.ReactNode;
}) {
  const { data, error, isLoading } = useQuery({
    queryKey: ['student-step-access', step],
    queryFn: async () =>
      (await apiRequest<AccessResponse>(`/student/onboarding/access?step=${encodeURIComponent(step)}`))
        .data,
    retry: false,
  });

  if (isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (error instanceof ApiClientError && error.code === 'STEP_LOCKED') {
    const details = (error.details || {}) as StepLockedDetails;
    const redirectRoute = details.redirectRoute || '/student/onboarding';
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Step Locked ({details.requestedStep || step})
              </h2>
              <p className="mt-1 text-xs text-[#475569]">{error.message}</p>
              {details.currentStep && (
                <p className="mt-1 text-[11px] text-[#64748B]">
                  Current available step: <strong>{details.currentStep}</strong>
                  {details.currentStepTitle ? ` — ${details.currentStepTitle}` : ''}
                </p>
              )}
            </div>
          </div>
          <Link to={redirectRoute}>
            <Button size="sm" variant="primary">
              Open Current Step
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (data && !data.allowed && data.waitingForAdmin) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {data.currentStep ? `${data.currentStep}: ` : ''}Waiting for HR verification/approval.
              </h2>
              <p className="mt-1 text-xs text-[#475569]">
                {data.message || 'This stage is currently owned by HR. You will be notified once complete.'}
              </p>
            </div>
          </div>
          <Link to={data.redirectRoute || '/student/onboarding'}>
            <Button size="sm" variant="outline">
              Open Current Step
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
