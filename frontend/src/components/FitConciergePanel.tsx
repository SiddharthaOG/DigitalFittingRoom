import { useEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { useReducedMotion } from "../hooks/useReducedMotion";
import {
  askFitConcierge,
  CONCIERGE_DISCLAIMER,
  type ConciergeSuggestedAction,
} from "../lib/concierge";
import { acquireScrollLock } from "../lib/scrollLock";
import type { FitPayload } from "../types/api";
import { ScrambleText } from "./ScrambleText";

const QUICK_REPLIES = ["Why no fit score?", "What sizes are available?", "What fabric is this?"] as const;
const REQUEST_TIMEOUT_MS = 10_000;

type Message = {
  id: number;
  role: "assistant" | "user";
  text: string;
  action?: ConciergeSuggestedAction;
};

export function FitConciergePanel({
  garmentId,
  garmentTitle = "",
  styleTag,
  availableSizes = [],
  fitScore,
  selectedSize = "",
  fit = null,
  onClose,
}: {
  garmentId: string;
  garmentTitle?: string;
  styleTag?: string;
  availableSizes?: string[];
  /** @deprecated Use fit.overall_score. */
  fitScore: number | null;
  selectedSize?: string;
  fit?: FitPayload | null;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const nextIdRef = useRef(2);
  const reducedMotion = useReducedMotion();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([{
    id: 1,
    role: "assistant",
    text: "Welcome to your fitting study. Ask about the selected garment, its listed sizes, reference measurements, or why a verified fit assessment is unavailable.",
  }]);

  useEffect(() => acquireScrollLock(), []);

  useEffect(() => {
    mountedRef.current = true;
    const panel = panelRef.current;
    if (panel && !reducedMotion) {
      gsap.fromTo(panel, { xPercent: 100 }, { xPercent: 0, duration: 0.65, ease: "expo.out" });
    }
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled])"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      mountedRef.current = false;
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", keydown);
      abortRef.current?.abort();
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      if (panel) gsap.killTweensOf(panel);
    };
  }, [onClose, reducedMotion]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTo({ top: thread.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
  }, [busy, messages, reducedMotion]);

  const sendQuestion = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) {
      setError("Enter a question before sending.");
      inputRef.current?.focus();
      return;
    }
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError(null);
    setInput("");
    setMessages((current) => [...current, { id: nextIdRef.current++, role: "user", text: trimmed }]);

    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    timeoutRef.current = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await askFitConcierge({
        question: trimmed,
        garment_id: garmentId || undefined,
        garment_title: garmentTitle || undefined,
        style_tag: styleTag,
        available_sizes: availableSizes,
        selected_size: selectedSize,
        fit: fit ?? { overall_score: fitScore },
      }, controller.signal);
      if (!mountedRef.current) return;
      setMessages((current) => [...current, {
        id: nextIdRef.current++,
        role: "assistant",
        text: response.answer,
        action: response.suggested_action,
      }]);
    } catch (requestError) {
      if (!mountedRef.current) return;
      if (requestError instanceof DOMException && requestError.name === "AbortError") {
        if (timedOut) setError("The concierge took too long to respond. Please try again.");
      } else {
        setError(requestError instanceof Error ? requestError.message : "The concierge is unavailable right now. Please try again.");
      }
    } finally {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      busyRef.current = false;
      abortRef.current = null;
      if (mountedRef.current) setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="concierge-layer">
      <div className="concierge-backdrop" aria-hidden="true" onClick={onClose} />
      <aside ref={panelRef} className="concierge-panel" role="dialog" aria-modal="true" aria-labelledby="concierge-title">
        <header className="concierge-panel__header">
          <div>
            <span><ScrambleText text="AXIAL TECHNOLOGIES" auto /></span>
            <h2 id="concierge-title">FIT CONCIERGE</h2>
          </div>
          <button ref={closeButtonRef} type="button" onClick={onClose} aria-label="Close fit concierge">✕</button>
        </header>

        <div className="concierge-panel__study">
          <span>{garmentTitle || garmentId || "GARMENT"} / SIZE {selectedSize || "NOT SELECTED"}</span>
          <span>
            {(fit?.overall_score ?? fitScore) === null
              ? fit?.status === "insufficient_data" || fit?.confidence === "insufficient_data" ? "FIT / INSUFFICIENT DATA" : "FIT SCORE / NOT YET GENERATED"
              : `ESTIMATED FIT / ${fit?.overall_score ?? fitScore}%`}
          </span>
        </div>

        <div ref={threadRef} className="concierge-thread" aria-live="polite" aria-busy={busy}>
          {messages.map((message) => (
            <div key={message.id} className={`concierge-message concierge-message--${message.role}`}>
              <span>{message.role === "assistant" ? "AXIAL / FIT" : "YOU"}</span>
              <p>{message.text}</p>
              {message.action ? (
                <small>SUGGESTED / {message.action.type.replaceAll("_", " ").toUpperCase()}{message.action.value ? ` · ${message.action.value}` : ""}</small>
              ) : null}
            </div>
          ))}
          {busy ? <div className="concierge-thinking" role="status"><span>CONCIERGE IS CONSIDERING YOUR FIT</span><i /><i /><i /></div> : null}
        </div>

        <div className="concierge-quick" aria-label="Quick questions">
          {QUICK_REPLIES.map((reply) => (
            <button key={reply} type="button" disabled={busy} onClick={() => void sendQuestion(reply)}>{reply}</button>
          ))}
        </div>

        {error ? <p className="concierge-error" role="alert">{error}</p> : null}

        <form className="concierge-composer" onSubmit={submit}>
          <label htmlFor="concierge-question">ASK ABOUT YOUR FIT</label>
          <div>
            <input
              ref={inputRef}
              id="concierge-question"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type your question…"
              autoComplete="off"
              maxLength={500}
            />
            <button type="submit" disabled={busy} aria-label="Send fit concierge question">↗</button>
          </div>
        </form>
        <p className="concierge-disclaimer">{CONCIERGE_DISCLAIMER}</p>
      </aside>
    </div>
  );
}
