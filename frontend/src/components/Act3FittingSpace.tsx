import { useCallback, useState } from "react";
import type { TryonFlowState } from "../hooks/useTryon";
import { FitConciergePanel } from "./FitConciergePanel";

const UPLOAD_LABELS = {
  idle: "ADD YOUR PHOTO",
  uploading: "PREPARING YOUR PHOTO",
  processing: "CREATING YOUR FIT",
  done: "CHANGE YOUR PHOTO",
  error: "TRY AGAIN",
} as const;

type Act3FittingSpaceProps = {
  tryon: TryonFlowState;
  previewUrl: string | null;
  garmentId: string;
  onPhotoSelect: (file: File) => void;
};

export function Act3FittingSpace({ tryon, previewUrl, garmentId, onPhotoSelect }: Act3FittingSpaceProps) {
  const busy = tryon.status === "uploading" || tryon.status === "processing";
  const hasPhoto = Boolean(previewUrl);
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const closeConcierge = useCallback(() => setConciergeOpen(false), []);

  return (
    <>
    <section className="studio-section" id="studio" aria-labelledby="studio-title">
      <div className="section-meta"><span>03 / THE FIT</span><span>MAKE ROOM FOR YOU</span></div>
      <div className="studio-layout">
        <div className="studio-copy">
          <p className="eyebrow" data-fade><span className="eyebrow-line" /> ACT III — THE FIT</p>
          <h2 id="studio-title"><span className="reveal-mask"><span data-reveal>Make room</span></span><span className="reveal-mask"><em data-reveal>for you.</em></span></h2>
          <p className="studio-description" data-fade>
            Your digital form is ready for a personal fitting preview. Add a photo to see the piece in your context and explore a more considered way to choose.
          </p>
          <label className={`upload-button${busy ? " is-busy" : ""}`} data-cursor-label="ADD YOUR PHOTO" data-magnetic>
            <input
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) onPhotoSelect(file);
                event.currentTarget.value = "";
              }}
            />
            <span>{UPLOAD_LABELS[tryon.status]}</span><b aria-hidden="true">↗</b>
          </label>
          <p className="privacy-line"><span /> {hasPhoto ? "PRIVATE BY DESIGN — SECURE FITTING SESSION" : "PRIVATE BY DESIGN — LOCAL PREVIEW ONLY"}</p>

          {tryon.status !== "idle" ? (
            <div className={`tryon-status tryon-status--${tryon.status}`} role="status" aria-live="polite" aria-busy={busy}>
              <span>
                {tryon.status === "uploading" ? "PREPARING YOUR SECURE SESSION" : null}
                {tryon.status === "processing" ? "YOUR DIGITAL FIT IS BEING CREATED" : null}
                {tryon.status === "done" ? "YOUR FITTING PREVIEW IS READY" : null}
                {tryon.status === "error" ? tryon.error : null}
              </span>
              {tryon.fitScore !== null ? <strong>ESTIMATED FIT SCORE / {tryon.fitScore}%</strong> : null}
              {tryon.status === "done" && tryon.resultUrl ? <a href={tryon.resultUrl} target="_blank" rel="noreferrer">VIEW GENERATED RESULT ↗</a> : null}
            </div>
          ) : null}
          <button
            type="button"
            className="concierge-trigger"
            data-cursor-label="ASK FIT CONCIERGE"
            aria-haspopup="dialog"
            aria-expanded={conciergeOpen}
            onClick={() => setConciergeOpen(true)}
          >
            ASK FIT CONCIERGE <span aria-hidden="true">↗</span>
          </button>
        </div>

        <div className="studio-frame" data-frame-reveal>
          <div className="studio-frame-head"><span>YOUR FITTING SPACE</span><span>PREVIEW / 001</span></div>
          <div className="studio-preview" data-cursor-label={hasPhoto ? "YOUR FITTING PREVIEW" : "ADD YOUR PHOTO"}>
            {previewUrl ? (
              <img src={previewUrl} alt="Your selected fitting preview" />
            ) : (
              <div className="studio-placeholder">
                <div className="placeholder-mark">DFR</div>
                <span>YOUR PHOTO<br />WILL APPEAR HERE</span><i aria-hidden="true">+</i>
              </div>
            )}
          </div>
          <div className="studio-frame-foot">
            <span>{tryon.fileName || "NO IMAGE SELECTED"}</span>
            <span>{hasPhoto ? (busy ? "CREATING YOUR FIT" : "PREVIEW READY") : "WAITING FOR YOU"}</span>
          </div>
        </div>
      </div>
    </section>
    {conciergeOpen ? <FitConciergePanel garmentId={garmentId} fitScore={tryon.fitScore} onClose={closeConcierge} /> : null}
    </>
  );
}
