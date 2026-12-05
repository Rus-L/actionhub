import { api, ApiError } from "./client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("401 refreshes the session and retries once", async () => {
  const calls: string[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.endsWith("/auth/refresh")) return new Response(null, { status: 204 });
    if (calls.filter((item) => item.startsWith("GET")).length === 1) {
      return jsonResponse(401, { code: "access_expired", message: "Сессия требует обновления" });
    }
    return jsonResponse(200, { email: "a@example.com" });
  }) as typeof fetch;

  const body = await api<{ email: string }>("/api/v1/auth/me");
  expect(body.email).toBe("a@example.com");
  expect(calls).toEqual([
    "GET /api/v1/auth/me",
    "POST /api/v1/auth/refresh",
    "GET /api/v1/auth/me",
  ]);
});

test("failed refresh surfaces the original 401", async () => {
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith("/auth/refresh")) return new Response(null, { status: 401 });
    return jsonResponse(401, { code: "session_invalid", message: "Сессия недействительна" });
  }) as typeof fetch;

  await expect(api("/api/v1/auth/me")).rejects.toBeInstanceOf(ApiError);
});
