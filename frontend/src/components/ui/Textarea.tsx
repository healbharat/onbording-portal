import * as React from 'react';
import { cn } from '@/lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          'flex min-h-[84px] w-full rounded-md border bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] transition-colors disabled:cursor-not-allowed disabled:bg-slate-50',
          error ? 'border-[#DC2626]' : 'border-[#E2E8F0]',
          className
        )}
        {...props}
      />
    );
  }
);
Textarea.displayName = 'Textarea';
