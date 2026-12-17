import { useEffect, useRef, useState } from "react";
import { createSession, createTryon, fetchGarments, getTryon } from "../lib/api";
import type { ApiError, ApiErrorCode, FitPayload, Garment, TimingPayload } from "../types/api";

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
  errorCode: ApiErrorCode | null;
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

  const executeAttempt = async (attempt: TryonAttempt) => {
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
    });

    try {
      const session = await createSession({
        person_image_base64: attempt.imageBase64,
        consent: true,
      }, controller.signal);
      if (operationRef.current !== operation) return;
      setState((current) => ({ ...current, sessionId: session.session_id }));

      const tryon = await createTryon({
        session_id: session.session_id,
        garment_id: attempt.garment.garment_id,
        garment_title: attempt.garment.title,
        consent: true,
        idempotency_key: attempt.idempotencyKey,
      }, controller.signal);
      if (operationRef.current !== operation) return;
      setState((current) => ({ ...current, status: "processing", tryonId: tryon.tryon_id }));

      pollTimeoutRef.current = window.setTimeout(() => {
        if (operationRef.current !== operation) return;
        operationRef.current += 1;
        clearPollTimers();
        controller.abort();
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
          const result = await getTryon(tryon.tryon_id, controller.signal);
          if (operationRef.current !== operation) return;

          if (result.status === "done") {
            clearPollTimers();
            setState({
              status: "done",
              fileName: attempt.fileName ?? null,
              resultUrl: result.result_url ?? null,
              fitScore: result.fit?.overall_score ?? null,
              fit: result.fit ?? null,
              timing: result.timing ?? null,
              sessionId: session.session_id,
              tryonId: tryon.tryon_id,
              selectedSize: attempt.selectedSize,
              error: null,
              errorCode: null,
            });
            onRevealRef.current?.();
            return;
          }
          if (["error", "failed", "timeout"].includes(result.status)) {
            throw {
              error: "The fitting service could not create this look.",
              code: result.status === "timeout" ? "timeout" : "general",
            } satisfies ApiError;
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
      setState((current) => ({ ...current, status: "error", ...normalizeError(error) }));
    }
  };

  const startTryon = async (input: StartTryonInput | File) => {
    if (!(input instanceof File) && input.consent === true && input.garment?.garment_id) {
      const attempt = { ...input, idempotencyKey: crypto.randomUUID() };
      lastAttemptRef.current = attempt;
      await executeAttempt(attempt);
      return;
    }

    setState({
      ...INITIAL_STATE,
      status: "error",
      error: input instanceof File ? "Consent and a garment are required before starting a try-on." : "Choose a garment and consent before starting a try-on.",
      errorCode: "validation",
    });
  };

  const retry = async () => {
    if (lastAttemptRef.current) await executeAttempt(lastAttemptRef.current);
  };

  return { ...state, garments, garmentsLoading, garmentsError, startTryon, retry };
}
