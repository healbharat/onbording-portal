import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info' | 'navy';
}

export function Badge({ className, variant = 'default', children, ...props }: BadgeProps) {
  const variants: Record<NonNullable<BadgeProps['variant']>, string> = {
    default: 'bg-slate-100 text-slate-700 border-slate-200',
    success: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
    warning: 'bg-amber-50 text-[#D97706] border-amber-200',
    error: 'bg-red-50 text-[#DC2626] border-red-200',
    info: 'bg-blue-50 text-[#2563EB] border-blue-200',
    navy: 'bg-[#10243B] text-white border-[#10243B]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium leading-4',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
