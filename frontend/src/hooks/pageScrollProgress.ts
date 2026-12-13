export function getPageScrollProgress(): number {
  if (typeof window === "undefined") return 0;
  const scrollableDistance = Math.max(
    1,
    document.documentElement.scrollHeight - window.innerHeight,
  );
  return Math.min(1, Math.max(0, window.scrollY / scrollableDistance));
}
