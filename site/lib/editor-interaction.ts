export type CuePlacement = {
  xPercent: number;
  yPercent: number;
};

const minPlacementPercent = 4;
const maxPlacementPercent = 96;

export function clampPlacementPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 50;
  }
  return Math.min(maxPlacementPercent, Math.max(minPlacementPercent, value));
}

export function clampCuePlacement(placement: CuePlacement): CuePlacement {
  return {
    xPercent: clampPlacementPercent(placement.xPercent),
    yPercent: clampPlacementPercent(placement.yPercent),
  };
}

/**
 * Stacks tracks upwards from the bottom of the picture. Each entry is the number of text lines
 * a track shows; the last entry is the track being placed, the others are below it.
 */
export function defaultCuePlacement(textLines: number[]): CuePlacement {
  const own = textLines.at(-1) ?? 1;
  const below = textLines.slice(0, -1);
  const extraLinesBelow = below.reduce((sum, lines) => sum + Math.max(0, lines - 1), 0);
  return clampCuePlacement({
    xPercent: 50,
    yPercent: 82 - below.length * 12 - extraLinesBelow * 8 - Math.max(0, own - 1) * 4,
  });
}

export function timelineMillisecondsFromPointer(
  clientX: number,
  left: number,
  width: number,
  durationMs: number,
): number {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(durationMs) || durationMs <= 0) {
    return 0;
  }
  const ratio = Math.min(1, Math.max(0, (clientX - left) / width));
  return Math.round(ratio * durationMs);
}
