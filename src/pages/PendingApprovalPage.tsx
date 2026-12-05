import { useState } from "react";
import { Navigate } from "react-router";
import { BoxLogo } from "@/components/BrandMark";
import { Button } from "@/components/Button";
import { LiveClock } from "@/components/LiveClock";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";

export function PendingApprovalPage() {
  const { profile, isApproved, refreshProfile, signOut } = useAuth();
  const [checking, setChecking] = useState(false);

  if (isApproved) {
    return <Navigate to="/" replace />;
  }

  async function handleCheckStatus() {
    setChecking(true);
    try {
      await refreshProfile();
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10 sm:px-6 sm:py-16">
      <PageTransition className="w-full max-w-sm space-y-8 sm:space-y-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <BoxLogo size="lg" />
          <LiveClock />
        </div>

        <div className="space-y-6 rounded-base border border-border bg-surface p-5 sm:p-7">
          <h1 className="text-xl font-semibold text-text">
            Waiting for approval
          </h1>

          <p className="text-sm leading-6 text-muted">
            Account{profile?.username ? ` (${profile.username})` : ""} is on the
            list. Entry opens once the owner approves your request.
          </p>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="primary"
              isLoading={checking}
              onClick={() => void handleCheckStatus()}
              className="flex-1"
            >
              Check status
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void signOut()}
            >
              Sign out
            </Button>
          </div>
        </div>
      </PageTransition>
    </div>
  );
}
