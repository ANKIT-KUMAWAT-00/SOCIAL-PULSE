export function movingAverage(values: number[], windowSize = 3): number[] {
  return values.map((_, idx) => {
    const start = Math.max(0, idx - Math.floor(windowSize / 2));
    const end = Math.min(values.length, idx + Math.ceil(windowSize / 2));
    const slice = values.slice(start, end);
    return slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  });
}

export function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function momentumBadgeStyle(status?: string): string {
  switch (status) {
    case "SURGING":
      return "border-teal/50 text-teal bg-teal/10";
    case "RISING":
      return "border-ion/50 text-ion bg-ion/10";
    case "COOLING":
      return "border-rose/50 text-rose bg-rose/10";
    default:
      return "border-amber/50 text-amber bg-amber/10";
  }
}
