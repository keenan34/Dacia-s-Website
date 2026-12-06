import type { CSSProperties } from "react";
import { supabase } from "./supabase";

export const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
export const ALLOWED_AVATAR_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export interface AvatarCrop {
  zoom: number;
  x: number;
  y: number;
}

export const DEFAULT_AVATAR_CROP: AvatarCrop = {
  zoom: 1,
  x: 50,
  y: 50,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function stripAvatarCrop(url: string): string {
  const hashIndex = url.indexOf("#");
  return hashIndex === -1 ? url : url.slice(0, hashIndex);
}

export function parseAvatarCrop(url?: string | null): AvatarCrop {
  if (!url) return DEFAULT_AVATAR_CROP;
  const match = url.match(/#crop=([0-9.]+),([0-9.]+),([0-9.]+)/);
  if (!match) return DEFAULT_AVATAR_CROP;

  const zoom = Number(match[1]);
  const x = Number(match[2]);
  const y = Number(match[3]);

  if (Number.isNaN(zoom) || Number.isNaN(x) || Number.isNaN(y)) {
    return DEFAULT_AVATAR_CROP;
  }

  return {
    zoom: clamp(zoom, 1, 3),
    x: clamp(x, 0, 100),
    y: clamp(y, 0, 100),
  };
}

export function withAvatarCrop(url: string, crop: AvatarCrop): string {
  const base = stripAvatarCrop(url);
  const zoom = clamp(crop.zoom, 1, 3).toFixed(2);
  const x = clamp(crop.x, 0, 100).toFixed(1);
  const y = clamp(crop.y, 0, 100).toFixed(1);
  return `${base}#crop=${zoom},${x},${y}`;
}

export function getAvatarImageStyle(
  url?: string | null,
  overrideCrop?: AvatarCrop | null,
): CSSProperties {
  const crop = overrideCrop ?? parseAvatarCrop(url);
  return {
    objectPosition: `${crop.x}% ${crop.y}%`,
    transform: crop.zoom > 1 ? `scale(${crop.zoom})` : undefined,
    transformOrigin: `${crop.x}% ${crop.y}%`,
  };
}

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
    return "Use a JPG, PNG, WebP, or GIF image.";
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return "Image must be 10 MB or smaller.";
  }
  return null;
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
    const match = parsed.pathname.match(
      /\/(?:gifs|embed|media)\/(?:.*-)?([a-zA-Z0-9]+)\/?$/,
    );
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
  crop?: AvatarCrop,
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
  const finalUrl = crop ? withAvatarCrop(versionedUrl, crop) : versionedUrl;

  await setUserAvatarUrl(userId, finalUrl);
  return finalUrl;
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
