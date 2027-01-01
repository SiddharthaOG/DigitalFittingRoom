import { useEffect, useRef, useState } from "react";
import { Act2DigitalHuman } from "./components/Act2DigitalHuman";
import { Act3FittingSpace } from "./components/Act3FittingSpace";
import { ClosingFooter } from "./components/ClosingFooter";
import { CustomCursor } from "./components/CustomCursor";
import { EditorialContourCanvas } from "./components/EditorialContourCanvas";
import { GarmentView } from "./components/GarmentView";
import { HeroAct1 } from "./components/HeroAct1";
import { Loader } from "./components/Loader";
import { MarqueeStrip } from "./components/MarqueeStrip";
import { Navbar } from "./components/Navbar";
import { ProcessCards } from "./components/ProcessCards";
import { useEditorialMotion } from "./hooks/useEditorialMotion";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { useTryon } from "./hooks/useTryon";
import { DEFAULT_GARMENT_COLOR } from "./lib/palette";

export default function App() {
  const rootRef = useRef<HTMLElement>(null);
  const heroViewportRef = useRef<HTMLDivElement>(null);
  const bodyViewportRef = useRef<HTMLDivElement>(null);
  const [selectedColor, setSelectedColor] = useState(DEFAULT_GARMENT_COLOR);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loaderVisible, setLoaderVisible] = useState(true);
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();
  const {
    startTryon,
    checkTryonStatus,
    retrySameKey,
    retry,
    newAttempt,
    resetTryon,
    garments,
    garmentsLoading,
    garmentsError,
    ...tryon
  } = useTryon();

  useEditorialMotion({ root: rootRef, heroViewport: heroViewportRef, bodyViewport: bodyViewportRef }, loaderVisible, reducedMotion);

  useEffect(() => {
    if (!loaderVisible) rootRef.current?.focus({ preventScroll: true });
  }, [loaderVisible]);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const selectPhoto = (file: File) => setPhoto(file);

  return (
    <>
      {loaderVisible ? <Loader onComplete={() => setLoaderVisible(false)} /> : null}
      <main
        className="site-shell"
        ref={rootRef}
        id="top"
        tabIndex={-1}
        aria-hidden={loaderVisible}
        inert={loaderVisible}
      >
      <CustomCursor />
      <EditorialContourCanvas reducedMotion={reducedMotion} />
      <GarmentView
        heroViewportRef={heroViewportRef}
        bodyViewportRef={bodyViewportRef}
        color={selectedColor}
        reducedMotion={reducedMotion}
        isPaused={menuOpen}
      />
      <Navbar onMenuOpenChange={setMenuOpen} />
      <HeroAct1 viewportRef={heroViewportRef} activeColor={selectedColor} onColorChange={setSelectedColor} />
      <MarqueeStrip />
      <Act2DigitalHuman viewportRef={bodyViewportRef} />
      <ProcessCards />
      <Act3FittingSpace
        tryon={tryon}
        previewUrl={previewUrl}
        onPhotoSelect={selectPhoto}
        garments={garments}
        garmentsLoading={garmentsLoading}
        garmentsError={garmentsError}
        onStartTryon={startTryon}
        onCheckStatus={checkTryonStatus}
        onRetrySameKey={retrySameKey}
        onRetry={retry}
        onNewAttempt={newAttempt}
        onResetTryon={resetTryon}
      />
      <ClosingFooter />
      </main>
    </>
  );
}
