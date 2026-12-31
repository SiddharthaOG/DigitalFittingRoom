import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export type AtelierSheet = {
  number: string;
  title: string;
  fileLabel: string;
  images: readonly {
    src: string;
    alt: string;
    label: string;
    fit: "contain" | "cover";
  }[];
  heading: string;
  copy: string;
  details: readonly string[];
  foot: string;
};

type AtelierDeckProps = {
  sheets: readonly AtelierSheet[];
};

const DRAG_OPEN_THRESHOLD = 68;

/**
 * Tactile fanned atelier folder with translucent vellum sleeve,
 * pointer-drag sheet extraction, and a keyboard-accessible dossier reader.
 */
export function AtelierDeck({ sheets }: AtelierDeckProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [dragState, setDragState] = useState<{ index: number; dx: number; dy: number } | null>(null);
  const dragStartRef = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (openIndex === null) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenIndex(null);
      } else if (event.key === "ArrowRight") {
        setOpenIndex((prev) => (prev === null ? null : (prev + 1) % sheets.length));
      } else if (event.key === "ArrowLeft") {
        setOpenIndex((prev) => (prev === null ? null : (prev - 1 + sheets.length) % sheets.length));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      lastTriggerRef.current?.focus();
    };
  }, [openIndex, sheets.length]);

  const handlePointerDown = (index: number, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = { index, x: event.clientX, y: event.clientY, moved: false };
    setDragState({ index, dx: 0, dy: 0 });
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > 6) start.moved = true;
    setDragState({ index: start.index, dx, dy });
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLButtonElement>, sheetIndex: number) => {
    const start = dragStartRef.current;
    if (!start) return;
    dragStartRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const dist = Math.hypot(dx, dy);
    setDragState(null);

    if (dist > DRAG_OPEN_THRESHOLD) {
      lastTriggerRef.current = event.currentTarget;
      setActiveIndex(sheetIndex);
      setOpenIndex(sheetIndex);
      return;
    }

    if (!start.moved) {
      if (activeIndex === sheetIndex) {
        lastTriggerRef.current = event.currentTarget;
        setOpenIndex(sheetIndex);
      } else {
        setActiveIndex(sheetIndex);
      }
    }
  };

  const openSheet = openIndex !== null ? sheets[openIndex] : null;

  return (
    <div className="atelier-deck-wrap">
      <div className="atelier-folder" aria-label="Interactive atelier dossier folder">
        <div className="atelier-folder__back" aria-hidden="true">
          <span className="atelier-folder__tab">ATELIER // {String(sheets.length).padStart(2, "0")} SHEETS</span>
        </div>

        <div className="atelier-folder__sheets">
          {sheets.map((sheet, index) => {
            const offset = index - activeIndex;
            const isActive = index === activeIndex;
            const isDragging = dragState?.index === index;
            const dx = isDragging ? dragState.dx : 0;
            const dy = isDragging ? dragState.dy : 0;
            const baseRotate = offset * 7;
            const baseX = offset * 92;
            const baseY = Math.abs(offset) * 18 - (isActive ? 22 : 0);
            const dragRotate = isDragging ? Math.max(-14, Math.min(14, dx * 0.08)) : 0;
            const transform = `translate3d(calc(-50% + ${baseX + dx}px), ${baseY + dy}px, 0) rotate(${baseRotate + dragRotate}deg) scale(${isActive ? 1.02 : 0.94})`;

            return (
              <button
                key={sheet.number}
                type="button"
                className={`atelier-sheet${isActive ? " is-active" : ""}${isDragging ? " is-dragging" : ""}`}
                style={{
                  transform,
                  zIndex: isDragging ? 20 : sheets.length - Math.abs(offset) + (isActive ? 5 : 0),
                }}
                aria-pressed={isActive}
                onPointerDown={(event) => handlePointerDown(index, event)}
                onPointerMove={handlePointerMove}
                onPointerUp={(event) => handlePointerEnd(event, index)}
                onPointerCancel={(event) => handlePointerEnd(event, index)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    lastTriggerRef.current = event.currentTarget;
                    setActiveIndex(index);
                    setOpenIndex(index);
                  }
                }}
              >
                <span className="atelier-sheet__bar">
                  <strong>{sheet.number}</strong>
                  <span>{sheet.title}</span>
                </span>
                <span className="atelier-sheet__file">{sheet.fileLabel}</span>
                <span className="atelier-sheet__images" aria-hidden="true">
                  {sheet.images.map((image) => (
                    <span className={`atelier-sheet__image is-${image.fit}`} key={image.src}>
                      <img src={image.src} alt="" loading="lazy" decoding="async" />
                      <span>{image.label}</span>
                    </span>
                  ))}
                </span>
                <strong className="atelier-sheet__heading">{sheet.heading}</strong>
                <span className="atelier-sheet__copy">{sheet.copy}</span>
                <span className="atelier-sheet__foot">
                  <span>{sheet.foot}</span>
                  <span>{isActive ? "OPEN ↗" : "SELECT"}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="atelier-folder__pocket" aria-hidden="true">
          <span>DIGITAL FITTING ROOM · PROCESS DOSSIER</span>
          <span>DRAG A SHEET OUT · TAP TO READ</span>
        </div>
      </div>

      <div className="atelier-deck-tabs" role="tablist" aria-label="Dossier sheets">
        {sheets.map((sheet, index) => (
          <button
            key={sheet.number}
            type="button"
            role="tab"
            aria-selected={activeIndex === index}
            className={`atelier-deck-tab${activeIndex === index ? " is-active" : ""}`}
            onClick={() => setActiveIndex(index)}
          >
            <span>{sheet.number}</span>
            <strong>{sheet.title}</strong>
          </button>
        ))}
      </div>

      {openSheet && openIndex !== null ? (
        <div
          className="atelier-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpenIndex(null);
          }}
        >
          <div
            className="atelier-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="atelier-modal-title"
          >
            <div className="atelier-modal__head">
              <span>{openSheet.fileLabel} — SHEET {openSheet.number}/{String(sheets.length).padStart(2, "0")}</span>
              <button
                ref={closeBtnRef}
                type="button"
                className="atelier-modal__close"
                aria-label="Close dossier sheet"
                onClick={() => setOpenIndex(null)}
              >
                CLOSE ×
              </button>
            </div>
            <div className="atelier-modal__body">
              <p className="atelier-modal__eyebrow">{openSheet.number} // {openSheet.title}</p>
              <h3 id="atelier-modal-title">{openSheet.heading}</h3>
              <p className="atelier-modal__copy">{openSheet.copy}</p>
              <div className="atelier-modal__images">
                {openSheet.images.map((image) => (
                  <figure className={`atelier-modal__image is-${image.fit}`} key={image.src}>
                    <img src={image.src} alt={image.alt} loading="lazy" decoding="async" />
                    <figcaption>{image.label}</figcaption>
                  </figure>
                ))}
              </div>
              <ul className="atelier-modal__list">
                {openSheet.details.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className="atelier-modal__actions">
                <div className="atelier-modal__nav">
                  <button
                    type="button"
                    onClick={() => setOpenIndex((openIndex - 1 + sheets.length) % sheets.length)}
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenIndex((openIndex + 1) % sheets.length)}
                  >
                    Next →
                  </button>
                </div>
                <span className="atelier-modal__foot">{openSheet.foot}</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
