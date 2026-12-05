import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { BoxLogo } from "@/components/BrandMark";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { LiveClock } from "@/components/LiveClock";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import { loginSchema, type LoginValues } from "@/features/auth/schemas";

export function LoginPage() {
  const { user, isConfigured, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from
      ?.pathname || "/";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  if (user) {
    return <Navigate to={from} replace />;
  }

  async function onSubmit(values: LoginValues) {
    setServerError(null);
    const { error } = await signIn(values.email, values.password);
    if (error) {
      setServerError(error);
      return;
    }
    navigate(from, { replace: true });
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10 sm:px-6 sm:py-16">
      <PageTransition className="w-full max-w-sm space-y-8 sm:space-y-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <BoxLogo size="lg" />
          <LiveClock />
        </div>

        <div className="space-y-6 rounded-base border border-border bg-surface p-5 sm:p-7">
          <h1 className="text-xl font-semibold text-text">Sign in</h1>

          {!isConfigured ? (
            <div
              role="status"
              className="rounded-base border border-border bg-bg p-4 text-sm text-muted"
            >
              Add your Supabase credentials to{" "}
              <code className="font-mono text-text">.env</code> to enable sign
              in.
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="space-y-5"
          >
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
              autoComplete="current-password"
              placeholder="At least 8 characters"
              error={errors.password?.message}
              {...register("password")}
            />

            {serverError ? (
              <p role="alert" className="text-sm text-danger">
                {serverError}
              </p>
            ) : null}

            <Button type="submit" isLoading={isSubmitting} className="w-full">
              Sign in
            </Button>
          </form>
        </div>

        <div className="flex items-center justify-center gap-6 text-sm text-muted">
          <span>New here?</span>
          <Link
            to="/signup"
            className="font-medium text-text underline decoration-border-strong underline-offset-4 transition-colors duration-150 hover:decoration-accent"
          >
            Create an account
          </Link>
        </div>
      </PageTransition>
    </div>
  );
}
