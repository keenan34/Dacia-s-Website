import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useOutlet } from "react-router";
import {
  ADMIN_PROFILES_QUERY_KEY,
  fetchAllProfiles,
} from "@/features/admin/api";
import { useAuth } from "@/features/auth/AuthContext";
import {
  fetchApprovedMembers,
  MEMBERS_QUERY_KEY,
} from "@/features/members/api";
import {
  fetchSecretSantaBundle,
  SECRET_SANTA_QUERY_KEY,
} from "@/features/secret-santa/api";
import { Avatar } from "./Avatar";
import { BoxLogo } from "./BrandMark";
import { Button } from "./Button";
import { LiveClock } from "./LiveClock";

const NAV_TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

export function AppShell() {
  const { profile, isAdmin, signOut } = useAuth();
  const queryClient = useQueryClient();
  const location = useLocation();
  const outlet = useOutlet();
  const [menuOpen, setMenuOpen] = useState(false);
  const displayName = profile?.display_name || profile?.username || "";

  useEffect(() => {
    void queryClient.prefetchQuery({
      queryKey: SECRET_SANTA_QUERY_KEY,
      queryFn: fetchSecretSantaBundle,
    });
    void queryClient.prefetchQuery({
      queryKey: MEMBERS_QUERY_KEY,
      queryFn: fetchApprovedMembers,
    });

    if (isAdmin) {
      void queryClient.prefetchQuery({
        queryKey: ADMIN_PROFILES_QUERY_KEY,
        queryFn: fetchAllProfiles,
      });
    }
  }, [isAdmin, queryClient]);

  const desktopNavItems = [
    { to: "/", label: "Index" },
    { to: "/members", label: "Members" },
    { to: "/secret-santa", label: "Secret Santa" },
    ...(isAdmin ? [{ to: "/admin", label: "Admin" }] : []),
  ];

  const mobileNavItems = [
    { to: "/", label: "Index" },
    { to: "/members", label: "Members" },
    { to: "/secret-santa", label: "Secret Santa" },
    { to: "/profile", label: "Profile" },
    ...(isAdmin ? [{ to: "/admin", label: "Admin" }] : []),
  ];

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const isProfileActive = location.pathname.startsWith("/profile");

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="sticky top-0 z-20 border-b border-border bg-bg">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-6 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-8">
            <NavLink
              to="/"
              className="shrink-0 transition-opacity duration-150 hover:opacity-90"
            >
              <BoxLogo size="sm" />
            </NavLink>

            <nav
              aria-label="Main navigation"
              className="hidden items-center gap-2 md:flex"
            >
              {desktopNavItems.map((item) => {
                const isActive =
                  item.to === "/"
                    ? location.pathname === "/"
                    : location.pathname.startsWith(item.to);

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    className={`relative whitespace-nowrap px-3 py-5 text-sm font-medium transition-colors duration-150 ${
                      isActive ? "text-text" : "text-muted hover:text-text"
                    }`}
                  >
                    {item.label}
                    {isActive ? (
                      <motion.span
                        layoutId="nav-active-bar"
                        transition={NAV_TRANSITION}
                        className="absolute inset-x-3 bottom-0 h-0.5 bg-accent"
                      />
                    ) : null}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="hidden shrink-0 items-center gap-4 md:flex">
            {displayName ? (
              <Link
                to="/profile"
                className={`relative flex items-center gap-2.5 whitespace-nowrap py-5 text-sm transition-colors duration-150 ${
                  isProfileActive ? "text-text" : "text-muted hover:text-text"
                }`}
              >
                <Avatar
                  src={profile?.avatar_url}
                  name={displayName}
                  size="sm"
                />
                <span>{displayName}</span>
                {isProfileActive ? (
                  <motion.span
                    layoutId="nav-active-bar"
                    transition={NAV_TRANSITION}
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-accent"
                  />
                ) : null}
              </Link>
            ) : null}

            <Button
              type="button"
              variant="ghost"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => void signOut()}
              className="px-2 py-1.5"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex shrink-0 items-center gap-2 md:hidden">
            {displayName ? (
              <Link
                to="/profile"
                aria-label="Open profile"
                className="flex h-11 w-11 items-center justify-center"
              >
                <Avatar
                  src={profile?.avatar_url}
                  name={displayName}
                  size="sm"
                />
              </Link>
            ) : null}

            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-border bg-surface text-text transition-colors duration-150 hover:border-border-strong"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {menuOpen ? (
            <motion.nav
              aria-label="Mobile navigation"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-border bg-surface md:hidden"
            >
              <div className="flex flex-col px-4 py-3">
                {mobileNavItems.map((item) => {
                  const isActive =
                    item.to === "/"
                      ? location.pathname === "/"
                      : location.pathname.startsWith(item.to);

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === "/"}
                      className={`flex min-h-[48px] items-center justify-between border-b border-border text-base font-medium transition-colors duration-150 ${
                        isActive ? "text-accent" : "text-text"
                      }`}
                    >
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}

                <div className="flex items-center justify-between pt-3">
                  <LiveClock />
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void signOut()}
                    className="px-2 py-2"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Sign out</span>
                  </Button>
                </div>
              </div>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={location.pathname} className="w-full">
            {outlet}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 text-xs text-muted sm:px-6">
          <span>Dacia&apos;s Disciples</span>
          <LiveClock />
        </div>
      </footer>
    </div>
  );
}
