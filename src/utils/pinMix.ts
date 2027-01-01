// Pick the centre of each equal-sized interval so videos are spread across the campaign.
export function videoPositions(total: number, count: number) {
  if (!Number.isInteger(count) || count < 0 || count > total) throw new RangeError();
  return new Set(Array.from({ length: count }, (_, i) => Math.floor((i + 0.5) * total / count)));
}
