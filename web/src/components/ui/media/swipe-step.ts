export function clampToOneStep(start: number, selected: number, count: number, forward: boolean): number | null {
  if (count < 2) return null
  const steps = forward ? (selected - start + count) % count : (start - selected + count) % count
  if (steps <= 1) return null
  return forward ? (start + 1) % count : (start - 1 + count) % count
}
