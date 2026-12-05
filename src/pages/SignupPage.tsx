import { zodResolver } from "@hookform/resolvers/zod";
import { Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router";
import { BoxLogo } from "@/components/BrandMark";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { LiveClock } from "@/components/LiveClock";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import { signupSchema, type SignupValues } from "@/features/auth/schemas";
import { uploadUserAvatar, validateAvatarFile } from "@/lib/avatar";

export function SignupPage() {
  const { user, isConfigured, signUp, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
  });

  useEffect(() => {
    return () => {
      if (avatarPreview) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  if (user && !isSubmitting) {
    return <Navigate to="/" replace />;
  }

  function handleSelectAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarError(validationError);
      return;
    }

    if (avatarPreview) {
      URL.revokeObjectURL(avatarPreview);
    }

    setAvatarError(null);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function onSubmit(values: SignupValues) {
    setServerError(null);

    if (!avatarFile) {
      setAvatarError("Upload a profile picture to apply.");
      return;
    }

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

    if (result.userId) {
      try {
        await uploadUserAvatar(result.userId, avatarFile);
        await refreshProfile();
      } catch (err) {
        setServerError(
          err instanceof Error
            ? `Account created, but photo upload failed: ${err.message}`
            : "Account created, but photo upload failed.",
        );
        return;
      }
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
              Apply for access
            </h1>
            <p className="text-sm text-muted">
              Add a square profile picture so the owner knows who&apos;s
              applying.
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
              onSubmit={(event) => {
                if (!avatarFile) {
                  setAvatarError("Profile picture is required.");
                }
                void handleSubmit(onSubmit)(event);
              }}
              noValidate
              className="space-y-5"
            >
              <div className="space-y-2">
                <span className="block text-sm font-medium text-text">
                  Profile picture (required)
                </span>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleSelectAvatar}
                  className="hidden"
                />

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Choose profile picture"
                    className={`flex h-20 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden border bg-bg transition-colors duration-150 hover:border-border-strong ${
                      avatarError ? "border-danger" : "border-border-strong"
                    }`}
                  >
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Selected profile preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Upload
                        className="h-5 w-5 text-muted"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-2 text-xs"
                    >
                      {avatarFile ? "Change photo" : "Upload photo"}
                    </Button>
                    <p className="truncate text-xs text-muted">
                      {avatarFile
                        ? avatarFile.name
                        : "Square JPG, PNG, WebP, or GIF (max 10 MB)"}
                    </p>
                  </div>
                </div>

                {avatarError ? (
                  <p role="alert" className="text-xs text-danger">
                    {avatarError}
                  </p>
                ) : null}
              </div>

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
