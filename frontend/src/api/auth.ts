import { api } from "./client";
import type { Profile, ProfilePatch } from "./types";

export function register(email: string, password: string, timezone: string): Promise<Profile> {
  return api<Profile>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password, timezone }),
  });
}

export function login(email: string, password: string): Promise<Profile> {
  return api<Profile>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logout(): Promise<void> {
  return api<void>("/api/v1/auth/logout", { method: "POST" });
}

export function me(): Promise<Profile> {
  return api<Profile>("/api/v1/auth/me");
}

export function updateProfile(patch: ProfilePatch): Promise<Profile> {
  return api<Profile>("/api/v1/auth/me", { method: "PATCH", body: JSON.stringify(patch) });
}
