import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import * as THREE from "three";
import type { NarrativeEvent } from "../components/FittingRoomCanvas";
import { FloatingGarment } from "./objects/FloatingGarment";
import { Fragments } from "./objects/Fragments";
import { Runway } from "./objects/Runway";
import { DigitalForm } from "./objects/DigitalForm";

type Props = { photoReady: boolean; onNarrativeEvent: (event: NarrativeEvent) => void };
const ACT_RANGES = [0, .2, .5, .8, 1];
const CAMERA_POSITIONS = [
  new THREE.Vector3(0, .2, 8), new THREE.Vector3(1.6, .8, 7),
  new THREE.Vector3(-1.2, .4, 6.2), new THREE.Vector3(0, .1, 5.4),
];
const CAMERA_TARGETS = [
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(.2, .1, 0),
  new THREE.Vector3(0, .4, 0), new THREE.Vector3(0, .2, 0),
];

export function NarrativeScene({ photoReady, onNarrativeEvent }: Props) {
  const scroll = useScroll();
  const triggered = useRef({ session: false, tryon: false, poll: false });
  const target = useRef(new THREE.Vector3());

  useFrame(({ camera, clock }) => {
    const progress = scroll.offset;
    let section = 0;
    while (section < 3 && progress >= ACT_RANGES[section + 1]) section += 1;
    const span = ACT_RANGES[section + 1] - ACT_RANGES[section];
    const local = THREE.MathUtils.clamp((progress - ACT_RANGES[section]) / span, 0, 1);
    const blend = THREE.MathUtils.smoothstep(local, 0, 1);
    camera.position.lerpVectors(CAMERA_POSITIONS[section], CAMERA_POSITIONS[Math.min(section + 1, 3)], blend);
    target.current.lerpVectors(CAMERA_TARGETS[section], CAMERA_TARGETS[Math.min(section + 1, 3)], blend);
    camera.lookAt(target.current);
    camera.position.x += Math.sin(clock.elapsedTime * .12) * .012;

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

  return <>
    <color attach="background" args={["#090909"]} /><fog attach="fog" args={["#090909", 9, 22]} />
    <ambientLight intensity={1.15} />
    <spotLight position={[4, 7, 5]} intensity={34} angle={.42} penumbra={.8} color="#d8bd91" />
    <pointLight position={[-5, 1, -3]} intensity={13} color="#8e9a91" />
    <FloatingGarment /><Fragments /><Runway /><DigitalForm />
  </>;
}
