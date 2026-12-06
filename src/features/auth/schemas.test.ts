import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  loginSchema,
  profileSchema,
  signupSchema,
} from "./schemas";

describe("loginSchema", () => {
  it("accepts valid email and password", () => {
    const result = loginSchema.safeParse({
      email: "friend@example.com",
      password: "password123",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid email and short password", () => {
    const result = loginSchema.safeParse({
      email: "not-an-email",
      password: "short",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.email).toBeDefined();
      expect(result.error.flatten().fieldErrors.password).toBeDefined();
    }
  });
});

describe("signupSchema", () => {
  it("accepts valid signup input", () => {
    const result = signupSchema.safeParse({
      username: "keenan_01",
      email: "keenan@example.com",
      password: "password123",
      confirmPassword: "password123",
    });
    expect(result.success).toBe(true);
  });

  it("rejects mismatched passwords and invalid usernames", () => {
    const result = signupSchema.safeParse({
      username: "bad name!",
      email: "keenan@example.com",
      password: "password123",
      confirmPassword: "differentpassword",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      expect(errors.username).toBeDefined();
      expect(errors.confirmPassword).toBeDefined();
    }
  });
});

describe("profileSchema", () => {
  it("accepts valid username, display name, bio, and socials", () => {
    const result = profileSchema.safeParse({
      username: "keenan-2",
      display_name: "Keenan",
      bio: "Building Dacia's Disciples",
      instagram: "@keenan",
      discord: "keenan#0001",
      steam: "keenan",
      spotify: "",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid username characters", () => {
    const result = profileSchema.safeParse({
      username: "no spaces!",
      display_name: "Keenan",
      bio: "",
      instagram: "",
      discord: "",
      steam: "",
      spotify: "",
    });
    expect(result.success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  it("accepts matching passwords of 8+ chars", () => {
    const result = changePasswordSchema.safeParse({
      newPassword: "newpassword123",
      confirmPassword: "newpassword123",
    });
    expect(result.success).toBe(true);
  });

  it("rejects mismatched or short passwords", () => {
    const result = changePasswordSchema.safeParse({
      newPassword: "short",
      confirmPassword: "other",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      expect(errors.newPassword).toBeDefined();
      expect(errors.confirmPassword).toBeDefined();
    }
  });
});
