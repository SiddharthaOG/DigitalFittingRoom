import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { StartTryonInput, TryonFlowState } from "../hooks/useTryon";
import type { CustomGarmentUploadInput, FitZone, Garment } from "../types/api";
import { FitConciergePanel } from "./FitConciergePanel";
import { FittingReceipt } from "./FittingReceipt";
import { SampleTryOnDemo } from "./SampleTryOnDemo";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_GARMENT_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_PERSON_MIME_TYPES = new Set(["image/jpeg", "image/png"]);
const ALLOWED_GARMENT_MIME_TYPES = new Set(["image/jpeg", "image/png"]);
const DEFAULT_CUSTOM_SIZES = ["XS", "S", "M", "L", "XL"];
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
  const [garmentMode, setGarmentMode] = useState<"catalogue" | "custom">("catalogue");
  const [customGarmentFile, setCustomGarmentFile] = useState<File | null>(null);
  const [customGarmentPreviewUrl, setCustomGarmentPreviewUrl] = useState<string | null>(null);
  const [customGarmentTitle, setCustomGarmentTitle] = useState("");
  const [customGarmentSizes, setCustomGarmentSizes] = useState<string[]>(["M"]);
  const [customGarmentBrand, setCustomGarmentBrand] = useState("");
  const [customGarmentCategory, setCustomGarmentCategory] = useState("");
  const [customGarmentStyleTag, setCustomGarmentStyleTag] = useState("");
  const [customGarmentError, setCustomGarmentError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [previousResultCleared, setPreviousResultCleared] = useState(false);
  const [sampleDemoOpen, setSampleDemoOpen] = useState(false);
  const closeConcierge = useCallback(() => setConciergeOpen(false), []);

  useEffect(() => {
    if (!customGarmentFile) {
      setCustomGarmentPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(customGarmentFile);
    setCustomGarmentPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [customGarmentFile]);

  const isCustomMode = garmentMode === "custom";
  const selectedGarment = isCustomMode
    ? null
    : (garments.find((garment) => garment.garment_id === selectedGarmentId) ?? garments[0] ?? null);
  const availableSizes = isCustomMode ? customGarmentSizes : (selectedGarment?.sizes ?? []);
  const selectedSize = availableSizes.includes(selectedSizeState)
    ? selectedSizeState
    : availableSizes[0] ?? "";
  const customGarmentValid = Boolean(
    isCustomMode
      && customGarmentFile
      && customGarmentTitle.trim().length > 0
      && customGarmentSizes.length > 0,
  );
  const hasSelectedGarment = isCustomMode ? customGarmentValid : Boolean(selectedGarment);
  const submissionUnknown = tryon.status === "submission_unknown";
  const busy = readingPhoto || tryon.status === "uploading" || tryon.status === "processing";
  const locked = busy || submissionUnknown;
  const hasPhoto = Boolean(selectedFile || previewUrl);
  const canSubmit = Boolean(selectedFile && hasSelectedGarment && selectedSize && consent && onStartTryon && !locked);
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
    garmentId: isCustomMode ? "" : (selectedGarment?.garment_id ?? garmentId ?? ""),
    garmentTitle: isCustomMode ? customGarmentTitle.trim() : (selectedGarment?.title ?? ""),
    styleTag: isCustomMode ? customGarmentStyleTag : (selectedGarment?.style_tag ?? undefined),
    availableSizes,
    fitScore: tryon.fitScore,
    selectedSize,
    fit: tryon.fit,
  };

  const clearPreviousFlow = () => {
    if (submissionUnknown) return;
    if (tryon.status === "done" && tryon.resultUrl) setPreviousResultCleared(true);
    if (tryon.status !== "idle") onResetTryon?.();
    setLocalError(null);
  };

  const toggleCustomSize = (size: string) => {
    clearPreviousFlow();
    setCustomGarmentSizes((current) => {
      if (current.includes(size)) {
        const next = current.filter((item) => item !== size);
        if (selectedSizeState === size) setSelectedSizeState(next[0] ?? "");
        return next;
      }
      const next = [...current, size];
      if (!selectedSizeState) setSelectedSizeState(size);
      return next;
    });
  };

  const handleCustomGarmentFile = (file: File | undefined) => {
    if (!file) return;
    clearPreviousFlow();
    if (!ALLOWED_GARMENT_MIME_TYPES.has(file.type) || file.size > MAX_GARMENT_IMAGE_BYTES) {
      setCustomGarmentError("Choose a JPEG or PNG garment photo smaller than 4 MB.");
      setCustomGarmentFile(null);
      return;
    }
    setCustomGarmentError(null);
    setCustomGarmentFile(file);
  };

  const submit = async () => {
    if (!selectedFile || !hasSelectedGarment || !selectedSize || !consent || !onStartTryon) return;
    setReadingPhoto(true);
    setPreviousResultCleared(false);
    setLocalError(null);
    try {
      const imageBase64 = await fileToBase64(selectedFile);
      const customGarment: CustomGarmentUploadInput | null = isCustomMode && customGarmentFile
        ? {
            file: customGarmentFile,
            title: customGarmentTitle.trim(),
            sizes: customGarmentSizes,
            ...(customGarmentBrand.trim() ? { brand: customGarmentBrand.trim() } : {}),
            ...(customGarmentCategory.trim() ? { category: customGarmentCategory.trim() } : {}),
            ...(customGarmentStyleTag.trim() ? { style_tag: customGarmentStyleTag.trim() } : {}),
          }
        : null;
      await onStartTryon({
        imageBase64,
        garment: isCustomMode ? null : selectedGarment,
        customGarment,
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
            disabled={locked}
            aria-expanded={sampleDemoOpen}
            aria-controls="sample-demo"
            onClick={() => {
              clearPreviousFlow();
              setPreviousResultCleared(false);
              setSampleDemoOpen((open) => !open);
            }}
          >
            {sampleDemoOpen ? "CLOSE SAMPLE DEMO" : "TRY DEMO"} <span aria-hidden="true">→</span>
          </button>
          <p className="demo-tryon-label">Choose a fictional model to explore AI-generated sample try-on images.</p>
          {sampleDemoOpen ? <SampleTryOnDemo /> : null}

          <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: "0 0 1.25rem" }}>
            <legend className="privacy-line">CHOOSE YOUR GARMENT</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.55rem", marginBottom: "0.75rem" }}>
              <button
                type="button"
                aria-pressed={!isCustomMode}
                style={pillStyle(!isCustomMode)}
                onClick={() => {
                  clearPreviousFlow();
                  setGarmentMode("catalogue");
                  const first = garments.find((g) => g.garment_id === selectedGarmentId) ?? garments[0];
                  if (first) setSelectedSizeState(first.sizes[0] ?? "");
                }}
              >
                CATALOGUE GARMENTS
              </button>
              <button
                type="button"
                aria-pressed={isCustomMode}
                style={pillStyle(isCustomMode)}
                onClick={() => {
                  clearPreviousFlow();
                  setGarmentMode("custom");
                  if (!customGarmentSizes.includes(selectedSizeState)) {
                    setSelectedSizeState(customGarmentSizes[0] ?? "");
                  }
                }}
              >
                ADD GARMENT +
              </button>
            </div>

            {isCustomMode ? (
              <div style={{ display: "grid", gap: "0.75rem", maxWidth: "26rem" }}>
                <label className={`upload-button${locked ? " is-busy" : ""}`}>
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    disabled={locked}
                    aria-label="Upload garment photo"
                    onChange={(event) => {
                      handleCustomGarmentFile(event.currentTarget.files?.[0]);
                      event.currentTarget.value = "";
                    }}
                  />
                  <span>{customGarmentFile ? "REPLACE GARMENT PHOTO" : "UPLOAD GARMENT PHOTO"}</span>
                  <b aria-hidden="true">↗</b>
                </label>
                {customGarmentPreviewUrl ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <img
                      src={customGarmentPreviewUrl}
                      alt="Uploaded garment preview"
                      style={{ width: "4.5rem", height: "5.5rem", objectFit: "cover", border: "1px solid currentColor" }}
                    />
                    <div style={{ display: "grid", gap: "0.35rem" }}>
                      <small>{customGarmentFile?.name}</small>
                      <button
                        type="button"
                        style={pillStyle(false)}
                        onClick={() => {
                          clearPreviousFlow();
                          setCustomGarmentFile(null);
                          setCustomGarmentError(null);
                        }}
                      >
                        REMOVE PHOTO
                      </button>
                    </div>
                  </div>
                ) : null}
                {customGarmentError ? <p role="alert">{customGarmentError}</p> : null}
                <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.72rem", letterSpacing: "0.08em" }}>
                  <span>GARMENT NAME *</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customGarmentTitle}
                    onChange={(event) => { clearPreviousFlow(); setCustomGarmentTitle(event.currentTarget.value); }}
                    placeholder="e.g., Navy Linen Shirt"
                    style={{ border: "1px solid currentColor", background: "transparent", color: "inherit", padding: "0.55rem 0.7rem", font: "inherit" }}
                  />
                </label>
                <div>
                  <span style={{ display: "block", fontSize: "0.72rem", letterSpacing: "0.08em", marginBottom: "0.35rem" }}>
                    AVAILABLE SIZES *
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                    {DEFAULT_CUSTOM_SIZES.map((size) => (
                      <button
                        key={size}
                        type="button"
                        aria-label={`Toggle available size ${size}`}
                        aria-pressed={customGarmentSizes.includes(size)}
                        style={pillStyle(customGarmentSizes.includes(size))}
                        onClick={() => toggleCustomSize(size)}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
                {customGarmentSizes.length > 0 ? (
                  <div>
                    <span style={{ display: "block", fontSize: "0.72rem", letterSpacing: "0.08em", marginBottom: "0.35rem" }}>
                      YOUR FITTING SIZE *
                    </span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                      {customGarmentSizes.map((size) => (
                        <button
                          key={size}
                          type="button"
                          aria-label={`Select fitting size ${size}`}
                          aria-pressed={selectedSize === size}
                          style={pillStyle(selectedSize === size)}
                          onClick={() => {
                            clearPreviousFlow();
                            setSelectedSizeState(size);
                          }}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <small role="status">Select at least one available size to continue.</small>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.55rem" }}>
                  <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.72rem", letterSpacing: "0.08em" }}>
                    <span>BRAND (OPTIONAL)</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={customGarmentBrand}
                      onChange={(event) => { clearPreviousFlow(); setCustomGarmentBrand(event.currentTarget.value); }}
                      placeholder="e.g., Studio"
                      style={{ border: "1px solid currentColor", background: "transparent", color: "inherit", padding: "0.5rem 0.65rem", font: "inherit" }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.72rem", letterSpacing: "0.08em" }}>
                    <span>CATEGORY (OPTIONAL)</span>
                    <input
                      type="text"
                      maxLength={80}
                      value={customGarmentCategory}
                      onChange={(event) => { clearPreviousFlow(); setCustomGarmentCategory(event.currentTarget.value); }}
                      placeholder="e.g., Shirt"
                      style={{ border: "1px solid currentColor", background: "transparent", color: "inherit", padding: "0.5rem 0.65rem", font: "inherit" }}
                    />
                  </label>
                </div>
                <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.72rem", letterSpacing: "0.08em" }}>
                  <span>STYLE DESCRIPTION (OPTIONAL)</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={customGarmentStyleTag}
                    onChange={(event) => { clearPreviousFlow(); setCustomGarmentStyleTag(event.currentTarget.value); }}
                    placeholder="e.g., Relaxed fit"
                    style={{ border: "1px solid currentColor", background: "transparent", color: "inherit", padding: "0.5rem 0.65rem", font: "inherit" }}
                  />
                </label>
                <small style={{ fontSize: "0.68rem", opacity: 0.8 }}>
                  Uploaded garments are scoped to this session only (JPEG/PNG, max 4 MB).
                </small>
              </div>
            ) : (
              <>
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
              </>
            )}
          </fieldset>

          {availableSizes.length > 0 ? (
            <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: "0 0 1.25rem" }}>
              <legend className="privacy-line">SELECT YOUR SIZE</legend>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
                {availableSizes.map((size) => (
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
              accept="image/jpeg,image/png"
              disabled={locked}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) {
                  clearPreviousFlow();
                  setConsent(false);
                  if (!ALLOWED_PERSON_MIME_TYPES.has(file.type) || file.size > MAX_IMAGE_BYTES) {
                    setLocalError("Choose a JPEG or PNG person photo smaller than 4 MB.");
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
            <span>I consent to AI try-on generation by sending my photo and selected garment image to the AI try-on provider for this session only.</span>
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
      {resultVisible ? (
        <div className="studio-receipt-wrap">
          <FittingReceipt
            garmentName={selectedGarment?.title || selectedGarment?.garment_id || "Selected Garment"}
            size={selectedSize}
            fitScore={tryon.fit?.overall_score ?? tryon.fitScore}
            confidence={tryon.fit?.confidence}
            referenceId={tryon.sessionId}
            durationMs={tryon.timing?.poll_total_ms}
            isDemoResult={isDemoResult}
          />
        </div>
      ) : null}
    </section>
    {conciergeOpen ? <FitConciergePanel {...conciergeProps} onClose={closeConcierge} /> : null}
    </>
  );
}
