import { useEffect, useState } from "react";

function formatTimestamp(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const year = now.getFullYear();

  let hours = now.getHours();
  const suffix = hours >= 12 ? "pm" : "am";
  hours = hours % 12 || 12;

  const hh = String(hours).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");

  const tzPart = new Intl.DateTimeFormat("en-US", {
    timeZoneName: "short",
  })
    .formatToParts(now)
    .find((part) => part.type === "timeZoneName")?.value;

  return `${month}/${day}/${year} ${hh}:${mm}:${ss}${suffix}${tzPart ? ` ${tzPart}` : ""}`;
}

interface LiveClockProps {
  className?: string;
}

export function LiveClock({ className = "" }: LiveClockProps) {
  const [label, setLabel] = useState(() => formatTimestamp(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLabel(formatTimestamp(new Date()));
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <time
      dateTime={new Date().toISOString()}
      className={`font-mono text-xs tabular-nums text-muted ${className}`}
    >
      {label}
    </time>
  );
}
