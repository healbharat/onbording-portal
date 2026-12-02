import { Building2, Check, LogOut } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { CompanyFooter } from '@/components/ui/CompanyFooter';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

const STEPS = [
  { key: 'VERIFY_EMAIL', num: '01', label: 'Email Verification' },
  { key: 'CHANGE_PASSWORD', num: '02', label: 'Change Password' },
  { key: 'CREATE_PROFILE', num: '03', label: 'Create Profile' },
  { key: 'REVIEW_SUBMIT', num: '04', label: 'Review & Submit' },
] as const;

export function StudentSetupLayout() {
  const { user, candidate, setupStep, logout } = useAuth();

  const activeIdx =
    setupStep === 'VERIFY_EMAIL'
      ? 0
      : setupStep === 'CHANGE_PASSWORD'
      ? 1
      : setupStep === 'CREATE_PROFILE'
      ? 2
      : 3;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <header className="border-b border-[#E2E8F0] bg-white px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-[#10243B] text-white">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#0F172A]">Heal Bharat WorkDesk</p>
              <p className="text-[11px] text-[#64748B]">
                Account Setup · {candidate?.candidateId || user?.email}
              </p>
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={() => void logout()}>
            <LogOut className="h-3.5 w-3.5" />
            Save &amp; Sign Out
          </Button>
        </div>

        {/* Stepper */}
        <div className="mx-auto mt-4 grid max-w-5xl grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((s, idx) => {
            const done = idx < activeIdx;
            const current = idx === activeIdx;
            return (
              <div
                key={s.key}
                className={cn(
                  'flex items-center gap-2 rounded border px-3 py-2 text-xs',
                  done
                    ? 'border-emerald-200 bg-emerald-50 text-[#16A34A]'
                    : current
                    ? 'border-[#2563EB] bg-blue-50/50 font-semibold text-[#2563EB]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                    done
                      ? 'bg-[#16A34A] text-white'
                      : current
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-slate-200 text-slate-600'
                  )}
                >
                  {done ? <Check className="h-3 w-3" /> : s.num}
                </span>
                <span className="truncate">{s.label}</span>
              </div>
            );
          })}
        </div>
      </header>

      <main className="flex-1 px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-4xl">
          <Outlet />
        </div>
      </main>

      <CompanyFooter />
    </div>
  );
}
