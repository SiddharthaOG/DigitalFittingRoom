export const CONCIERGE_DISCLAIMER = "Estimated fit guidance, not a guaranteed measurement.";

export interface ConciergeFitContext {
  overall_score?: number;
  zones?: Record<string, unknown>;
  recommended_size?: string;
  reason?: string;
}

export interface ConciergeAskRequest {
  question: string;
  garment_id: string;
  selected_size: string;
  fit: ConciergeFitContext;
  session_id?: string;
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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
const LIVE_CONCIERGE_ENABLED = import.meta.env.VITE_CONCIERGE_LIVE === "true";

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
  if (question.includes("score") || question.includes("why")) {
    const score = payload.fit.overall_score;
    return {
      answer: score === undefined
        ? "A fit score has not been generated for this study yet. Add your photo first; the completed preview can then explain the estimate and its fit zones."
        : `The current estimated overall fit score is ${score}%. It is a directional preview based on the available fitting session, rather than a body measurement.`,
      suggested_action: { type: "explain", value: "overall_score" },
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  if (question.includes("size")) {
    const size = payload.fit.recommended_size ?? payload.selected_size;
    return {
      answer: `This study is currently viewing size ${size}. Compare that estimate with your usual size and the garment’s fit notes before choosing another size.`,
      suggested_action: { type: "try_size", value: size },
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  if (question.includes("fabric") || question.includes("material")) {
    return {
      answer: "This is the Everyday Tee digital garment study. Exact fabric composition is not available in this preview; the surface study is illustrative rather than a material specification.",
      disclaimer: CONCIERGE_DISCLAIMER,
    };
  }
  return {
    answer: "I can help explain this garment’s estimated fit, size study, or digital surface. Live garment-specific guidance will become available when the Axial concierge service is connected.",
    suggested_action: { type: "explain" },
    disclaimer: CONCIERGE_DISCLAIMER,
  };
}

async function postConciergeQuestion(payload: ConciergeAskRequest, signal?: AbortSignal): Promise<ConciergeAskResponse | null> {
  const response = await fetch(`${API_BASE_URL}/concierge/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  // The backend contract is being added independently; an absent route keeps
  // this frontend pass useful without treating a placeholder as a live answer.
  if (response.status === 404 || response.status === 405) return null;
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(detail?.detail || `The concierge service returned ${response.status}.`);
  }
  return response.json() as Promise<ConciergeAskResponse>;
}

export async function askFitConcierge(payload: ConciergeAskRequest, signal?: AbortSignal): Promise<ConciergeAskResponse> {
  if (!payload.question.trim()) throw new Error("Enter a question for the fit concierge.");

  if (API_BASE_URL && LIVE_CONCIERGE_ENABLED) {
    const liveResponse = await postConciergeQuestion(payload, signal);
    if (liveResponse) return liveResponse;
  }

  await wait(650, signal);
  return placeholderResponse(payload);
}
