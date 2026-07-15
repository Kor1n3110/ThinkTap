import type { User } from "../auth/AuthContext";
import { authorizedFetch } from "./apiClient";

export type ProfileUpdate = {
  nickname?: string;
  email?: string;
  currentPassword?: string;
};

async function update(payload: ProfileUpdate): Promise<User> {
  const response = await authorizedFetch("/api/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === "string"
      ? body.detail
      : Array.isArray(body.detail) && body.detail[0]?.msg
        ? String(body.detail[0].msg)
        : "Не удалось обновить профиль";
    throw new Error(detail);
  }
  return response.json() as Promise<User>;
}

export const profileService = { update };
