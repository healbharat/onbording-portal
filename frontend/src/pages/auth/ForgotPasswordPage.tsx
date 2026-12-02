import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { sendPasswordResetEmail } from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { CompanyFooter } from '@/components/ui/CompanyFooter';
import { Input } from '@/components/ui/Input';
import { auth } from '@/lib/firebase';

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

export function ForgotPasswordPage() {
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async ({ email }: z.infer<typeof schema>) => {
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setSubmitted(true);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // Do not reveal whether an email exists to prevent account enumeration
      if (code === 'auth/user-not-found') {
        setSubmitted(true);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to process password reset request.');
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-7 shadow-sm">
          <Link
            to="/student/login"
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Link>

          <h1 className="text-xl font-semibold text-[#0F172A]">Reset your password</h1>
          <p className="mt-1 text-xs text-[#64748B]">
            Enter your registered email address and we will send password reset instructions if an account exists.
          </p>

          {submitted ? (
            <div className="mt-6 rounded border border-emerald-200 bg-emerald-50 p-4 text-xs text-[#16A34A]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Reset instructions dispatched</p>
                  <p className="mt-1 text-emerald-800">
                    If an account is associated with that email address, you will receive a password reset link shortly.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
              {error && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                  {error}
                </div>
              )}
              <div>
                <label htmlFor="reset-email" className="mb-1.5 block text-xs font-medium text-[#0F172A]">
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                  <Input
                    id="reset-email"
                    type="email"
                    className="pl-9"
                    placeholder="name@example.com"
                    error={errors.email?.message}
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
                )}
              </div>
              <Button type="submit" variant="secondary" className="w-full" loading={isSubmitting}>
                Send Reset Link
              </Button>
            </form>
          )}
        </div>
      </main>
      <CompanyFooter />
    </div>
  );
}
