import { supabase } from "./supabase";

export const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
export const ALLOWED_AVATAR_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
    return "Use a JPG, PNG, WebP, or GIF image.";
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return "Image must be 10 MB or smaller.";
  }
  return null;
}

export function isAnimatedGif(file: File): boolean {
  return (
    file.type === "image/gif" || file.name.toLowerCase().endsWith(".gif")
  );
}

export function normalizeGiphyUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host.endsWith("giphy.com") &&
    parsed.pathname.toLowerCase().endsWith(".gif")
  ) {
    return trimmed;
  }

  if (host === "giphy.com" || host === "www.giphy.com") {
    const match = parsed.pathname.match(/\/(?:gifs|embed|media)\/(?:.*-)?([a-zA-Z0-9]+)\/?$/);
    if (match?.[1]) {
      return `https://i.giphy.com/media/${match[1]}/giphy.gif`;
    }
  }

  return null;
}

function getExtension(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]+$/.test(fromName)) return fromName;
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

export async function uploadUserAvatar(
  userId: string,
  file: File,
): Promise<string> {
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const ext = getExtension(file);
  const path = `${userId}/avatar.${ext}`;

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

  await setUserAvatarUrl(userId, versionedUrl);
  return versionedUrl;
}

export async function setUserAvatarUrl(
  userId: string,
  avatarUrl: string,
): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_url: avatarUrl })
    .eq("id", userId);

  if (error) {
    throw error;
  }
}
