import { api } from "./client";

export type ExchangeStatus = {
  connected: boolean;
  server: string | null;
  email: string | null;
  username: string | null;
  last_error: string | null;
};

export type ExchangeWrite = {
  server: string;
  email: string;
  username: string;
  password: string;
};

export function readExchange(): Promise<ExchangeStatus> {
  return api<ExchangeStatus>("/api/v1/exchange");
}

export function saveExchange(body: ExchangeWrite): Promise<ExchangeStatus> {
  return api<ExchangeStatus>("/api/v1/exchange", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function syncExchange(): Promise<ExchangeStatus> {
  return api<ExchangeStatus>("/api/v1/exchange/sync", { method: "POST" });
}

export function disconnectExchange(): Promise<void> {
  return api<void>("/api/v1/exchange", { method: "DELETE" });
}
