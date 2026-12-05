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
      <img
        src={src}
        alt={`${name} profile picture`}
        className={`aspect-square shrink-0 rounded-base border border-border-strong bg-surface object-cover ${sizeClasses[size]}`}
      />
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
