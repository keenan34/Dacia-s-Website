import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { AuthContextValue } from "@/features/auth/AuthContext";
import { LoginPage } from "./LoginPage";

const signInMock = vi.fn();

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: (): AuthContextValue => ({
    session: null,
    user: null,
    profile: null,
    isAdmin: false,
    isApproved: false,
    isLoading: false,
    isConfigured: true,
    refreshProfile: vi.fn(),
    signIn: signInMock,
    signUp: vi.fn(),
    signOut: vi.fn(),
  }),
}));

describe("LoginPage", () => {
  it("shows validation errors when submitted empty", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText("Enter a valid email address"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Password must be at least 8 characters"),
    ).toBeInTheDocument();
    expect(signInMock).not.toHaveBeenCalled();
  });
});
