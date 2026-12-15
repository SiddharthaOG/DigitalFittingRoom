export const SWATCHES = [
  { id: "bone", label: "Bone", color: "#F4F4F0" },
  { id: "rust", label: "Rust", color: "#9B3A31" },
  { id: "dark-olive", label: "Dark Olive", color: "#3A3631" },
] as const;

export const DEFAULT_GARMENT_COLOR = "#3A3631";

export type GarmentSwatch = (typeof SWATCHES)[number];
