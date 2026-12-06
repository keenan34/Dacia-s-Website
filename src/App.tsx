import { lazy, Suspense } from "react";
import { MotionConfig } from "motion/react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider } from "@/features/auth/AuthContext";
import {
  RequireAdmin,
  RequireApproved,
  RequireAuth,
} from "@/features/auth/RouteGuards";
import { AdminPage } from "@/pages/AdminPage";
import { HomePage } from "@/pages/HomePage";
import { LoginPage } from "@/pages/LoginPage";
import { MemberDetailPage } from "@/pages/MemberDetailPage";
import { MembersPage } from "@/pages/MembersPage";
import { PendingApprovalPage } from "@/pages/PendingApprovalPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { SecretSantaPage } from "@/pages/SecretSantaPage";
import { SignupPage } from "@/pages/SignupPage";

const ParkingPage = lazy(() => import("@/pages/ParkingPage"));
const NbaPage = lazy(() => import("@/pages/NbaPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route
                  path="/parking"
                  element={
                    <Suspense
                      fallback={<div className="h-dvh w-screen bg-bg" />}
                    >
                      <ParkingPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/nba"
                  element={
                    <Suspense
                      fallback={<div className="h-dvh w-screen bg-bg" />}
                    >
                      <NbaPage />
                    </Suspense>
                  }
                />

                <Route element={<RequireAuth />}>
                  <Route path="/pending" element={<PendingApprovalPage />} />

                  <Route element={<RequireApproved />}>
                    <Route element={<AppShell />}>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/members" element={<MembersPage />} />
                      <Route
                        path="/members/:username"
                        element={<MemberDetailPage />}
                      />
                      <Route
                        path="/secret-santa"
                        element={<SecretSantaPage />}
                      />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route element={<RequireAdmin />}>
                        <Route path="/admin" element={<AdminPage />} />
                      </Route>
                    </Route>
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </QueryClientProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
