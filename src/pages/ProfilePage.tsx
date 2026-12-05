import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordValues,
  type ProfileValues,
} from "@/features/auth/schemas";
import { supabase } from "@/lib/supabase";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function getExtension(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]+$/.test(fromName)) return fromName;
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

export function ProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const [profileMessage, setProfileMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const [passwordMessage, setPasswordMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      username: profile?.username ?? "",
      display_name: profile?.display_name ?? "",
    },
  });

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      newPassword: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (!profile) return;
    profileForm.reset({
      username: profile.username,
      display_name: profile.display_name ?? "",
    });
  }, [profile, profileForm]);

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user || !supabase) return;

    setAvatarMessage(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setAvatarMessage({
        type: "error",
        text: "Use a JPG, PNG, WebP, or GIF image.",
      });
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarMessage({
        type: "error",
        text: "Image must be 2 MB or smaller.",
      });
      return;
    }

    setAvatarBusy(true);
    try {
      const ext = getExtension(file);
      const path = `${user.id}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, {
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        throw uploadError;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("avatars").getPublicUrl(path);

      const versionedUrl = `${publicUrl}?v=${Date.now()}`;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: versionedUrl })
        .eq("id", user.id);

      if (updateError) {
        throw updateError;
      }

      await refreshProfile();
      void queryClient.invalidateQueries({ queryKey: ["admin", "profiles"] });
      setAvatarMessage({ type: "ok", text: "Profile picture updated." });
    } catch (err) {
      setAvatarMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not upload profile picture.",
      });
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    if (!user || !supabase) return;
    setAvatarMessage(null);
    setAvatarBusy(true);

    try {
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", user.id);

      if (error) throw error;

      await refreshProfile();
      void queryClient.invalidateQueries({ queryKey: ["admin", "profiles"] });
      setAvatarMessage({ type: "ok", text: "Profile picture removed." });
    } catch (err) {
      setAvatarMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not remove profile picture.",
      });
    } finally {
      setAvatarBusy(false);
    }
  }

  async function onSaveProfile(values: ProfileValues) {
    if (!user || !supabase) return;
    setProfileMessage(null);

    const { error } = await supabase
      .from("profiles")
      .update({
        username: values.username,
        display_name: values.display_name || values.username,
      })
      .eq("id", user.id);

    if (error) {
      const isDuplicate =
        error.code === "23505" || error.message.toLowerCase().includes("unique");
      setProfileMessage({
        type: "error",
        text: isDuplicate ? "That username is already taken." : error.message,
      });
      return;
    }

    await refreshProfile();
    void queryClient.invalidateQueries({ queryKey: ["admin", "profiles"] });
    setProfileMessage({ type: "ok", text: "Profile saved." });
  }

  async function onChangePassword(values: ChangePasswordValues) {
    if (!supabase) return;
    setPasswordMessage(null);

    const { error } = await supabase.auth.updateUser({
      password: values.newPassword,
    });

    if (error) {
      setPasswordMessage({ type: "error", text: error.message });
      return;
    }

    passwordForm.reset();
    setPasswordMessage({ type: "ok", text: "Password updated." });
  }

  const displayName = profile?.display_name || profile?.username || "member";

  return (
    <PageTransition className="max-w-2xl space-y-10 sm:space-y-14">
      <section className="space-y-2">
        <h1 className="text-3xl font-semibold text-text sm:text-4xl">
          Profile
        </h1>
        <p className="text-sm text-muted">
          Manage your square profile picture, username, and password.
        </p>
      </section>

      <section className="space-y-5 border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-base font-semibold text-text">Profile picture</h2>

        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-6">
          <Avatar src={profile?.avatar_url} name={displayName} size="lg" />

          <div className="w-full space-y-3 sm:w-auto">
            <p className="text-sm text-muted">
              Displayed as a square. JPG, PNG, WebP, or GIF up to 2 MB.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(event) => void handleAvatarChange(event)}
              className="hidden"
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="primary"
                isLoading={avatarBusy}
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload photo</span>
              </Button>

              {profile?.avatar_url ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={avatarBusy}
                  onClick={() => void handleRemoveAvatar()}
                  className="w-full sm:w-auto"
                >
                  Remove
                </Button>
              ) : null}
            </div>

            {avatarMessage ? (
              <p
                role={avatarMessage.type === "error" ? "alert" : "status"}
                className={`text-sm ${
                  avatarMessage.type === "error" ? "text-danger" : "text-text"
                }`}
              >
                {avatarMessage.text}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="space-y-6 border border-border bg-surface p-5 sm:p-7">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-text">Account details</h2>
          {user?.email ? (
            <p className="break-all font-mono text-xs text-muted">
              {user.email}
            </p>
          ) : null}
        </div>

        <form
          onSubmit={profileForm.handleSubmit(onSaveProfile)}
          noValidate
          className="space-y-5"
        >
          <Input
            label="Username"
            type="text"
            autoComplete="username"
            error={profileForm.formState.errors.username?.message}
            {...profileForm.register("username")}
          />

          <Input
            label="Display name"
            type="text"
            placeholder="Shown across the site"
            error={profileForm.formState.errors.display_name?.message}
            {...profileForm.register("display_name")}
          />

          {profileMessage ? (
            <p
              role={profileMessage.type === "error" ? "alert" : "status"}
              className={`text-sm ${
                profileMessage.type === "error" ? "text-danger" : "text-text"
              }`}
            >
              {profileMessage.text}
            </p>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            isLoading={profileForm.formState.isSubmitting}
            className="w-full sm:w-auto"
          >
            Save changes
          </Button>
        </form>
      </section>

      <section className="space-y-6 border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-base font-semibold text-text">Change password</h2>

        <form
          onSubmit={passwordForm.handleSubmit(onChangePassword)}
          noValidate
          className="space-y-5"
        >
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            error={passwordForm.formState.errors.newPassword?.message}
            {...passwordForm.register("newPassword")}
          />

          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            error={passwordForm.formState.errors.confirmPassword?.message}
            {...passwordForm.register("confirmPassword")}
          />

          {passwordMessage ? (
            <p
              role={passwordMessage.type === "error" ? "alert" : "status"}
              className={`text-sm ${
                passwordMessage.type === "error" ? "text-danger" : "text-text"
              }`}
            >
              {passwordMessage.text}
            </p>
          ) : null}

          <Button
            type="submit"
            variant="secondary"
            isLoading={passwordForm.formState.isSubmitting}
            className="w-full sm:w-auto"
          >
            Update password
          </Button>
        </form>
      </section>
    </PageTransition>
  );
}
