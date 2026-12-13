import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { getPageScrollProgress } from "../hooks/pageScrollProgress";
import type { NarrativeEvent } from "../components/FittingRoomCanvas";
import { FloatingGarment } from "./objects/FloatingGarment";
import { Fragments } from "./objects/Fragments";
import { Runway } from "./objects/Runway";
import { DigitalForm } from "./objects/DigitalForm";

type Props = { photoReady: boolean; onNarrativeEvent: (event: NarrativeEvent) => void };
const ACT_RANGES = [0, .2, .5, .8, 1];
const CAMERA_POSITIONS = [
  new THREE.Vector3(0, .2, 8),
  new THREE.Vector3(0, .16, 7.95),
  new THREE.Vector3(0, .12, 7.8),
  new THREE.Vector3(0, .12, 7.8),
];
const CAMERA_TARGETS = [
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, .02, 0),
  new THREE.Vector3(0, .05, 0),
  new THREE.Vector3(0, .05, 0),
];

export function NarrativeScene({ photoReady, onNarrativeEvent }: Props) {
  const triggered = useRef({ session: false, tryon: false, poll: false });
  const target = useRef(new THREE.Vector3());

  useFrame(({ camera }) => {
    const progress = getPageScrollProgress();
    let section = 0;
    while (section < 3 && progress >= ACT_RANGES[section + 1]) section += 1;
    const span = ACT_RANGES[section + 1] - ACT_RANGES[section];
    const local = THREE.MathUtils.clamp((progress - ACT_RANGES[section]) / span, 0, 1);
    const blend = THREE.MathUtils.smoothstep(local, 0, 1);
    camera.position.lerpVectors(CAMERA_POSITIONS[section], CAMERA_POSITIONS[Math.min(section + 1, 3)], blend);
    target.current.lerpVectors(CAMERA_TARGETS[section], CAMERA_TARGETS[Math.min(section + 1, 3)], blend);
    camera.lookAt(target.current);

    if (progress >= .25 && photoReady && !triggered.current.session) {
      triggered.current.session = true;
      onNarrativeEvent({ name: "session", message: "POST /session - demo image preparation started." });
    }
    if (progress >= .55 && triggered.current.session && !triggered.current.tryon) {
      triggered.current.tryon = true;
      onNarrativeEvent({ name: "tryon", message: "POST /tryon - placeholder try-on request queued." });
    }
    if (progress >= .58 && triggered.current.tryon && !triggered.current.poll) {
      triggered.current.poll = true;
      onNarrativeEvent({ name: "poll", message: "GET /tryon/{session_id}/status - placeholder polling started." });
    }
  });

  return (
    <>
      <color attach="background" args={["#090909"]} />
      <fog attach="fog" args={["#090909", 10, 24]} />
      <Environment files="/environments/studio_small_03_1k.hdr" background={false} environmentIntensity={0.2} />
      <spotLight position={[4, 6, 5]} intensity={11} angle={0.48} penumbra={0.9} color="#fff0d8" />
      <spotLight position={[-4, 3, -4]} intensity={5.5} angle={0.62} penumbra={1} color="#c6aa7d" />
      <pointLight position={[0, -1, 4]} intensity={1.1} color="#e9ddc9" />
      <FloatingGarment />
      <Fragments />
      <Runway />
      <DigitalForm />
    </>
  );
}
