import { useEffect, useId, useRef } from "react";
import gsap from "gsap";
import { useReducedMotion } from "../hooks/useReducedMotion";

export function KineticTextRing() {
  const svgRef = useRef<SVGSVGElement>(null);
  const pathId = `kinetic-ring-${useId().replace(/:/g, "")}`;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || reducedMotion) return;
    const rotation = gsap.to(svg, {
      rotation: 360,
      duration: 28,
      repeat: -1,
      ease: "none",
      transformOrigin: "50% 50%",
    });
    return () => { rotation.kill(); };
  }, [reducedMotion]);

  return (
    <div className="kinetic-ring" aria-hidden="true">
      <svg ref={svgRef} viewBox="0 0 120 120">
        <defs>
          <path id={pathId} d="M 60,60 m -45,0 a 45,45 0 1,1 90,0 a 45,45 0 1,1 -90,0" />
        </defs>
        <text>
          <textPath href={`#${pathId}`}>DIGITAL FITTING ROOM • AXIAL TECHNOLOGIES • </textPath>
        </text>
      </svg>
      <span>AXIAL</span>
    </div>
  );
}
