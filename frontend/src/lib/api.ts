import type {
  ApiError,
  ApiErrorCode,
  CustomGarmentUploadInput,
  DemoTryonResponse,
  Garment,
  SessionCreateRequest,
  SessionCreateResponse,
  SessionGarmentCreateResponse,
  TryOnCreateRequest,
  TryOnCreateResponse,
  TryOnStatusResponse,
  TryonCreateRequest,
  TryonCreateResponse,
  TryonStatusResponse,
} from "../types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/+$/, "");

type ErrorPayload = {
  error?: string;
  code?: string;
  detail?: string;
};

function bucketError(status: number, payload: ErrorPayload | null): ApiErrorCode {
  const code = payload?.code?.toLowerCase() ?? "";
  if (code.includes("outcome_unknown") || code.includes("persistence_failed") || code.includes("submission_unknown")) {
    return "submission_unknown";
  }
  if (status === 429 || code.includes("busy") || code.includes("rate_limit")) return "provider_busy";
  if (status === 408 || status === 504 || code.includes("timeout") || code.includes("timed_out")) return "timeout";
  if ([400, 404, 413, 415, 422].includes(status) || code.includes("valid") || code.includes("consent")) {
    return "validation";
  }
  return "general";
}

function structuredError(error: string, code: ApiErrorCode, status?: number, backendCode?: string): ApiError {
  return {
    error,
    code,
    ...(status === undefined ? {} : { status }),
    ...(backendCode ? { backendCode } : {}),
  };
}

async function request<TResponse>(path: string, init?: RequestInit): Promise<TResponse> {
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init?.body && !isFormData ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw structuredError("The request was aborted or timed out.", "timeout");
    }
    throw structuredError(error instanceof Error ? error.message : "The fitting service is unavailable.", "general");
  }

  const payload = await response.json().catch(() => null) as TResponse | ErrorPayload | null;
  if (!response.ok) {
    const errorPayload = payload && typeof payload === "object" ? payload as ErrorPayload : null;
    const code = bucketError(response.status, errorPayload);
    const message = errorPayload?.error || errorPayload?.detail || `The fitting service returned ${response.status}.`;
    throw structuredError(message, code, response.status, errorPayload?.code);
  }

  if (!payload) throw structuredError("The fitting service returned an empty response.", "general", response.status);
  return payload as TResponse;
}

export function fetchGarments(signal?: AbortSignal): Promise<Garment[]> {
  return request<Garment[]>("/garments", { signal });
}

export function createSession(request: SessionCreateRequest, signal?: AbortSignal): Promise<SessionCreateResponse>;
/** @deprecated Use createSession({ person_image_base64, consent: true }) with POST /sessions. */
export function createSession(base64: string, signal?: AbortSignal): Promise<SessionCreateResponse>;
export function createSession(
  requestOrBase64: SessionCreateRequest | string,
  signal?: AbortSignal,
): Promise<SessionCreateResponse> {
  const legacy = typeof requestOrBase64 === "string";
  const payload: SessionCreateRequest = legacy
    ? { person_image_base64: requestOrBase64 }
    : { ...requestOrBase64, consent: true };
  return request<SessionCreateResponse>(legacy ? "/session" : "/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function uploadSessionGarment(
  sessionId: string,
  input: CustomGarmentUploadInput,
  signal?: AbortSignal,
): Promise<SessionGarmentCreateResponse> {
  const formData = new FormData();
  formData.append("file", input.file, input.file.name);
  formData.append("title", input.title.trim());
  formData.append("sizes", JSON.stringify(input.sizes));
  if (input.brand?.trim()) formData.append("brand", input.brand.trim());
  if (input.category?.trim()) formData.append("category", input.category.trim());
  if (input.style_tag?.trim()) formData.append("style_tag", input.style_tag.trim());
  if (input.size_chart) formData.append("size_chart", JSON.stringify(input.size_chart));
  return request<SessionGarmentCreateResponse>(
    `/sessions/${encodeURIComponent(sessionId)}/garments`,
    {
      method: "POST",
      body: formData,
      signal,
    },
  );
}

export function fetchSessionGarments(
  sessionId: string,
  signal?: AbortSignal,
): Promise<SessionGarmentCreateResponse[]> {
  return request<SessionGarmentCreateResponse[]>(
    `/sessions/${encodeURIComponent(sessionId)}/garments`,
    { signal },
  );
}

export function createTryon(request: TryonCreateRequest, signal?: AbortSignal): Promise<TryonCreateResponse>;
/** @deprecated Use createTryon({ ... }) with POST /tryons. */
export function createTryon(sessionId: string, garmentId: string, signal?: AbortSignal): Promise<TryOnCreateResponse>;
export function createTryon(
  requestOrSessionId: TryonCreateRequest | string,
  garmentIdOrSignal?: string | AbortSignal,
  signal?: AbortSignal,
): Promise<TryonCreateResponse | TryOnCreateResponse> {
  if (typeof requestOrSessionId !== "string") {
    return request<TryonCreateResponse>("/tryons", {
      method: "POST",
      body: JSON.stringify({ ...requestOrSessionId, consent: true }),
      signal: garmentIdOrSignal instanceof AbortSignal ? garmentIdOrSignal : undefined,
    });
  }

  const payload: TryOnCreateRequest = {
    session_id: requestOrSessionId,
    garment_id: typeof garmentIdOrSignal === "string" ? garmentIdOrSignal : "",
  };
  return request<TryOnCreateResponse>("/tryon", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function createDemoTryon(signal?: AbortSignal): Promise<DemoTryonResponse> {
  return request<DemoTryonResponse>("/demo/tryon", { method: "POST", signal });
}

export function getTryon(tryonId: string, signal?: AbortSignal): Promise<TryonStatusResponse> {
  return request<TryonStatusResponse>(`/tryons/${encodeURIComponent(tryonId)}`, { signal });
}

/** @deprecated Use getTryon(tryon_id) with GET /tryons/{tryon_id}. */
export function getTryonStatus(sessionId: string, signal?: AbortSignal): Promise<TryOnStatusResponse> {
  return request<TryOnStatusResponse>(`/tryon/${encodeURIComponent(sessionId)}/status`, { signal });
}
