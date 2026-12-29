import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type FittingReceiptProps = {
  garmentName: string;
  size: string;
  fitScore: number | null | undefined;
  confidence: string | null | undefined;
  referenceId: string | null | undefined;
  durationMs: number | null | undefined;
  isDemoResult: boolean;
};

const TEAR_THRESHOLD = 76;

function buildBarcodeBars(seed: string): Array<{ x: number; w: number }> {
  const safe = seed || "DFR-SESSION";
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 2;
  for (let i = 0; i < 42; i += 1) {
    const code = safe.charCodeAt(i % safe.length);
    const barW = ((code + i * 7) % 3) + 1;
    const gap = ((code * 3 + i * 5) % 3) + 1.5;
    if (i % 2 === 0 || (code + i) % 5 === 0) {
      bars.push({ x: cursor, w: barW });
    }
    cursor += barW + gap;
    if (cursor > 214) break;
  }
  return bars;
}

/**
 * Tactile atelier fitting receipt with drag-to-tear interaction,
 * deterministic SVG barcode, serrated edge, reprint stub, and copy action.
 */
export function FittingReceipt({
  garmentName,
  size,
  fitScore,
  confidence,
  referenceId,
  durationMs,
  isDemoResult,
}: FittingReceiptProps) {
  const [torn, setTorn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const shortRef = useMemo(() => {
    const raw = (referenceId || "DFR-STUDIO").replace(/[^a-zA-Z0-9-]/g, "");
    return raw.slice(0, 12).toUpperCase();
  }, [referenceId]);

  const bars = useMemo(() => buildBarcodeBars(shortRef), [shortRef]);
  const confidenceLabel = confidence ? confidence.replaceAll("_", " ").toUpperCase() : "UNAVAILABLE";
  const durationLabel = typeof durationMs === "number" ? `${(durationMs / 1000).toFixed(1)}s` : "—";

  const copySummary = async () => {
    const lines = [
      `Digital Fitting Room — Atelier Ticket`,
      `Ref: ${shortRef}`,
      `Garment: ${garmentName}`,
      `Size: ${size || "—"}`,
      `Fit Score: ${typeof fitScore === "number" ? `${fitScore}%` : "Insufficient data"}`,
      `Confidence: ${confidenceLabel}`,
      ...(isDemoResult ? ["Note: Bundled demo preview — not a Clothsy render."] : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startRef.current = { x: event.clientX, y: event.clientY };
    setDrag({ dx: 0, dy: 0 });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const dx = event.clientX - startRef.current.x;
    const dy = Math.max(0, Math.min(130, event.clientY - startRef.current.y));
    setDrag({ dx, dy });
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const dy = Math.max(0, event.clientY - startRef.current.y);
    startRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrag(null);
    if (dy >= TEAR_THRESHOLD) {
      setTorn(true);
    }
  };

  const ticketBody = (isDetached: boolean) => (
    <div
      className={`atelier-receipt__paper${isDetached ? " is-detached" : ""}${drag ? " is-dragging" : ""}`}
      style={
        !isDetached && drag
          ? {
              transform: `translate3d(${drag.dx * 0.22}px, ${drag.dy}px, 0) rotate(${Math.max(-8, Math.min(8, drag.dx * 0.05))}deg)`,
            }
          : undefined
      }
      onPointerDown={!isDetached ? onPointerDown : undefined}
      onPointerMove={!isDetached ? onPointerMove : undefined}
      onPointerUp={!isDetached ? onPointerEnd : undefined}
      onPointerCancel={!isDetached ? onPointerEnd : undefined}
    >
      <div className="atelier-receipt__brand">
        <strong>DIGITAL FITTING ROOM</strong>
        <span>{isDemoResult ? "DEMO PREVIEW TICKET" : "ATELIER SESSION PASS"}</span>
      </div>

      <div className="atelier-receipt__id-box">
        <span>FITTING REF</span>
        <strong>{shortRef}</strong>
      </div>

      <dl className="atelier-receipt__meta">
        <div><dt>GARMENT</dt><dd>{garmentName}</dd></div>
        <div><dt>SIZE</dt><dd>{size || "—"}</dd></div>
        <div><dt>FIT SCORE</dt><dd>{typeof fitScore === "number" ? `${fitScore}%` : "N/A"}</dd></div>
        <div><dt>CONFIDENCE</dt><dd>{confidenceLabel}</dd></div>
        <div><dt>RENDER TIME</dt><dd>{durationLabel}</dd></div>
      </dl>

      <svg
        className="atelier-receipt__barcode"
        viewBox="0 0 218 42"
        role="img"
        aria-label={`Session barcode ${shortRef}`}
      >
        {bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y="2" width={bar.w} height="34" fill="currentColor" />
        ))}
      </svg>
      <p className="atelier-receipt__code">*{shortRef}*</p>

      <div className="atelier-receipt__actions">
        {!isDetached ? (
          <button type="button" className="atelier-receipt__tear" onClick={() => setTorn(true)}>
            Tear off ticket
          </button>
        ) : null}
        <button type="button" className="atelier-receipt__copy" onClick={() => void copySummary()}>
          {copied ? "Copied summary" : "Copy summary"}
        </button>
      </div>
      {!isDetached ? <p className="atelier-receipt__hint">or drag downward to detach</p> : null}

      <svg className="atelier-receipt__edge" viewBox="0 0 320 12" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0,0 L16,12 L32,0 L48,12 L64,0 L80,12 L96,0 L112,12 L128,0 L144,12 L160,0 L176,12 L192,0 L208,12 L224,0 L240,12 L256,0 L272,12 L288,0 L304,12 L320,0 L320,0 Z"
          fill="var(--paper-light)"
        />
      </svg>
    </div>
  );

  return (
    <div className="atelier-receipt" aria-label="Fitting receipt ticket">
      <div className="atelier-receipt__head">
        <div className="atelier-receipt__head-row">
          <span>DFR // ATELIER-01</span>
          <span className="atelier-receipt__led">{torn ? "DETACHED" : "PRINTED"}</span>
        </div>
        <div className="atelier-receipt__slot" aria-hidden="true" />
      </div>

      <div className="atelier-receipt__bay">
        {torn ? (
          <>
            <div className="atelier-receipt__stub">
              <span>TICKET DETACHED</span>
              <button type="button" onClick={() => setTorn(false)}>
                Reprint ticket
              </button>
            </div>
            {ticketBody(true)}
          </>
        ) : (
          ticketBody(false)
        )}
      </div>
    </div>
  );
}
