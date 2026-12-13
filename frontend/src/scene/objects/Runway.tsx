export function Runway() {
  return <group position={[0, -2.3, -1]}>
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[7, 16]} /><meshStandardMaterial color="#171817" roughness={.8} metalness={.15} /></mesh>
    {[-1.7, 1.7].map((x) => <mesh key={x} position={[x, .015, -1]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[.012, 13]} /><meshBasicMaterial color="#b9a17a" transparent opacity={.55} />
    </mesh>)}
    {Array.from({ length: 8 }, (_, i) => <mesh key={i} position={[0, .02, -i * 1.7 + 3]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[3.4, .012]} /><meshBasicMaterial color="#8e887c" transparent opacity={.16} />
    </mesh>)}
  </group>;
}
