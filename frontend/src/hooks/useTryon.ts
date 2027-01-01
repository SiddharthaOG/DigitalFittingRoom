import { useEffect, useRef, useState } from "react";
import { createDemoTryon, createSession, createTryon, fetchGarments, getTryon, uploadSessionGarment } from "../lib/api";
import type {
  ApiError,
  ApiErrorCode,
  CustomGarmentUploadInput,
  FitPayload,
  Garment,
  ProviderSubmissionState,
  TimingPayload,
  TryonStage,
  TryonStatus,
} from "../types/api";

const POLL_INTERVAL_MS = 2_500;
const POLL_TIMEOUT_MS = 180_000;

export type TryonFlowStatus =
  | "idle"
  | "uploading"
  | "processing"
  | "submission_unknown"
  | "done"
  | "error";

export interface StartTryonInput {
  imageBase64: string;
  garment?: Garment | null;
  customGarment?: CustomGarmentUploadInput | null;
  selectedSize: string;
  consent: true;
  fileName?: string;
}

interface TryonAttempt extends StartTryonInput {
  idempotencyKey: string;
  sessionId: string | null;
  sessionGarmentId: string | null;
  sessionGarmentTitle: string | null;
  tryonId: string | null;
  submissionSent: boolean;
}

export interface TryonFlowState {
  status: TryonFlowStatus;
  stage: TryonStage;
  fileName: string | null;
  resultUrl: string | null;
  /** @deprecated Read fit.overall_score instead. */
  fitScore: number | null;
  fit: FitPayload | null;
  timing: TimingPayload | null;
  sessionId: string | null;
  tryonId: string | null;
  selectedSize: string | null;
  error: string | null;
  errorCode: ApiErrorCode | "demo_unavailable" | null;
  providerSubmissionState: ProviderSubmissionState | null;
  providerJobConfirmed: boolean | null;
  lastErrorCode: string | null;
  idempotencyKey: string | null;
}

const INITIAL_STATE: TryonFlowState = {
  status: "idle",
  stage: "idle",
  fileName: null,
  resultUrl: null,
  fitScore: null,
  fit: null,
  timing: null,
  sessionId: null,
  tryonId: null,
  selectedSize: null,
  error: null,
  errorCode: null,
  providerSubmissionState: null,
  providerJobConfirmed: null,
  lastErrorCode: null,
  idempotencyKey: null,
};

function isApiError(error: unknown): error is ApiError {
  return typeof error === "object" && error !== null && "error" in error && "code" in error;
}

function isCompletedStatus(status: TryonStatus): boolean {
  return status === "completed" || status === "done";
}

function isTimedOutStatus(status: TryonStatus): boolean {
  return status === "timed_out" || status === "timeout";
}

function isUnknownSubmissionStatus(
  status: string,
  submissionState?: ProviderSubmissionState | null,
  jobConfirmed?: boolean | null,
): boolean {
  return status === "submission_unknown" || (submissionState === "unknown" && jobConfirmed !== true);
}

function isRetryablePollError(error: unknown): boolean {
  if (!isApiError(error)) return true;
  if (error.status === undefined) return true;
  return error.status === 408 || error.status === 429 || error.status >= 500;
}

function normalizeError(error: unknown): Pick<TryonFlowState, "error" | "errorCode" | "lastErrorCode"> {
  if (isApiError(error)) {
    const allowed: ApiErrorCode[] = ["validation", "provider_busy", "timeout", "submission_unknown", "general"];
    const code: ApiErrorCode = allowed.includes(error.code as ApiErrorCode)
      ? error.code as ApiErrorCode
      : "general";
    return {
      error: error.error,
      errorCode: code,
      lastErrorCode: error.backendCode ?? null,
    };
  }
  return {
    error: error instanceof Error ? error.message : "The fitting request could not be completed.",
    errorCode: "general",
    lastErrorCode: null,
  };
}

function isUncertainSubmissionError(error: unknown): boolean {
  if (!isApiError(error)) return true;
  if (error.code === "submission_unknown" || error.code === "timeout") return true;
  if (error.backendCode === "PROVIDER_PERSISTENCE_FAILED" || error.backendCode === "PROVIDER_OUTCOME_UNKNOWN") {
    return true;
  }
  if (error.code === "validation" || error.code === "provider_busy") return false;
  if (error.status !== undefined && error.status < 500) return false;
  return true;
}

function extractTiming(result: {
  upload_ms?: number | null;
  tryon_ms?: number | null;
  poll_total_ms?: number | null;
  end_to_end_ms?: number | null;
}): TimingPayload | null {
  return [result.upload_ms, result.tryon_ms, result.poll_total_ms, result.end_to_end_ms].some(
    (value) => typeof value === "number",
  )
    ? {
        upload_ms: result.upload_ms,
        tryon_ms: result.tryon_ms,
        poll_total_ms: result.poll_total_ms,
        end_to_end_ms: result.end_to_end_ms,
      }
    : null;
}

export function useTryon(onReveal?: () => void): ReturnType<typeof useTryonImplementation>;
/** @deprecated Pass only onReveal; choose garments from the fetched catalogue. */
export function useTryon(garmentId: string, onReveal?: () => void): ReturnType<typeof useTryonImplementation>;
export function useTryon(garmentIdOrOnReveal?: string | (() => void), onReveal?: () => void) {
  const reveal = typeof garmentIdOrOnReveal === "function" ? garmentIdOrOnReveal : onReveal;
  return useTryonImplementation(reveal);
}

function useTryonImplementation(onReveal?: () => void) {
  const [state, setState] = useState<TryonFlowState>(INITIAL_STATE);
  const [garments, setGarments] = useState<Garment[]>([]);
  const [garmentsLoading, setGarmentsLoading] = useState(true);
  const [garmentsError, setGarmentsError] = useState<string | null>(null);
  const operationRef = useRef(0);
  const pollTimerRef = useRef<number | null>(null);
  const pollTimeoutRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastAttemptRef = useRef<TryonAttempt | null>(null);
  const lastModeRef = useRef<"manual" | "demo" | null>(null);
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;

  const clearPollTimers = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (pollTimeoutRef.current !== null) {
      window.clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchGarments(controller.signal)
      .then((items) => { setGarments(items); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setGarmentsError(normalizeError(error).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setGarmentsLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => () => {
    operationRef.current += 1;
    abortRef.current?.abort();
    clearPollTimers();
  }, []);

  const beginPolling = (
    operation: number,
    controller: AbortController,
    tryonId: string,
    meta: {
      fileName: string | null;
      selectedSize: string;
      sessionId: string;
      idempotencyKey: string | null;
    },
  ) => {
    pollTimeoutRef.current = window.setTimeout(() => {
      if (operationRef.current !== operation) return;
      clearPollTimers();
      controller.abort();
      operationRef.current += 1;
      // Never auto-retry on poll timeout — the provider job may still be running.
      setState((current) => ({
        ...current,
        status: "error",
        stage: "timed_out",
        error: "The fitting service took too long to respond.",
        errorCode: "timeout",
      }));
    }, POLL_TIMEOUT_MS);

    let consecutivePollFailures = 0;
    const poll = async () => {
      if (operationRef.current !== operation) return;
      try {
        const result = await getTryon(tryonId, controller.signal);
        if (operationRef.current !== operation) return;
        consecutivePollFailures = 0;

        if (isUnknownSubmissionStatus(result.status, result.provider_submission_state, result.provider_job_confirmed)) {
          clearPollTimers();
          setState((current) => ({
            ...current,
            status: "submission_unknown",
            stage: "submission_unknown",
            providerSubmissionState: result.provider_submission_state ?? "unknown",
            providerJobConfirmed: false,
            lastErrorCode: result.last_error_code ?? current.lastErrorCode ?? "PROVIDER_OUTCOME_UNKNOWN",
            error: "The fitting submission could not be confirmed yet. Do not submit a new fitting until its status is resolved.",
            errorCode: "submission_unknown",
          }));
          return;
        }

        if (isCompletedStatus(result.status)) {
          clearPollTimers();
          setState({
            status: "done",
            stage: "completed",
            fileName: meta.fileName,
            resultUrl: result.result_url ?? null,
            fitScore: result.fit?.overall_score ?? null,
            fit: result.fit ?? null,
            timing: extractTiming(result),
            sessionId: meta.sessionId,
            tryonId,
            selectedSize: meta.selectedSize,
            error: null,
            errorCode: null,
            providerSubmissionState: result.provider_submission_state ?? "submitted",
            providerJobConfirmed: result.provider_job_confirmed ?? true,
            lastErrorCode: null,
            idempotencyKey: meta.idempotencyKey,
          });
          onRevealRef.current?.();
          return;
        }
        if (isTimedOutStatus(result.status)) {
          clearPollTimers();
          setState((current) => ({
            ...current,
            status: "error",
            stage: "timed_out",
            providerSubmissionState: result.provider_submission_state ?? current.providerSubmissionState,
            providerJobConfirmed: result.provider_job_confirmed ?? current.providerJobConfirmed,
            lastErrorCode: result.last_error_code ?? null,
            error: "The fitting service took too long to respond.",
            errorCode: "timeout",
          }));
          return;
        }
        if (["error", "failed", "expired"].includes(result.status)) {
          clearPollTimers();
          setState((current) => ({
            ...current,
            status: "error",
            stage: "failed",
            providerSubmissionState: result.provider_submission_state ?? "failed",
            providerJobConfirmed: result.provider_job_confirmed ?? current.providerJobConfirmed,
            lastErrorCode: result.last_error_code ?? null,
            error: result.status === "expired"
              ? "The fitting session expired before completion."
              : "The fitting service could not create this look.",
            errorCode: result.status === "expired" ? "validation" : "general",
          }));
          return;
        }

        setState((current) => ({
          ...current,
          status: "processing",
          stage: "processing",
          providerSubmissionState: result.provider_submission_state ?? current.providerSubmissionState,
          providerJobConfirmed: result.provider_job_confirmed ?? current.providerJobConfirmed,
          lastErrorCode: result.last_error_code ?? null,
          error: null,
          errorCode: null,
        }));
        pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
      } catch (error) {
        if (operationRef.current !== operation || controller.signal.aborted) return;
        if (isRetryablePollError(error)) {
          const retryDelay = Math.min(10_000, POLL_INTERVAL_MS * 2 ** Math.min(consecutivePollFailures, 2));
          consecutivePollFailures += 1;
          const normalized = normalizeError(error);
          setState((current) => ({
            ...current,
            status: "processing",
            stage: "processing",
            error: "Connection interrupted. Checking the existing fitting status again…",
            errorCode: null,
            lastErrorCode: normalized.lastErrorCode ?? current.lastErrorCode,
          }));
          // Retry only GET /tryons. Never repeat the provider submission POST here.
          pollTimerRef.current = window.setTimeout(poll, retryDelay);
          return;
        }
        clearPollTimers();
        const normalized = normalizeError(error);
        setState((current) => ({
          ...current,
          status: "error",
          stage: normalized.errorCode === "timeout" ? "timed_out" : "failed",
          ...normalized,
        }));
      }
    };

    pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
  };

  const executeAttempt = async (attempt: TryonAttempt, reuseExistingSession = false) => {
    const operation = operationRef.current + 1;
    operationRef.current = operation;
    clearPollTimers();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState({
      ...INITIAL_STATE,
      status: "uploading",
      stage: reuseExistingSession ? "preparing_submission" : "uploading_person",
      fileName: attempt.fileName ?? null,
      selectedSize: attempt.selectedSize,
      sessionId: reuseExistingSession ? attempt.sessionId : null,
      tryonId: reuseExistingSession ? attempt.tryonId : null,
      idempotencyKey: attempt.idempotencyKey,
    });

    try {
      let sessionId = attempt.sessionId;
      if (!reuseExistingSession || !sessionId) {
        const session = await createSession({
          person_image_base64: attempt.imageBase64,
          consent: true,
        }, controller.signal);
        if (operationRef.current !== operation) return;
        sessionId = session.session_id;
        attempt.sessionId = sessionId;
        setState((current) => ({ ...current, stage: "preparing_submission", sessionId }));
      }
      if (!sessionId) throw { error: "The fitting session is unavailable.", code: "validation" } satisfies ApiError;

      let sessionGarmentId = attempt.sessionGarmentId;
      let sessionGarmentTitle = attempt.sessionGarmentTitle;
      if (attempt.customGarment && !sessionGarmentId) {
        setState((current) => ({ ...current, stage: "preparing_submission", sessionId }));
        const uploaded = await uploadSessionGarment(sessionId, attempt.customGarment, controller.signal);
        if (operationRef.current !== operation) return;
        sessionGarmentId = uploaded.session_garment_id;
        sessionGarmentTitle = uploaded.title;
        attempt.sessionGarmentId = sessionGarmentId;
        attempt.sessionGarmentTitle = sessionGarmentTitle;
      }

      setState((current) => ({ ...current, stage: "submitting_provider", sessionId }));
      attempt.submissionSent = true;
      const tryon = await createTryon(
        sessionGarmentId
          ? {
              session_id: sessionId,
              session_garment_id: sessionGarmentId,
              selected_size: attempt.selectedSize,
              garment_title: sessionGarmentTitle ?? attempt.customGarment?.title,
              consent: true,
              idempotency_key: attempt.idempotencyKey,
            }
          : {
              session_id: sessionId,
              garment_id: attempt.garment?.garment_id ?? "",
              selected_size: attempt.selectedSize,
              garment_title: attempt.garment?.title ?? "",
              consent: true,
              idempotency_key: attempt.idempotencyKey,
            },
        controller.signal,
      );
      if (operationRef.current !== operation) return;
      attempt.tryonId = tryon.tryon_id;

      if (isUnknownSubmissionStatus(tryon.provider_status, tryon.provider_submission_state, tryon.provider_job_confirmed)) {
        clearPollTimers();
        setState((current) => ({
          ...current,
          status: "submission_unknown",
          stage: "submission_unknown",
          tryonId: tryon.tryon_id,
          providerSubmissionState: tryon.provider_submission_state ?? "unknown",
          providerJobConfirmed: false,
          lastErrorCode: tryon.last_error_code ?? "PROVIDER_OUTCOME_UNKNOWN",
          error: "The fitting submission could not be confirmed yet. Do not submit a new fitting until its status is checked.",
          errorCode: "submission_unknown",
        }));
        return;
      }

      const confirmed = tryon.provider_job_confirmed === true || tryon.provider_status === "processing";
      setState((current) => ({
        ...current,
        status: "processing",
        stage: confirmed ? "provider_confirmed" : "processing",
        tryonId: tryon.tryon_id,
        providerSubmissionState: tryon.provider_submission_state ?? null,
        providerJobConfirmed: tryon.provider_job_confirmed ?? null,
        lastErrorCode: tryon.last_error_code ?? null,
      }));

      beginPolling(operation, controller, tryon.tryon_id, {
        fileName: attempt.fileName ?? null,
        selectedSize: attempt.selectedSize,
        sessionId,
        idempotencyKey: attempt.idempotencyKey,
      });
    } catch (error) {
      if (operationRef.current !== operation || controller.signal.aborted) return;
      clearPollTimers();
      const normalized = normalizeError(error);
      // Do not automatically resubmit POST /tryons when outcome may be uncertain.
      if (attempt.submissionSent && isUncertainSubmissionError(error)) {
        setState((current) => ({
          ...current,
          status: "submission_unknown",
          stage: "submission_unknown",
          providerSubmissionState: "unknown",
          providerJobConfirmed: false,
          lastErrorCode: normalized.lastErrorCode ?? "PROVIDER_OUTCOME_UNKNOWN",
          error: normalized.lastErrorCode === "PROVIDER_PERSISTENCE_FAILED"
            ? "The provider accepted this fitting, but saving its status failed. Do not submit a new fitting."
            : "The fitting submission outcome could not be confirmed. Check status or retry with the same key instead of creating a duplicate.",
          errorCode: "submission_unknown",
        }));
        return;
      }
      setState((current) => ({
        ...current,
        status: "error",
        stage: normalized.errorCode === "timeout" ? "timed_out" : "failed",
        ...normalized,
      }));
    }
  };

  const startTryon = async (input: StartTryonInput | File) => {
    const hasCatalogueGarment = !(input instanceof File) && Boolean(input.garment?.garment_id);
    const hasCustomGarment = !(input instanceof File) && Boolean(input.customGarment);
    if (!(input instanceof File) && input.consent === true && (hasCatalogueGarment !== hasCustomGarment)) {
      lastModeRef.current = "manual";
      const attempt: TryonAttempt = {
        ...input,
        idempotencyKey: crypto.randomUUID(),
        sessionId: null,
        sessionGarmentId: null,
        sessionGarmentTitle: null,
        tryonId: null,
        submissionSent: false,
      };
      lastAttemptRef.current = attempt;
      await executeAttempt(attempt, false);
      return;
    }

    lastModeRef.current = null;
    lastAttemptRef.current = null;
    setState({
      ...INITIAL_STATE,
      status: "error",
      stage: "failed",
      error: input instanceof File
        ? "Consent and a garment are required before starting a try-on."
        : "Choose a garment and consent before starting a try-on.",
      errorCode: "validation",
    });
  };

  const startDemoTryon = async () => {
    lastModeRef.current = "demo";
    lastAttemptRef.current = null;
    const operation = operationRef.current + 1;
    operationRef.current = operation;
    clearPollTimers();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const fileName = "Bundled demo person";
    const selectedSize = "S";

    setState({
      ...INITIAL_STATE,
      status: "uploading",
      stage: "submitting_provider",
      fileName,
      selectedSize,
    });

    try {
      const demo = await createDemoTryon(controller.signal);
      if (operationRef.current !== operation) return;
      setState((current) => ({
        ...current,
        status: "processing",
        stage: "processing",
        sessionId: demo.session_id,
        tryonId: demo.tryon_id,
      }));

      beginPolling(operation, controller, demo.tryon_id, {
        fileName,
        selectedSize,
        sessionId: demo.session_id,
        idempotencyKey: null,
      });
    } catch (error) {
      if (operationRef.current !== operation || controller.signal.aborted) return;
      clearPollTimers();
      if (isApiError(error) && error.status === 404) {
        setState((current) => ({
          ...current,
          status: "error",
          stage: "failed",
          error: "Demo unavailable — use manual upload",
          errorCode: "demo_unavailable",
        }));
        return;
      }
      const normalized = normalizeError(error);
      setState((current) => ({
        ...current,
        status: "error",
        stage: normalized.errorCode === "timeout" ? "timed_out" : "failed",
        ...normalized,
      }));
    }
  };

  /** Poll the existing try-on job status without submitting a new POST /tryons request. */
  const checkTryonStatus = async () => {
    const tryonId = state.tryonId ?? lastAttemptRef.current?.tryonId;
    const sessionId = state.sessionId ?? lastAttemptRef.current?.sessionId;
    if (!tryonId || !sessionId) return;
    const operation = operationRef.current + 1;
    operationRef.current = operation;
    clearPollTimers();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await getTryon(tryonId, controller.signal);
      if (operationRef.current !== operation) return;
      if (isUnknownSubmissionStatus(result.status, result.provider_submission_state, result.provider_job_confirmed)) {
        setState((current) => ({
          ...current,
          status: "submission_unknown",
          stage: "submission_unknown",
          providerSubmissionState: result.provider_submission_state ?? "unknown",
          providerJobConfirmed: false,
          lastErrorCode: result.last_error_code ?? current.lastErrorCode ?? "PROVIDER_OUTCOME_UNKNOWN",
          error: "The fitting submission is still unconfirmed. Do not submit a new fitting yet.",
          errorCode: "submission_unknown",
        }));
        return;
      }
      if (isCompletedStatus(result.status)) {
        setState((current) => ({
          ...current,
          status: "done",
          stage: "completed",
          resultUrl: result.result_url ?? null,
          fitScore: result.fit?.overall_score ?? null,
          fit: result.fit ?? null,
          timing: extractTiming(result),
          providerSubmissionState: result.provider_submission_state ?? "submitted",
          providerJobConfirmed: result.provider_job_confirmed ?? true,
          lastErrorCode: null,
          error: null,
          errorCode: null,
        }));
        onRevealRef.current?.();
        return;
      }
      if (isTimedOutStatus(result.status)) {
        setState((current) => ({
          ...current,
          status: "error",
          stage: "timed_out",
          error: "The fitting service took too long to respond.",
          errorCode: "timeout",
        }));
        return;
      }
      if (["error", "failed", "expired"].includes(result.status)) {
        setState((current) => ({
          ...current,
          status: "error",
          stage: "failed",
          providerSubmissionState: result.provider_submission_state ?? "failed",
          lastErrorCode: result.last_error_code ?? null,
          error: "The fitting service could not create this look.",
          errorCode: "general",
        }));
        return;
      }
      setState((current) => ({
        ...current,
        status: "processing",
        stage: "processing",
        providerSubmissionState: result.provider_submission_state ?? current.providerSubmissionState,
        providerJobConfirmed: result.provider_job_confirmed ?? current.providerJobConfirmed,
        lastErrorCode: result.last_error_code ?? null,
        error: null,
        errorCode: null,
      }));
      beginPolling(operation, controller, tryonId, {
        fileName: state.fileName,
        selectedSize: state.selectedSize ?? "",
        sessionId,
        idempotencyKey: state.idempotencyKey,
      });
    } catch (error) {
      if (operationRef.current !== operation || controller.signal.aborted) return;
      const normalized = normalizeError(error);
      setState((current) => ({
        ...current,
        status: "submission_unknown",
        stage: "submission_unknown",
        error: normalized.error,
        errorCode: "submission_unknown",
      }));
    }
  };

  /** Explicitly replay the same session + Idempotency-Key (never mints a new key). */
  const retrySameKey = async () => {
    const previous = lastAttemptRef.current;
    if (!previous || !previous.sessionId) return;
    await executeAttempt(previous, true);
  };

  const newAttempt = async () => {
    if (lastModeRef.current === "demo") {
      await startDemoTryon();
      return;
    }

    const previous = lastAttemptRef.current;
    if (!previous) return;
    await startTryon({
      imageBase64: previous.imageBase64,
      garment: previous.garment,
      customGarment: previous.customGarment,
      selectedSize: previous.selectedSize,
      consent: true,
      fileName: previous.fileName,
    });
  };

  // A user retry on a confirmed failure/validation error creates a fresh attempt;
  // uncertain submissions should use checkTryonStatus or retrySameKey instead.
  const retry = async () => {
    await newAttempt();
  };

  const resetTryon = () => {
    operationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    clearPollTimers();
    lastAttemptRef.current = null;
    lastModeRef.current = null;
    setState(INITIAL_STATE);
  };

  return {
    ...state,
    garments,
    garmentsLoading,
    garmentsError,
    startTryon,
    startDemoTryon,
    checkTryonStatus,
    retrySameKey,
    retry,
    newAttempt,
    resetTryon,
  };
}
