import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./Button";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled gracefully by fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-bg px-6">
          <div className="w-full max-w-sm space-y-4 border border-border bg-surface p-6">
            <h1 className="text-lg font-semibold text-text">
              Something went wrong
            </h1>
            <p className="text-sm text-muted">
              An unexpected error occurred. Reload to continue.
            </p>
            <Button
              type="button"
              variant="primary"
              onClick={() => window.location.reload()}
              className="w-full"
            >
              Reload
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
