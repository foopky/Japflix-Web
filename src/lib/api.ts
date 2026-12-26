"use client";

import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
} from "axios";
import { useEffect } from "react";

// The access token lives in module state rather than in a prop, so a refresh
// reaches every in-flight and future request at once. Passing it down as a
// prop meant a refreshed token could never reach an already-mounted component.
let accessToken = "";
// The last token a page was rendered with. Seeding again on every render would
// put the expired one back after each refresh.
let seededToken: string | null = null;
let sessionUserId: string | null = null;

function seedSession(token: string, userId: string | null) {
  sessionUserId = userId;
  if (token === seededToken) return;
  seededToken = token;
  accessToken = token;
}

export function setAccessToken(token: string) {
  accessToken = token;
}

/**
 * Seeds the in-memory access token from the one the server read out of the
 * cookie. Call it at the top of any client page that talks to the backend. Pass
 * `userId` on pages that hold study records, so they can't be sent as whoever
 * signed in from another tab.
 */
export function useAccessToken(
  token: string | null | undefined,
  userId: string | null = null,
) {
  const value = token ?? "";
  // Client components also render on the server, where module state is shared
  // across requests — seeding there would leak one user's token to another.
  if (typeof window !== "undefined") seedSession(value, userId);
  useEffect(() => {
    seedSession(value, userId);
  }, [value, userId]);
}

/** Backend client with auth + refresh. Use this for everything except login/signup. */
export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_HOST,
  headers: { Accept: "*/*" },
});

/** Backend client without auth handling, for the login/signup endpoints. */
export const publicApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_HOST,
  headers: { Accept: "*/*" },
});

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.set("Authorization", `Bearer ${accessToken}`);
  return config;
});

class RefreshError extends Error {
  constructor(readonly status: number) {
    super(`Token refresh failed (${status})`);
    this.name = "RefreshError";
  }
}

// Concurrent 401s must share one refresh call. The backend rotates refresh
// tokens on every use, so parallel refreshes would invalidate each other.
let refreshPromise: Promise<string> | null = null;

function refreshAccessToken(): Promise<string> {
  refreshPromise ??= fetch("/api/refresh", { method: "POST" })
    .then(async (response) => {
      if (!response.ok) throw new RefreshError(response.status);
      const { jwt, userId } = await response.json();
      if (!jwt) throw new RefreshError(response.status);
      if (sessionUserId && userId && String(userId) !== sessionUserId) {
        // The cookies now belong to another account. Start over as that one
        // rather than retrying this user's request with its token; 503 keeps
        // the interceptor from sending them to the login page.
        window.location.assign("/");
        throw new RefreshError(503);
      }
      setAccessToken(jwt);
      return jwt as string;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

function redirectToLogin() {
  if (typeof window === "undefined") return;
  if (window.location.pathname === "/login") return;
  window.location.assign("/login");
}

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ error?: string }>) => {
    const config = error.config as RetriableConfig | undefined;
    if (error.response?.status !== 401 || !config || config._retry) {
      return Promise.reject(error);
    }

    // INVALID_TOKEN is worth one refresh too: the backend returns it for every
    // outstanding token when its signing key changes. Anything else, such as
    // UNAUTHORIZED, won't be fixed by a new token. A missing reason falls
    // through to a refresh attempt, which fails safely.
    const reason = error.response.data?.error;
    if (reason && reason !== "TOKEN_EXPIRED" && reason !== "INVALID_TOKEN") {
      redirectToLogin();
      return Promise.reject(error);
    }

    config._retry = true;
    try {
      await refreshAccessToken();
      return await api(config);
    } catch (refreshError) {
      // 503 means the refresh endpoint was unreachable, not that the session
      // is dead — don't kick the user out over that.
      if (!(refreshError instanceof RefreshError) || refreshError.status !== 503) {
        redirectToLogin();
      }
      return Promise.reject(error);
    }
  },
);
