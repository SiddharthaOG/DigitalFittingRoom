import { useEffect, useRef, useState } from "react";
import { createSession, createTryon, getTryonStatus } from "../lib/api";

const POLL_INTERVAL_MS = 2_500;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const GARMENT_ID = "garment-001";

export type TryonFlowStatus = "idle" | "uploading" | "processing" | "done" | "error";

export interface TryonFlowState {
  status: TryonFlowStatus;
  fileName: string | null;
  resultUrl: string | null;
  fitScore: number | null;
  error: string | null;
}

const INITIAL_STATE: TryonFlowState = {
  status: "idle",
  fileName: null,
  resultUrl: null,
  fitScore: null,
  error: null,
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("The selected image could not be read."));
        return;
      }
      resolve(reader.result.split(",").pop() || "");
    };
    reader.onerror = () => reject(new Error("The selected image could not be read."));
    reader.readAsDataURL(file);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The fitting request could not be completed.";
}

export function useTryon(onReveal: () => void) {
  const [state, setState] = useState<TryonFlowState>(INITIAL_STATE);
  const operationRef = useRef(0);
  const pollTimerRef = useRef<number | null>(null);
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;

  const clearPollTimer = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => () => {
    operationRef.current += 1;
    if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
  }, []);

  const startTryon = async (file: File) => {
    const operation = operationRef.current + 1;
    operationRef.current = operation;
    clearPollTimer();

    if (!file.type.startsWith("image/")) {
      setState({ ...INITIAL_STATE, status: "error", error: "Choose a valid image file." });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setState({ ...INITIAL_STATE, status: "error", error: "Choose an image smaller than 10 MB." });
      return;
    }

    setState({ ...INITIAL_STATE, status: "uploading", fileName: file.name });

    try {
      const base64 = await fileToBase64(file);
      if (operationRef.current !== operation) return;

      const session = await createSession(base64);
      if (operationRef.current !== operation) return;

      setState((current) => ({ ...current, status: "processing" }));
      await createTryon(session.session_id, GARMENT_ID);
      if (operationRef.current !== operation) return;

      const poll = async () => {
        if (operationRef.current !== operation) return;

        try {
          const result = await getTryonStatus(session.session_id);
          if (operationRef.current !== operation) return;

          if (result.status === "done") {
            setState({
              status: "done",
              fileName: file.name,
              resultUrl: result.result_url ?? null,
              fitScore: result.fit_score ?? null,
              error: null,
            });
            onRevealRef.current();
            return;
          }
          if (result.status === "failed") throw new Error("The fitting service could not create this look.");

          setState((current) => ({ ...current, status: "processing" }));
          pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
        } catch (error) {
          if (operationRef.current !== operation) return;
          setState((current) => ({ ...current, status: "error", error: errorMessage(error) }));
        }
      };

      pollTimerRef.current = window.setTimeout(poll, POLL_INTERVAL_MS);
    } catch (error) {
      if (operationRef.current !== operation) return;
      setState((current) => ({ ...current, status: "error", error: errorMessage(error) }));
    }
  };

  return { ...state, startTryon };
}
