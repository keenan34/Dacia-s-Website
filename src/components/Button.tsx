import { motion, type HTMLMotionProps } from "motion/react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends Omit<HTMLMotionProps<"button">, "ref"> {
  variant?: ButtonVariant;
  isLoading?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-text hover:bg-accent-hover border border-accent font-medium",
  secondary:
    "bg-surface text-text border border-border-strong hover:bg-text hover:text-bg hover:border-text font-medium",
  ghost:
    "bg-transparent text-muted hover:text-text border border-transparent font-normal",
  danger:
    "bg-transparent text-danger border border-danger hover:bg-danger hover:text-accent-text font-medium",
};

export function Button({
  variant = "primary",
  isLoading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading);

  return (
    <motion.button
      whileTap={isDisabled ? undefined : { scale: 0.985 }}
      transition={{ duration: 0.1 }}
      disabled={isDisabled}
      className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-base px-4 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 ${variantStyles[variant]} ${className}`}
      {...props}
    >
      {isLoading ? "Working..." : children}
    </motion.button>
  );
}
