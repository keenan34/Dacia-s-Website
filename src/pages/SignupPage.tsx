import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router";
import { BoxLogo } from "@/components/BrandMark";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { LiveClock } from "@/components/LiveClock";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import { signupSchema, type SignupValues } from "@/features/auth/schemas";

export function SignupPage() {
  const { user, isConfigured, signUp } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
  });

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(values: SignupValues) {
    setServerError(null);
    const result = await signUp({
      email: values.email,
      password: values.password,
      username: values.username,
    });

    if (result.error) {
      setServerError(result.error);
      return;
    }

    if (result.needsEmailConfirmation) {
      setConfirmationSent(true);
      return;
    }

    navigate("/", { replace: true });
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10 sm:px-6 sm:py-16">
      <PageTransition className="w-full max-w-sm space-y-8 sm:space-y-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <BoxLogo size="lg" />
          <LiveClock />
        </div>

        <div className="space-y-6 rounded-base border border-border bg-surface p-5 sm:p-7">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-text">
              Create an account
            </h1>
            <p className="text-sm text-muted">
              Access is granted once approved by the owner.
            </p>
          </div>

          {!isConfigured ? (
            <div
              role="status"
              className="rounded-base border border-border bg-bg p-4 text-sm text-muted"
            >
              Add your Supabase credentials to{" "}
              <code className="font-mono text-text">.env</code> to enable
              account creation.
            </div>
          ) : null}

          {confirmationSent ? (
            <div className="space-y-4">
              <p className="text-sm leading-6 text-text">
                Check your email to confirm your account, then sign in.
              </p>
              <Link
                to="/login"
                className="inline-block text-sm font-medium text-text underline decoration-border-strong underline-offset-4 transition-colors duration-150 hover:decoration-accent"
              >
                Back to sign in
              </Link>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit(onSubmit)}
              noValidate
              className="space-y-5"
            >
              <Input
                label="Username"
                type="text"
                autoComplete="username"
                placeholder="your_name"
                error={errors.username?.message}
                {...register("username")}
              />

              <Input
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                error={errors.email?.message}
                {...register("email")}
              />

              <Input
                label="Password"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                error={errors.password?.message}
                {...register("password")}
              />

              <Input
                label="Confirm password"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                error={errors.confirmPassword?.message}
                {...register("confirmPassword")}
              />

              {serverError ? (
                <p role="alert" className="text-sm text-danger">
                  {serverError}
                </p>
              ) : null}

              <Button type="submit" isLoading={isSubmitting} className="w-full">
                Create account
              </Button>
            </form>
          )}
        </div>

        <div className="flex items-center justify-center gap-6 text-sm text-muted">
          <span>Already registered?</span>
          <Link
            to="/login"
            className="font-medium text-text underline decoration-border-strong underline-offset-4 transition-colors duration-150 hover:decoration-accent"
          >
            Sign in
          </Link>
        </div>
      </PageTransition>
    </div>
  );
}
