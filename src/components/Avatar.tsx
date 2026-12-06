import { getAvatarImageStyle } from "@/lib/avatar";

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
}

const sizeClasses: Record<NonNullable<AvatarProps["size"]>, string> = {
  sm: "h-7 w-7 text-xs",
  md: "h-9 w-9 text-xs",
  lg: "h-28 w-28 text-2xl",
};

export function Avatar({ src, name, size = "md" }: AvatarProps) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  if (src) {
    return (
      <span
        className={`inline-block aspect-square shrink-0 overflow-hidden rounded-base border border-border-strong bg-surface ${sizeClasses[size]}`}
      >
        <img
          src={src}
          alt={`${name} profile picture`}
          style={getAvatarImageStyle(src)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      aria-label={`${name} avatar`}
      className={`inline-flex aspect-square shrink-0 select-none items-center justify-center rounded-base border border-border-strong bg-surface font-semibold text-text ${sizeClasses[size]}`}
    >
      {initial}
    </span>
  );
}
