import { useEffect, useRef, useState } from "react";
import { createDemoTryon, createSession, createTryon, fetchGarments, getTryon } from "../lib/api";
import type { ApiError, ApiErrorCode, FitPayload, Garment, TimingPayload, TryonStatus } from "../types/api";

const POLL_INTERVAL_MS = 2_500;
const POLL_TIMEOUT_MS = 180_000;

export type TryonFlowStatus = "idle" | "uploading" | "processing" | "done" | "error";

export interface StartTryonInput {
  imageBase64: string;
  garment: Garment;
  selectedSize: string;
  consent: true;
  fileName?: string;
}

interface TryonAttempt extends StartTryonInput {
  idempotencyKey: string;
  sessionId: string | null;
  autoRetried: boolean;
}

export interface TryonFlowState {
  status: TryonFlowStatus;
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
}

const INITIAL_STATE: TryonFlowState = {
  status: "idle",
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

function normalizeError(error: unknown): Pick<TryonFlowState, "error" | "errorCode"> {
  if (isApiError(error)) {
    const code: ApiErrorCode = ["validation", "provider_busy", "timeout", "general"].includes(error.code)
      ? error.code as ApiErrorCode
      : "general";
    return { error: error.error, errorCode: code };
  }
  return {
    error: error instanceof Error ? error.message : "The fitting request could not be completed.",
    errorCode: "general",
  };
}

function canAutoRetry(error: unknown, attempt: TryonAttempt): boolean {
  if (attempt.autoRetried || !attempt.sessionId || !isApiError(error)) return false;
  if (error.code === "timeout") return true;
  if (error.code !== "general") return false;
  return error.status === undefined || error.status >= 500;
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

  const executeAttempt = async (attempt: TryonAttempt, autoRetry = false) => {
    const operation = operationRef.current + 1;
    operationRef.current = operation;
    clearPollTimers();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState({
      ...INITIAL_STATE,
      status: "uploading",
      fileName: attempt.fileName ?? null,
      selectedSize: attempt.selectedSize,
      sessionId: autoRetry ? attempt.sessionId : null,
    });

    try {
      let sessionId = attempt.sessionId;
      if (!autoRetry) {
        const session = await createSession({
          person_image_base64: attempt.imageBase64,
          consent: true,
        }, controller.signal);
        if (operationRef.current !== operation) return;
        sessionId = session.session_id;
        attempt.sessionId = sessionId;
        setState((current) => ({ ...current, sessionId }));
      }
      if (!sessionId) throw { error: "The fitting session is unavailable.", code: "validation" } satisfies ApiError;

      const tryon = await createTryon({
        session_id: sessionId,
        garment_id: attempt.garment.garment_id,
        garment_title: attempt.garment.title,
        consent: true,
        idempotency_key: attempt.idempotencyKey,
      }, controller.signal);
      if (operationRef.current !== operation) return;
      setState((current) => ({ ...current, status: "processing", tryonId: tryon.tryon_id }));

      pollTimeoutRef.current = window.setTimeout(() => {
        if (operationRef.current !== operation) return;
        clearPollTimers();
        controller.abort();
        const timeoutError = { error: "The fitting service took too long to respond.", code: "timeout" } satisfies ApiError;
        if (canAutoRetry(timeoutError, attempt)) {
          attempt.autoRetried = true;
          void executeAttempt(attempt, true);
          return;
        }
        operationRef.current += 1;
        setState((current) => ({ ...current, status: "error", ...normalizeError(timeoutError) }));
      }, POLL_TIMEOUT_MS);

      const poll = async () => {
        if (operationRef.current !== operation) return;
        try {
          const result = await getTryon(tryon.tryon_id, controller.signal);
          if (operationRef.current !== operation) return;

          if (isCompletedStatus(result.status)) {
            clearPollTimers();
            setState({
              status: "done",
              fileName: attempt.fileName ?? null,
              resultUrl: result.result_url ?? null,
              fitScore: result.fit?.overall_score ?? null,
              fit: result.fit ?? null,
              timing: [result.upload_ms, result.tryon_ms, result.poll_total_ms, result.end_to_end_ms].some((value) => typeof value === "number")
                ? {
                    upload_ms: result.upload_ms,
                    tryon_ms: result.tryon_ms,
                    poll_total_ms: result.poll_total_ms,
                    end_to_end_ms: result.end_to_end_ms,
                  }
                : null,
              sessionId,
              tryonId: tryon.tryon_id,
              selectedSize: attempt.selectedSize,
              error: null,
              errorCode: null,
            });
            onRevealRef.current?.();
            return;
          }
          if (isTimedOutStatus(result.status)) {
            throw { error: "The fitting service took too long to respond.", code: "timeout" } satisfies ApiError;
          }
          if (["error", "failed", "expired"].includes(result.status)) {
            clearPollTimers();
            setState((current) => ({
              ...current,
              status: "error",
              error: result.status === "expired" ? "The fitting session expired before completion." : "The fitting service could not create this look.",
              errorCode: result.status === "expired" ? "validation" : "general",
            }));
            return;
          }

          setState((current) => ({ ...current, status: "processing" }));
          pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
        } catch (error) {
          if (operationRef.current !== operation || controller.signal.aborted) return;
          clearPollTimers();
          if (canAutoRetry(error, attempt)) {
            attempt.autoRetried = true;
            await executeAttempt(attempt, true);
            return;
          }
          setState((current) => ({ ...current, status: "error", ...normalizeError(error) }));
        }
      };

      pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
    } catch (error) {
      if (operationRef.current !== operation || controller.signal.aborted) return;
      clearPollTimers();
      if (canAutoRetry(error, attempt)) {
        attempt.autoRetried = true;
        await executeAttempt(attempt, true);
        return;
      }
      setState((current) => ({ ...current, status: "error", ...normalizeError(error) }));
    }
  };

  const startTryon = async (input: StartTryonInput | File) => {
    if (!(input instanceof File) && input.consent === true && input.garment?.garment_id) {
      lastModeRef.current = "manual";
      lastAttemptRef.current = null;
      const attempt = { ...input, idempotencyKey: crypto.randomUUID(), sessionId: null, autoRetried: false };
      lastAttemptRef.current = attempt;
      await executeAttempt(attempt);
      return;
    }

    lastModeRef.current = null;
    lastAttemptRef.current = null;
    setState({
      ...INITIAL_STATE,
      status: "error",
      error: input instanceof File ? "Consent and a garment are required before starting a try-on." : "Choose a garment and consent before starting a try-on.",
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
      fileName,
      selectedSize,
    });

    try {
      const demo = await createDemoTryon(controller.signal);
      if (operationRef.current !== operation) return;
      setState((current) => ({
        ...current,
        status: "processing",
        sessionId: demo.session_id,
        tryonId: demo.tryon_id,
      }));

      pollTimeoutRef.current = window.setTimeout(() => {
        if (operationRef.current !== operation) return;
        clearPollTimers();
        controller.abort();
        operationRef.current += 1;
        setState((current) => ({
          ...current,
          status: "error",
          error: "The fitting service took too long to respond.",
          errorCode: "timeout",
        }));
      }, POLL_TIMEOUT_MS);

      const poll = async () => {
        if (operationRef.current !== operation) return;
        try {
          const result = await getTryon(demo.tryon_id, controller.signal);
          if (operationRef.current !== operation) return;

          if (isCompletedStatus(result.status)) {
            clearPollTimers();
            setState({
              status: "done",
              fileName,
              resultUrl: result.result_url ?? null,
              fitScore: result.fit?.overall_score ?? null,
              fit: result.fit ?? null,
              timing: [result.upload_ms, result.tryon_ms, result.poll_total_ms, result.end_to_end_ms].some((value) => typeof value === "number")
                ? {
                    upload_ms: result.upload_ms,
                    tryon_ms: result.tryon_ms,
                    poll_total_ms: result.poll_total_ms,
                    end_to_end_ms: result.end_to_end_ms,
                  }
                : null,
              sessionId: demo.session_id,
              tryonId: demo.tryon_id,
              selectedSize,
              error: null,
              errorCode: null,
            });
            onRevealRef.current?.();
            return;
          }
          if (isTimedOutStatus(result.status)) {
            throw { error: "The fitting service took too long to respond.", code: "timeout" } satisfies ApiError;
          }
          if (["error", "failed", "expired"].includes(result.status)) {
            clearPollTimers();
            setState((current) => ({
              ...current,
              status: "error",
              error: result.status === "expired" ? "The fitting session expired before completion." : "The fitting service could not create this look.",
              errorCode: result.status === "expired" ? "validation" : "general",
            }));
            return;
          }

          setState((current) => ({ ...current, status: "processing" }));
          pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
        } catch (error) {
          if (operationRef.current !== operation || controller.signal.aborted) return;
          clearPollTimers();
          setState((current) => ({ ...current, status: "error", ...normalizeError(error) }));
        }
      };

      pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
    } catch (error) {
      if (operationRef.current !== operation || controller.signal.aborted) return;
      clearPollTimers();
      if (isApiError(error) && error.status === 404) {
        setState((current) => ({
          ...current,
          status: "error",
          error: "Demo unavailable — use manual upload",
          errorCode: "demo_unavailable",
        }));
        return;
      }
      setState((current) => ({ ...current, status: "error", ...normalizeError(error) }));
    }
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
      selectedSize: previous.selectedSize,
      consent: true,
      fileName: previous.fileName,
    });
  };

  // A user retry is a fresh attempt with a new idempotency key/session; demo retries
  // re-enter the server-owned, pre-consented demo route instead of silently no-oping.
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

  return { ...state, garments, garmentsLoading, garmentsError, startTryon, startDemoTryon, retry, newAttempt, resetTryon };
}
