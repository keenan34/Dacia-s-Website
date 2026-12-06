import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Crop, Sparkles, Upload } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { Avatar } from "@/components/Avatar";
import { AvatarCropModal } from "@/components/AvatarCropModal";
import { Button } from "@/components/Button";
import { GiphyPickerModal } from "@/components/GiphyPickerModal";
import { Input } from "@/components/Input";
import { PageTransition } from "@/components/PageTransition";
import { ADMIN_PROFILES_QUERY_KEY } from "@/features/admin/api";
import { useAuth } from "@/features/auth/AuthContext";
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordValues,
  type ProfileValues,
} from "@/features/auth/schemas";
import { MEMBERS_QUERY_KEY } from "@/features/members/api";
import {
  DEFAULT_AVATAR_CROP,
  parseAvatarCrop,
  setUserAvatarUrl,
  uploadUserAvatar,
  validateAvatarFile,
  withAvatarCrop,
  type AvatarCrop,
} from "@/lib/avatar";
import { supabase } from "@/lib/supabase";
import type { SocialLinks } from "@/lib/types";

export function ProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [cropTarget, setCropTarget] = useState<
    | { kind: "file"; file: File; initialCrop: AvatarCrop }
    | { kind: "url"; url: string; initialCrop: AvatarCrop }
    | null
  >(null);
  const [giphyOpen, setGiphyOpen] = useState(false);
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
      bio: profile?.bio ?? "",
      instagram: profile?.socials?.instagram ?? "",
      discord: profile?.socials?.discord ?? "",
      steam: profile?.socials?.steam ?? "",
      spotify: profile?.socials?.spotify ?? "",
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
      bio: profile.bio ?? "",
      instagram: profile.socials?.instagram ?? "",
      discord: profile.socials?.discord ?? "",
      steam: profile.socials?.steam ?? "",
      spotify: profile.socials?.spotify ?? "",
    });
  }, [profile, profileForm]);

  const bioValue = profileForm.watch("bio") ?? "";

  async function handleConfirmCrop(crop: AvatarCrop) {
    const target = cropTarget;
    setCropTarget(null);
    if (!target || !user || !supabase) return;

    setAvatarBusy(true);
    setAvatarMessage(null);
    try {
      if (target.kind === "file") {
        await uploadUserAvatar(user.id, target.file, crop);
      } else {
        const nextUrl = withAvatarCrop(target.url, crop);
        await setUserAvatarUrl(user.id, nextUrl);
      }

      await refreshProfile();
      void queryClient.invalidateQueries({ queryKey: ADMIN_PROFILES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
      setAvatarMessage({ type: "ok", text: "Profile picture saved." });
    } catch (err) {
      setAvatarMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not save profile picture.",
      });
    } finally {
      setAvatarBusy(false);
    }
  }

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user || !supabase) return;

    setAvatarMessage(null);

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarMessage({ type: "error", text: validationError });
      return;
    }

    setCropTarget({
      kind: "file",
      file,
      initialCrop: DEFAULT_AVATAR_CROP,
    });
  }

  function handleSelectGiphy(gifUrl: string) {
    setGiphyOpen(false);
    setAvatarMessage(null);
    setCropTarget({
      kind: "url",
      url: gifUrl,
      initialCrop: DEFAULT_AVATAR_CROP,
    });
  }

  async function onSaveProfile(values: ProfileValues) {
    if (!user || !supabase) return;
    setProfileMessage(null);

    const socials: SocialLinks = {};
    if (values.instagram) socials.instagram = values.instagram;
    if (values.discord) socials.discord = values.discord;
    if (values.steam) socials.steam = values.steam;
    if (values.spotify) socials.spotify = values.spotify;

    const { error } = await supabase
      .from("profiles")
      .update({
        username: values.username,
        display_name: values.display_name || values.username,
        bio: values.bio,
        socials,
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
    void queryClient.invalidateQueries({ queryKey: ADMIN_PROFILES_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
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
          Manage your square profile picture, bio, social links, and password.
        </p>
      </section>

      <section className="space-y-5 border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-base font-semibold text-text">Profile picture</h2>

        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-6">
          <Avatar src={profile?.avatar_url} name={displayName} size="lg" />

          <div className="w-full space-y-3 sm:w-auto">
            <p className="text-sm text-muted">
              Displayed as a square. JPG, PNG, WebP, or GIF up to 10 MB.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleAvatarChange}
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
                <span>
                  {profile?.avatar_url ? "Upload & crop" : "Upload photo"}
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={avatarBusy}
                onClick={() => setGiphyOpen(true)}
                className="w-full sm:w-auto"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Pick from GIPHY</span>
              </Button>

              {profile?.avatar_url ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={avatarBusy}
                  onClick={() =>
                    setCropTarget({
                      kind: "url",
                      url: profile.avatar_url!,
                      initialCrop: parseAvatarCrop(profile.avatar_url),
                    })
                  }
                  className="w-full sm:w-auto"
                >
                  <Crop className="h-4 w-4" aria-hidden="true" />
                  <span>Adjust crop</span>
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
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text">
              Account details
            </h2>
            {user?.email ? (
              <p className="break-all font-mono text-xs text-muted">
                {user.email}
              </p>
            ) : null}
          </div>

          {profile?.custom_title ? (
            <span className="font-mono text-xs text-accent">
              Title: {profile.custom_title}
            </span>
          ) : null}
        </div>

        <form
          onSubmit={profileForm.handleSubmit(onSaveProfile)}
          noValidate
          className="space-y-5"
        >
          <div className="grid gap-5 sm:grid-cols-2">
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
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <label
                htmlFor="profile-bio"
                className="block text-sm font-medium text-text"
              >
                Bio
              </label>
              <span className="font-mono text-xs tabular-nums text-muted">
                {bioValue.length}/240
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={240}
              placeholder="Short bio, quote, or whatever you want on your profile..."
              className="w-full rounded-base border border-border bg-bg px-3.5 py-2.5 text-base text-text placeholder:text-muted transition-colors duration-150 hover:border-border-strong focus:border-text focus:outline-none sm:text-sm"
              {...profileForm.register("bio")}
            />
            {profileForm.formState.errors.bio?.message ? (
              <p role="alert" className="text-xs text-danger">
                {profileForm.formState.errors.bio.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-4 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-text">Social links</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Instagram"
                type="text"
                placeholder="@handle or URL"
                error={profileForm.formState.errors.instagram?.message}
                {...profileForm.register("instagram")}
              />
              <Input
                label="Discord"
                type="text"
                placeholder="username"
                error={profileForm.formState.errors.discord?.message}
                {...profileForm.register("discord")}
              />
              <Input
                label="Steam"
                type="text"
                placeholder="custom ID or profile URL"
                error={profileForm.formState.errors.steam?.message}
                {...profileForm.register("steam")}
              />
              <Input
                label="Spotify"
                type="text"
                placeholder="profile URL or handle"
                error={profileForm.formState.errors.spotify?.message}
                {...profileForm.register("spotify")}
              />
            </div>
          </div>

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

      <AnimatePresence>
        {cropTarget ? (
          <AvatarCropModal
            file={cropTarget.kind === "file" ? cropTarget.file : null}
            imageUrl={cropTarget.kind === "url" ? cropTarget.url : null}
            initialCrop={cropTarget.initialCrop}
            onCancel={() => setCropTarget(null)}
            onConfirm={(crop) => void handleConfirmCrop(crop)}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {giphyOpen ? (
          <GiphyPickerModal
            onCancel={() => setGiphyOpen(false)}
            onSelect={handleSelectGiphy}
          />
        ) : null}
      </AnimatePresence>
    </PageTransition>
  );
}
