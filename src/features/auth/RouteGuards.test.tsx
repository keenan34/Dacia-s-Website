import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { AuthContextValue } from "./AuthContext";
import { RequireAdmin, RequireApproved, RequireAuth } from "./RouteGuards";

const mockUseAuth = vi.fn<() => AuthContextValue>();

vi.mock("./AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

function makeAuthState(
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    session: null,
    user: null,
    profile: null,
    isAdmin: false,
    isApproved: false,
    isLoading: false,
    isConfigured: true,
    refreshProfile: vi.fn(),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    ...overrides,
  };
}

describe("RouteGuards", () => {
  it("redirects unauthenticated users to /login", () => {
    mockUseAuth.mockReturnValue(makeAuthState());

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/login" element={<div>Login View</div>} />
          <Route element={<RequireAuth />}>
            <Route path="/" element={<div>Protected Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Login View")).toBeInTheDocument();
  });

  it("redirects unapproved users to /pending", () => {
    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: "user-1" } as AuthContextValue["user"],
        isApproved: false,
      }),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/pending" element={<div>Pending View</div>} />
            <Route element={<RequireApproved />}>
              <Route path="/" element={<div>Member Home</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Pending View")).toBeInTheDocument();
    expect(screen.queryByText("Member Home")).not.toBeInTheDocument();
  });

  it("allows approved members into /", () => {
    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: "user-1" } as AuthContextValue["user"],
        isApproved: true,
      }),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/pending" element={<div>Pending View</div>} />
            <Route element={<RequireApproved />}>
              <Route path="/" element={<div>Member Home</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Member Home")).toBeInTheDocument();
  });

  it("redirects regular approved members away from /admin", () => {
    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: "user-1" } as AuthContextValue["user"],
        isApproved: true,
        isAdmin: false,
      }),
    );

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/" element={<div>Member Home</div>} />
          <Route element={<RequireAuth />}>
            <Route element={<RequireApproved />}>
              <Route element={<RequireAdmin />}>
                <Route path="/admin" element={<div>Admin Panel</div>} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Member Home")).toBeInTheDocument();
    expect(screen.queryByText("Admin Panel")).not.toBeInTheDocument();
  });

  it("allows admins into /admin", () => {
    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: "owner-1" } as AuthContextValue["user"],
        isApproved: true,
        isAdmin: true,
      }),
    );

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/" element={<div>Member Home</div>} />
          <Route element={<RequireAuth />}>
            <Route element={<RequireApproved />}>
              <Route element={<RequireAdmin />}>
                <Route path="/admin" element={<div>Admin Panel</div>} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Admin Panel")).toBeInTheDocument();
  });
});
