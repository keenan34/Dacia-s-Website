import { useEffect, useState, type ReactNode } from "react";

interface DelayedFallbackProps {
  delayMs?: number;
  children: ReactNode;
}

export function DelayedFallback({
  delayMs = 250,
  children,
}: DelayedFallbackProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  if (!visible) return null;
  return <>{children}</>;
}
