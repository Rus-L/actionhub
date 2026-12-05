import { cachedGet, describe, enqueue, rememberGet, showLocal } from "../services/offlineQueue";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type ErrorBody = { code?: string; message?: string };

async function readError(response: Response): Promise<ApiError> {
  let body: ErrorBody = {};
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    body = {};
  }
  return new ApiError(response.status, body.code ?? "error", body.message ?? "Ошибка запроса");
}

function payloadOf(init: RequestInit): Record<string, unknown> | null {
  if (typeof init.body !== "string" || init.body === "") return null;
  return JSON.parse(init.body) as Record<string, unknown>;
}

async function keepLocal<T>(method: string, path: string, init: RequestInit): Promise<T> {
  const described = describe(method, path, payloadOf(init));
  if (described === null) throw new ApiError(0, "offline", "Нет сети");
  await enqueue(described);
  return (await showLocal(described)) as T;
}

export async function api<T>(path: string, init: RequestInit = {}, allowRefresh = true): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const offline = typeof navigator !== "undefined" && navigator.onLine === false && !path.includes("/sync/");
  if (offline && method !== "GET") return keepLocal<T>(method, path, init);
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, credentials: "include" });
  } catch (error) {
    if (method === "GET") {
      const cached = await cachedGet(path);
      if (cached !== undefined) return cached as T;
    } else if (!path.includes("/sync/")) {
      return keepLocal<T>(method, path, init);
    }
    throw error;
  }
  const canRefresh =
    allowRefresh &&
    response.status === 401 &&
    !path.endsWith("/auth/login") &&
    !path.endsWith("/auth/register") &&
    !path.endsWith("/auth/refresh");
  if (canRefresh) {
    const refreshed = await fetch("/api/v1/auth/refresh", { method: "POST", credentials: "include" });
    if (refreshed.ok) return api<T>(path, init, false);
  }
  if (!response.ok) throw await readError(response);
  if (response.status === 204) return undefined as T;
  const data = (await response.json()) as T;
  if (method === "GET") void rememberGet(path, data);
  return data;
}
