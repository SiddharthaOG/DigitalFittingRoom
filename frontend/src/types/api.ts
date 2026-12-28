export type SizeChartMeasurement = string | number | null;

export interface GarmentSizeChart {
  unit?: string | null;
  sizes?: Record<string, Record<string, SizeChartMeasurement>>;
}

export interface Garment {
  garment_id: string;
  title: string;
  style_tag?: string | null;
  image_url: string | null;
  sizes: string[];
  size_chart?: GarmentSizeChart | null;
}

export interface SessionCreateRequest {
  person_image_base64: string;
  /** Optional only for the deprecated legacy client; the B1 flow always sends true. */
  consent?: true;
}

export interface SessionCreateResponse {
  session_id: string;
  expires_at: string;
}

export interface SessionGarmentCreateResponse {
  session_garment_id: string;
  session_id: string;
  title: string;
  brand?: string | null;
  category?: string | null;
  style_tag?: string | null;
  sizes: string[];
  size_chart?: GarmentSizeChart | null;
  created_at: string;
  expires_at: string;
}

export interface CustomGarmentUploadInput {
  file: File;
  title: string;
  sizes: string[];
  brand?: string;
  category?: string;
  style_tag?: string;
  size_chart?: GarmentSizeChart;
}

export interface TryonCreateRequest {
  session_id: string;
  garment_id?: string;
  session_garment_id?: string;
  selected_size?: string;
  garment_title?: string;
  consent: true;
  idempotency_key: string;
}

export type ProviderSubmissionState = "pending" | "submitting" | "submitted" | "unknown" | "failed";

export interface TryonCreateResponse {
  tryon_id: string;
  provider_status: TryonStatus;
  status_url: string;
  provider_submission_state?: ProviderSubmissionState | null;
  provider_job_confirmed?: boolean | null;
  last_error_code?: string | null;
}

export interface DemoTryonResponse {
  session_id: string;
  tryon_id: string;
}

export type TryonStatus =
  | "queued"
  | "processing"
  | "completed"
  | "done"
  | "error"
  | "timeout"
  | "failed"
  | "expired"
  | "timed_out"
  | "submission_unknown";

export type TryonStage =
  | "idle"
  | "uploading_person"
  | "preparing_submission"
  | "submitting_provider"
  | "submission_unknown"
  | "provider_confirmed"
  | "processing"
  | "completed"
  | "failed"
  | "timed_out";

export interface FitZone {
  label?: string;
  name?: string;
  score?: number | null;
  status?: string;
  reason?: string | null;
  message?: string | null;
}

export interface FitPayload {
  status?: "estimated" | "insufficient_data";
  overall_score?: number | null;
  confidence?: string | null;
  recommended_size?: string | null;
  reason?: string | null;
  zones?: FitZone[] | Record<string, FitZone | string | number | null> | null;
}

export interface TimingPayload {
  upload_ms?: number | null;
  tryon_ms?: number | null;
  poll_total_ms?: number | null;
  end_to_end_ms?: number | null;
}

export interface TryonStatusResponse extends TimingPayload {
  tryon_id: string;
  status: TryonStatus;
  result_url?: string | null;
  fit?: FitPayload | null;
  created_at: string;
  completed_at?: string | null;
  provider_submission_state?: ProviderSubmissionState | null;
  provider_job_confirmed?: boolean | null;
  last_error_code?: string | null;
  selected_size?: string | null;
}

export type ApiErrorCode =
  | "validation"
  | "provider_busy"
  | "timeout"
  | "submission_unknown"
  | "general";

export interface ApiError {
  error: string;
  code: ApiErrorCode | string;
  status?: number;
  backendCode?: string;
}

/** @deprecated Legacy POST /session request retained during the B1 migration. */
export interface LegacySessionCreateRequest {
  person_image_base64: string;
}

/** @deprecated Legacy POST /tryon request retained during the B1 migration. */
export interface TryOnCreateRequest {
  session_id: string;
  garment_id: string;
}

/** @deprecated Legacy POST /tryon response retained during the B1 migration. */
export interface TryOnCreateResponse {
  status: "processing";
}

/** @deprecated Legacy GET /tryon/{session_id}/status response retained during the B1 migration. */
export interface TryOnStatusResponse {
  status: "processing" | "done" | "failed";
  result_url?: string | null;
  fit_score?: number | null;
}
