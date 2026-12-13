import { Sparkles } from "@react-three/drei";

export function Fragments() {
  return (
    <Sparkles
      count={26}
      position={[0, 0.45, -1.65]}
      scale={[8.5, 4.8, 3.5]}
      size={0.55}
      speed={0.08}
      opacity={0.12}
      color="#c6aa7d"
      noise={0.35}
    />
  );
}
