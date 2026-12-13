export interface SessionCreateRequest {
  person_image_base64: string;
}

export interface SessionCreateResponse {
  session_id: string;
}

export interface TryOnCreateRequest {
  session_id: string;
  garment_id: string;
}

export interface TryOnCreateResponse {
  status: "processing";
}

export type TryonStatus = "processing" | "done" | "failed";

export interface TryOnStatusResponse {
  status: TryonStatus;
  result_url?: string | null;
  fit_score?: number | null;
}
