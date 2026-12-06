import { ArrowUpRight } from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";

const directory = [
  {
    name: "Secret Santa",
    description: "Join the 2026 exchange, share wishlists, and mark free dates.",
    to: "/secret-santa",
  },
  {
    name: "Members",
    description: "Browse profiles, square PFPs, and wishlists for the group.",
    to: "/members",
  },
  {
    name: "Lore",
    description: "Archive of stories, moments, and history.",
    to: null,
  },
  {
    name: "Gallery",
    description: "Photos, lookbooks, and screenshots.",
    to: null,
  },
];

const EASE_EDITORIAL: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function HomePage() {
  const { profile } = useAuth();
  const displayName = profile?.display_name || profile?.username || "member";

  return (
    <PageTransition className="space-y-12 sm:space-y-16">
      <section className="space-y-4 sm:space-y-5">
        <h1 className="break-words text-3xl font-semibold leading-tight text-text sm:text-5xl">
          {displayName}
        </h1>
        <p className="max-w-lg text-sm leading-6 text-muted sm:text-base sm:leading-7">
          Private index for Dacia&apos;s Disciples.
        </p>
      </section>

      <section aria-label="Directory" className="border-t border-border">
        {directory.map((item, index) => {
          const rowContent = (
            <>
              <div className="space-y-1">
                <h2 className="text-xl font-semibold text-text transition-colors duration-150 group-hover:text-accent">
                  {item.name}
                </h2>
                <p className="text-sm text-muted">{item.description}</p>
              </div>

              <div className="flex items-center gap-3 text-xs text-muted">
                <span className={item.to ? "text-text" : undefined}>
                  {item.to ? "Open" : "Coming soon"}
                </span>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text"
                  aria-hidden="true"
                />
              </div>
            </>
          );

          return (
            <motion.div
              key={item.name}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.24,
                delay: index * 0.045,
                ease: EASE_EDITORIAL,
              }}
              className="border-b border-border"
            >
              {item.to ? (
                <Link
                  to={item.to}
                  className="group flex flex-col justify-between gap-2 px-2 py-6 transition-colors duration-150 hover:bg-surface sm:flex-row sm:items-center sm:px-4"
                >
                  {rowContent}
                </Link>
              ) : (
                <div className="group flex flex-col justify-between gap-2 px-2 py-6 transition-colors duration-150 hover:bg-surface sm:flex-row sm:items-center sm:px-4">
                  {rowContent}
                </div>
              )}
            </motion.div>
          );
        })}
      </section>
    </PageTransition>
  );
}
