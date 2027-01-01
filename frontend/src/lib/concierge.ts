import type { FitPayload } from "../types/api";

export const CONCIERGE_DISCLAIMER =
  "Reference information only; not a fit recommendation or a guaranteed measurement.";

export type ConciergeFitContext = FitPayload;

export interface ConciergeAskRequest {
  question: string;
  garment_id?: string;
  garment_title?: string;
  style_tag?: string;
  available_sizes?: string[];
  selected_size: string;
  /** Kept for local presentation context; never sent as trusted fit data. */
  fit: ConciergeFitContext;
}

export interface ConciergeSuggestedAction {
  type: "try_size" | "try_garment" | "explain";
  value?: string;
}

export interface ConciergeAskResponse {
  answer: string;
  suggested_action?: ConciergeSuggestedAction;
  disclaimer: string;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/+$/, "");
const LIVE_CONCIERGE_ENABLED = import.meta.env.VITE_CONCIERGE_LIVE !== "false";

function abortError() {
  return new DOMException("The concierge request was cancelled.", "AbortError");
}

function wait(duration: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timeout = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, duration);
    const onAbort = () => {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function placeholderResponse(payload: ConciergeAskRequest): ConciergeAskResponse {
  const question = payload.question.toLowerCase();
  const title = payload.garment_title?.trim() || "the selected garment";
  const sizes = payload.available_sizes ?? [];
  const selectedSize = payload.selected_size && sizes.includes(payload.selected_size)
    ? payload.selected_size
    : null;

  if (question.includes("score") || question.includes("fit") || question.includes("why")) {
    return {
      answer: "A verified fit score or recommended size is not available yet. DigitalFittingRoom reports insufficient data until verified body measurements and verified manufacturer garment measurements are available.",
      suggested_action: { type: "explain" },
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  if (question.includes("size") || question.includes("another")) {
    if (sizes.length === 0) {
      return {
        answer: `No size options are recorded for ${title}. Choose a catalogue garment with listed sizes or add sizes to the custom garment details.`,
        suggested_action: { type: "explain" },
        disclaimer: CONCIERGE_DISCLAIMER,
      };
    }
    return {
      answer: `${title} lists these sizes: ${sizes.join(", ")}. ${selectedSize ? `The current selection is size ${selectedSize}. ` : ""}These are available options, not a fit recommendation.`,
      suggested_action: { type: "explain" },
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  if (question.includes("fabric") || question.includes("material") || question.includes("cotton")) {
    return {
      answer: `The available information for ${title} does not verify its fabric composition. I can't identify the material from the digital garment preview alone.`,
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  if (question.includes("style") || question.includes("category")) {
    return {
      answer: payload.style_tag
        ? `${title} is labelled with the style tag “${payload.style_tag}”.`
        : `No style or category details are recorded for ${title}.`,
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  return {
    answer: `I can explain ${title}, its available sizes, reference measurements, and why a fit assessment may be unavailable. I won't infer material or recommend a size without verified measurements.`,
    suggested_action: { type: "explain" },
    disclaimer: CONCIERGE_DISCLAIMER,
  };
}

async function postConciergeQuestion(payload: ConciergeAskRequest, signal?: AbortSignal): Promise<ConciergeAskResponse | null> {
  const response = await fetch(`${API_BASE_URL}/concierge/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question: payload.question,
      garment_id: payload.garment_id || undefined,
      garment_title: payload.garment_title || undefined,
      style_tag: payload.style_tag || undefined,
      available_sizes: payload.available_sizes ?? [],
      selected_size: payload.selected_size || undefined,
    }),
    signal,
  });

  if (response.status === 404 || response.status === 405) return null;
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { detail?: string; error?: string } | null;
    throw new Error(detail?.detail || detail?.error || `The concierge service returned ${response.status}.`);
  }
  return response.json() as Promise<ConciergeAskResponse>;
}

export async function askFitConcierge(payload: ConciergeAskRequest, signal?: AbortSignal): Promise<ConciergeAskResponse> {
  if (!payload.question.trim()) throw new Error("Enter a question for the fit concierge.");

  if (!payload.garment_id && !payload.garment_title?.trim()) {
    return {
      answer: "Select a catalogue garment or enter a custom garment title first. I can then explain its available sizes and reference information.",
      suggested_action: { type: "explain" },
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }

  if (API_BASE_URL && LIVE_CONCIERGE_ENABLED) {
    const liveResponse = await postConciergeQuestion(payload, signal);
    if (liveResponse) return liveResponse;
  }

  await wait(250, signal);
  return placeholderResponse(payload);
}
