import { Navigate, Outlet, useLocation } from "react-router";
import { DelayedFallback } from "@/components/DelayedFallback";
import { useAuth } from "./AuthContext";

function LoadingScreen() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg text-sm text-muted">
      <DelayedFallback delayMs={300}>
        <span>Loading</span>
      </DelayedFallback>
    </div>
  );
}

export function RequireAuth() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function RequireApproved() {
  const { isApproved, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!isApproved) {
    return <Navigate to="/pending" replace />;
  }

  return <Outlet />;
}

export function RequireAdmin() {
  const { isAdmin, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
