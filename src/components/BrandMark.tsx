interface BoxLogoProps {
  size?: "sm" | "lg";
}

export function BoxLogo({ size = "sm" }: BoxLogoProps) {
  const sizeClasses =
    size === "lg"
      ? "px-4 py-1.5 text-2xl sm:text-3xl"
      : "px-2.5 py-0.5 text-base";

  return (
    <span
      className={`inline-block shrink-0 select-none whitespace-nowrap bg-accent font-brand font-extrabold italic leading-tight text-accent-text ${sizeClasses}`}
    >
      Dacia&apos;s Disciples
    </span>
  );
}
