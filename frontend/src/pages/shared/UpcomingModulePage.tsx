import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';

interface UpcomingModulePageProps {
  title: string;
  phase: 'Phase 2' | 'Phase 3';
  description: string;
  plannedCapabilities: string[];
}

export function UpcomingModulePage({
  title,
  phase,
  description,
  plannedCapabilities,
}: UpcomingModulePageProps) {
  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={<Badge variant="info">Scheduled for {phase}</Badge>}
      />

      <Card>
        <CardContent className="flex flex-col items-start gap-4 py-8 sm:flex-row sm:items-center">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-blue-50 text-[#2563EB]">
            <Clock className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {title} is scheduled for {phase}
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-[#64748B]">
              Phase 1 establishes the core authentication, candidate account provisioning, profile
              management, department/batch structure, and audit trail. The following capabilities will
              be enabled in {phase}:
            </p>
            <ul className="list-inside list-disc space-y-1 text-xs text-[#0F172A]">
              {plannedCapabilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
