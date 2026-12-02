import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, error, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          'flex h-9 w-full rounded-md border bg-white px-3 py-1.5 text-sm text-[#0F172A] placeholder:text-[#64748B] transition-colors disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500',
          error ? 'border-[#DC2626] focus-visible:outline-[#DC2626]' : 'border-[#E2E8F0]',
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';
