const MOBILE_YAW_LIMIT = 0.35;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function computeStudyYaw(
  elapsedTime: number,
  mouseX: number,
  reducedMotion: boolean,
  boundedYaw: boolean,
) {
  if (reducedMotion) {
    return clamp(mouseX * 0.18, -MOBILE_YAW_LIMIT, MOBILE_YAW_LIMIT);
  }
  if (boundedYaw) {
    return clamp(
      Math.sin(elapsedTime * 0.45) * 0.28 + mouseX * 0.07,
      -MOBILE_YAW_LIMIT,
      MOBILE_YAW_LIMIT,
    );
  }
  return elapsedTime * 0.16 + mouseX * 0.18;
}
