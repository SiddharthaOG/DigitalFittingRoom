import type {
  SessionCreateRequest,
  SessionCreateResponse,
  TryOnCreateRequest,
  TryOnCreateResponse,
  TryOnStatusResponse,
} from "../types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/+$/, "");

async function request<Response>(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(payload?.detail || `The fitting service returned ${response.status}.`);
  }

  return response.json() as Promise<Response>;
}

export function createSession(base64: string, signal?: AbortSignal): Promise<SessionCreateResponse> {
  const payload: SessionCreateRequest = { person_image_base64: base64 };
  return request<SessionCreateResponse>("/session", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function createTryon(sessionId: string, garmentId: string, signal?: AbortSignal): Promise<TryOnCreateResponse> {
  const payload: TryOnCreateRequest = {
    session_id: sessionId,
    garment_id: garmentId,
  };
  return request<TryOnCreateResponse>("/tryon", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function getTryonStatus(sessionId: string, signal?: AbortSignal): Promise<TryOnStatusResponse> {
  return request<TryOnStatusResponse>(`/tryon/${encodeURIComponent(sessionId)}/status`, { signal });
}
