import { useCallback, useState, type CSSProperties } from "react";
import type { StartTryonInput, TryonFlowState } from "../hooks/useTryon";
import type { FitZone, Garment } from "../types/api";
import { FitConciergePanel } from "./FitConciergePanel";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const UPLOAD_LABELS = {
  idle: "ADD YOUR PHOTO",
  uploading: "PREPARING YOUR PHOTO",
  processing: "CREATING YOUR FIT",
  submission_unknown: "AWAITING CONFIRMATION",
  done: "CHANGE YOUR PHOTO",
  error: "CHANGE YOUR PHOTO",
} as const;

const ERROR_COPY: Record<NonNullable<TryonFlowState["errorCode"]>, string> = {
  demo_unavailable: "Demo unavailable — use manual upload",
  validation: "Check your photo, garment, size, and consent, then try again.",
  provider_busy: "The fitting provider is busy. Please wait a moment and retry.",
  timeout: "The fitting service took too long to respond. Please retry.",
  submission_unknown: "We couldn’t confirm whether the provider started this fitting. Do not start a new fitting — check status or retry with the same key.",
  general: "We couldn’t complete your fitting. Please try again.",
};

const pillStyle = (active: boolean): CSSProperties => ({
  border: "1px solid currentColor",
  background: "transparent",
  color: active ? "var(--ink)" : "var(--ink-soft)",
  padding: "0.65rem 0.85rem",
  font: "inherit",
  fontSize: "0.72rem",
  letterSpacing: "0.08em",
  textAlign: "left",
  opacity: 1,
  boxShadow: active ? "inset 0 0 0 1px currentColor" : "none",
});

type Act3FittingSpaceProps = {
  tryon: TryonFlowState;
  previewUrl: string | null;
  /** @deprecated The selected garment now comes from the B1 catalogue. */
  garmentId?: string;
  onPhotoSelect: (file: File) => void;
  garments?: Garment[];
  garmentsLoading?: boolean;
  garmentsError?: string | null;
  onStartTryon?: (input: StartTryonInput) => void | Promise<void>;
  onStartDemoTryon?: () => void | Promise<void>;
  onCheckStatus?: () => void | Promise<void>;
  onRetrySameKey?: () => void | Promise<void>;
  onRetry?: () => void | Promise<void>;
  onNewAttempt?: () => void | Promise<void>;
  onResetTryon?: () => void;
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") reject(new Error("read_failed"));
      else resolve(reader.result.split(",").pop() || "");
    };
    reader.onerror = () => reject(new Error("read_failed"));
    reader.readAsDataURL(file);
  });
}

function ZoneDetails({ zones }: { zones: NonNullable<TryonFlowState["fit"]>["zones"] }) {
  if (!zones) return null;
  const entries: Array<[string, FitZone | string | number | null]> = Array.isArray(zones)
    ? zones.map((zone, index) => [zone.label || zone.name || `Zone ${index + 1}`, zone])
    : Object.entries(zones);

  if (entries.length === 0) return null;
  return (
    <div>
      <strong>FIT ZONES</strong>
      <dl style={{ margin: "0.5rem 0 0" }}>
        {entries.map(([name, zone]) => {
          const detail = typeof zone === "object" && zone !== null
            ? zone.reason || zone.message || zone.status || (typeof zone.score === "number" ? `${zone.score}` : null)
            : zone;
          return (
            <div key={name} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", marginTop: "0.35rem" }}>
              <dt>{name}</dt>
              {detail !== null && detail !== undefined ? <dd style={{ margin: 0 }}>{detail}</dd> : null}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function Act3FittingSpace({
  tryon,
  previewUrl,
  garmentId,
  onPhotoSelect,
  garments = [],
  garmentsLoading = false,
  garmentsError,
  onStartTryon,
  onStartDemoTryon,
  onCheckStatus,
  onRetrySameKey,
  onRetry,
  onNewAttempt,
  onResetTryon,
}: Act3FittingSpaceProps) {
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedGarmentId, setSelectedGarmentId] = useState(garmentId ?? "");
  const [selectedSizeState, setSelectedSizeState] = useState("");
  const [consent, setConsent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [previousResultCleared, setPreviousResultCleared] = useState(false);
  const closeConcierge = useCallback(() => setConciergeOpen(false), []);

  const selectedGarment = garments.find((garment) => garment.garment_id === selectedGarmentId) ?? garments[0] ?? null;
  const selectedSize = selectedGarment?.sizes.includes(selectedSizeState)
    ? selectedSizeState
    : selectedGarment?.sizes[0] ?? "";
  const submissionUnknown = tryon.status === "submission_unknown";
  const busy = readingPhoto || tryon.status === "uploading" || tryon.status === "processing";
  const locked = busy || submissionUnknown;
  const hasPhoto = Boolean(selectedFile || previewUrl);
  const canSubmit = Boolean(selectedFile && selectedGarment && selectedSize && consent && onStartTryon && !locked);
  const canCheckStatus = Boolean(submissionUnknown && onCheckStatus && tryon.tryonId);
  const canRetrySameKey = Boolean(
    submissionUnknown
      && onRetrySameKey
      && tryon.sessionId
      && tryon.lastErrorCode !== "PROVIDER_PERSISTENCE_FAILED"
      && tryon.lastErrorCode !== "PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED",
  );
  const resultVisible = tryon.status === "done" && Boolean(tryon.resultUrl) && !previousResultCleared;
  const isDemoResult = resultVisible && tryon.fileName === "Bundled demo person";
  const insufficientData = resultVisible && (!tryon.fit || tryon.fit.confidence === "insufficient_data");
  const referenceMeasurements = selectedGarment?.size_chart?.sizes?.[selectedSize];
  const conciergeProps = {
    garmentId: selectedGarment?.garment_id ?? garmentId ?? "",
    fitScore: tryon.fitScore,
    selectedSize,
    fit: tryon.fit,
    sessionId: tryon.sessionId,
  };

  const clearPreviousFlow = () => {
    if (submissionUnknown) return;
    if (tryon.status === "done" && tryon.resultUrl) setPreviousResultCleared(true);
    if (tryon.status !== "idle") onResetTryon?.();
    setLocalError(null);
  };

  const submit = async () => {
    if (!selectedFile || !selectedGarment || !selectedSize || !consent || !onStartTryon) return;
    setReadingPhoto(true);
    setPreviousResultCleared(false);
    setLocalError(null);
    try {
      const imageBase64 = await fileToBase64(selectedFile);
      await onStartTryon({
        imageBase64,
        garment: selectedGarment,
        selectedSize,
        consent: true,
        fileName: selectedFile.name,
      });
    } catch {
      setLocalError("The selected image could not be read. Choose another photo and try again.");
    } finally {
      setReadingPhoto(false);
    }
  };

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

          <button
            type="button"
            className="concierge-trigger demo-tryon-trigger"
            disabled={locked || !onStartDemoTryon}
            onClick={() => {
              clearPreviousFlow();
              setPreviousResultCleared(false);
              const demoGarment = garments[0];
              if (demoGarment) {
                setSelectedGarmentId(demoGarment.garment_id);
                setSelectedSizeState(demoGarment.sizes.includes("S") ? "S" : (demoGarment.sizes[0] ?? ""));
              }
              void onStartDemoTryon?.();
            }}
          >
            RUN DEMO TRY-ON <span aria-hidden="true">→</span>
          </button>
          <p className="demo-tryon-label">Demo try-on — uses a bundled demo person with pre-granted consent</p>

          <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: "0 0 1.25rem" }}>
            <legend className="privacy-line">CHOOSE YOUR GARMENT</legend>
            {garmentsLoading ? <p role="status">LOADING THE GARMENT CATALOGUE…</p> : null}
            {garmentsError ? <p role="alert">The garment catalogue is unavailable. Please reload and try again.</p> : null}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.55rem" }}>
              {garments.map((garment) => (
                <button
                  key={garment.garment_id}
                  type="button"
                  aria-pressed={selectedGarment?.garment_id === garment.garment_id}
                  style={pillStyle(selectedGarment?.garment_id === garment.garment_id)}
                  onClick={() => {
                    clearPreviousFlow();
                    setSelectedGarmentId(garment.garment_id);
                    setSelectedSizeState(garment.sizes[0] ?? "");
                  }}
                >
                  <img
                    src={garment.image_url ?? "/editorial/tshirt-front.webp"}
                    alt=""
                    style={{ display: "block", width: "100%", maxWidth: "7rem", aspectRatio: "4 / 5", objectFit: "cover", marginBottom: "0.5rem" }}
                  />
                  {garment.title}{garment.style_tag ? <small style={{ display: "block", marginTop: "0.25rem" }}>{garment.style_tag}</small> : null}
                </button>
              ))}
            </div>
          </fieldset>

          {selectedGarment ? (
            <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: "0 0 1.25rem" }}>
              <legend className="privacy-line">SELECT YOUR SIZE</legend>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
                {selectedGarment.sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={selectedSize === size}
                    style={pillStyle(selectedSize === size)}
                    onClick={() => { clearPreviousFlow(); setSelectedSizeState(size); }}
                  >{size}</button>
                ))}
              </div>
              {referenceMeasurements ? (
                <div style={{ marginTop: "0.8rem", fontSize: "0.72rem" }}>
                  <strong>REFERENCE MEASUREMENTS{selectedGarment.size_chart?.unit ? ` / ${selectedGarment.size_chart.unit.toUpperCase()}` : ""} — NOT A FIT SCORE</strong>
                  <dl style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 1rem", margin: "0.5rem 0 0" }}>
                    {Object.entries(referenceMeasurements).map(([label, value]) => (
                      <div key={label}><dt style={{ display: "inline" }}>{label}: </dt><dd style={{ display: "inline", margin: 0 }}>{value ?? "—"}</dd></div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </fieldset>
          ) : null}

          <label className={`upload-button${locked ? " is-busy" : ""}`} data-cursor-label="ADD YOUR PHOTO" data-magnetic>
            <input
              type="file"
              accept="image/*"
              disabled={locked}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) {
                  clearPreviousFlow();
                  setConsent(false);
                  if (!file.type.startsWith("image/") || file.size > MAX_IMAGE_BYTES) {
                    setLocalError("Choose a valid image smaller than 10 MB.");
                    setSelectedFile(null);
                  } else {
                    setLocalError(null);
                    setSelectedFile(file);
                    onPhotoSelect(file);
                  }
                }
                event.currentTarget.value = "";
              }}
            />
            <span>{UPLOAD_LABELS[tryon.status]}</span><b aria-hidden="true">↗</b>
          </label>
          <p className="privacy-line"><span /> {hasPhoto ? "PRIVATE BY DESIGN — SECURE FITTING SESSION" : "PRIVATE BY DESIGN — LOCAL PREVIEW ONLY"}</p>

          <label style={{ display: "flex", alignItems: "flex-start", gap: "0.65rem", margin: "1rem 0", fontSize: "0.78rem", lineHeight: 1.5 }}>
            <input
              type="checkbox"
              checked={consent}
              disabled={locked}
              onChange={(event) => {
                clearPreviousFlow();
                setConsent(event.currentTarget.checked);
              }}
              style={{ marginTop: "0.2rem" }}
            />
            <span>I consent to AI try-on generation using my photo for this session only.</span>
          </label>
          <button type="button" className="concierge-trigger" disabled={!canSubmit} onClick={submit}>
            {readingPhoto ? "PREPARING PHOTO…" : "CREATE MY FITTING"} <span aria-hidden="true">↗</span>
          </button>
          {localError ? <p role="alert">{localError}</p> : null}
          {previousResultCleared ? <p className="studio-result-cleared" role="status">New session — previous result cleared.</p> : null}

          {tryon.status !== "idle" ? (
            <div className={`tryon-status tryon-status--${tryon.status}`} role="status" aria-live="polite" aria-busy={busy}>
              <span>
                {tryon.status === "uploading" ? "PREPARING YOUR SECURE SESSION" : null}
                {tryon.status === "processing" ? "YOUR DIGITAL FIT IS BEING CREATED" : null}
                {tryon.status === "submission_unknown" ? (
                  tryon.lastErrorCode === "PROVIDER_PERSISTENCE_FAILED"
                    ? "The provider accepted this fitting, but saving its status failed. Do not submit a new fitting."
                    : tryon.lastErrorCode === "PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED"
                      ? "Submission attempts were exhausted without confirmation. Do not submit a new fitting — reconcile with Clothsy before retrying."
                      : ERROR_COPY.submission_unknown
                ) : null}
                {tryon.status === "done" ? "YOUR FITTING PREVIEW IS READY" : null}
                {tryon.status === "error" ? ERROR_COPY[tryon.errorCode ?? "general"] : null}
              </span>
              {submissionUnknown && tryon.lastErrorCode ? (
                <small>Reference code: {tryon.lastErrorCode}</small>
              ) : null}
              {submissionUnknown && (canCheckStatus || canRetrySameKey) ? (
                <div className="tryon-status__actions">
                  {canCheckStatus ? (
                    <button type="button" onClick={() => { void onCheckStatus?.(); }}>
                      CHECK STATUS ↻
                    </button>
                  ) : null}
                  {canRetrySameKey ? (
                    <button type="button" onClick={() => { void onRetrySameKey?.(); }}>
                      RETRY SAME KEY ↻
                    </button>
                  ) : null}
                </div>
              ) : null}
              {tryon.status === "error" && (onRetry || onNewAttempt) ? (
                <button
                  type="button"
                  onClick={() => {
                    setPreviousResultCleared(false);
                    void (onRetry ?? onNewAttempt)?.();
                  }}
                >
                  {tryon.errorCode === "demo_unavailable" ? "TRY DEMO AGAIN ↻" : "TRY A NEW FITTING ↻"}
                </button>
              ) : null}
              {tryon.fit?.overall_score !== null && tryon.fit?.overall_score !== undefined ? <strong>ESTIMATED FIT SCORE / {tryon.fit.overall_score}%</strong> : null}
              {tryon.fit?.confidence ? <span>CONFIDENCE / {tryon.fit.confidence.replaceAll("_", " ")}</span> : null}
              {insufficientData ? <strong>INSUFFICIENT DATA — A RELIABLE FIT ASSESSMENT IS NOT AVAILABLE.</strong> : null}
              {tryon.fit?.reason ? <p>{tryon.fit.reason}</p> : null}
              {tryon.fit?.recommended_size && tryon.fit.recommended_size !== selectedSize ? <small>Recommended size: {tryon.fit.recommended_size}</small> : null}
              {tryon.fit?.recommended_size && tryon.fit.recommended_size === selectedSize ? <small>RECOMMENDED SIZE / {tryon.fit.recommended_size}</small> : null}
              {tryon.fit ? <ZoneDetails zones={tryon.fit.zones} /> : null}
              {typeof tryon.timing?.poll_total_ms === "number" ? <small>Processed in {(tryon.timing.poll_total_ms / 1000).toFixed(1)}s</small> : null}
              {resultVisible && tryon.resultUrl ? (
                <a href={tryon.resultUrl} target="_blank" rel="noreferrer">
                  {isDemoResult ? "VIEW DEMO PREVIEW — NOT A CLOTHSY RENDER ↗" : "VIEW GENERATED RESULT ↗"}
                </a>
              ) : null}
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
          <div className="studio-preview" data-cursor-label={isDemoResult || hasPhoto ? "YOUR FITTING PREVIEW" : "ADD YOUR PHOTO"}>
            {isDemoResult && tryon.resultUrl ? (
              <img className="studio-preview__result" src={tryon.resultUrl} alt="Bundled demo fitting preview; mock result, not a Clothsy render" />
            ) : previewUrl ? (
              <img src={previewUrl} alt="Your selected fitting preview" />
            ) : (
              <div className="studio-placeholder">
                <div className="placeholder-mark">DFR</div>
                <span>YOUR PHOTO<br />WILL APPEAR HERE</span><i aria-hidden="true">+</i>
              </div>
            )}
          </div>
          {isDemoResult ? (
            <div className="studio-demo-result-meta">
              <strong>CONFIDENCE / {tryon.fit?.confidence?.replaceAll("_", " ") ?? "INSUFFICIENT DATA"}</strong>
              <p>A reliable fit assessment is not available.</p>
              {referenceMeasurements ? (
                <>
                  <strong>REFERENCE MEASUREMENTS{selectedGarment?.size_chart?.unit ? ` / ${selectedGarment.size_chart.unit.toUpperCase()}` : ""} — NOT A FIT SCORE</strong>
                  <dl>
                    {Object.entries(referenceMeasurements).map(([label, value]) => (
                      <div key={label}><dt>{label}</dt><dd>{value ?? "?"}</dd></div>
                    ))}
                  </dl>
                </>
              ) : null}
            </div>
          ) : null}
          <div className="studio-frame-foot">
            <span>{isDemoResult ? "BUNDLED DEMO PERSON" : (selectedFile?.name || tryon.fileName || "NO IMAGE SELECTED")}</span>
            <span>{isDemoResult ? "DEMO PREVIEW READY" : (submissionUnknown ? "AWAITING CONFIRMATION" : (hasPhoto ? (busy ? "CREATING YOUR FIT" : "PREVIEW READY") : "WAITING FOR YOU"))}</span>
          </div>
        </div>
      </div>
    </section>
    {conciergeOpen ? <FitConciergePanel {...conciergeProps} onClose={closeConcierge} /> : null}
    </>
  );
}
