// Pick the centre of each equal-sized interval so videos are spread across the campaign.
export function videoPositions(total: number, count: number) {
  if (!Number.isInteger(count) || count < 0 || count > total) throw new RangeError();
  return new Set(Array.from({ length: count }, (_, i) => Math.floor((i + 0.5) * total / count)));
}

import type { PinterestPin, PinVideo } from '../types/contentEngine';
import { isEditablePinterestTarget } from './pinterestTargetUrl';

const defaults: Record<PinterestPin['angle'], PinVideo['style']> = {
  problem: 'focus', solution: 'type', mistake: 'curtain',
  list: 'steps', curiosity: 'zoom', example: 'split',
};

export function canAnimate(pin: PinterestPin) {
  return !pin.video && !pin.publishedAt && isEditablePinterestTarget(pin.status);
}

export function hasSteps(pin: PinterestPin) {
  return !!pin.bulletPoints?.some(point => point.trim());
}

export function suggestedStyle(pin: PinterestPin) {
  if (pin.angle === 'list' && !hasSteps(pin)) return 'type';
  return defaults[pin.angle] ?? 'zoom';
}

// Only commit after the whole selection has rendered successfully.
export async function renderBatch(
  pins: PinterestPin[], choices: Map<number, PinVideo['style']>, signal: AbortSignal,
  render: (pin: PinterestPin, style: PinVideo['style'], index: number) => Promise<PinVideo>,
) {
  const next = pins.slice();
  for (const [index, style] of choices) {
    signal.throwIfAborted();
    const pin = pins[index];
    if (!pin || !canAnimate(pin) || (style === 'steps' && !hasSteps(pin))) throw new Error('invalid selection');
    const video = await render(pin, style, index);
    signal.throwIfAborted();
    next[index] = { ...pin, video };
  }
  return next;
}

// Target counts include existing videos. Spread additions over the campaign
// without changing any existing assignment or selecting a locked image.
export function campaignMix(pins: PinterestPin[], target = Math.ceil(pins.length / 2)) {
  const occupied: number[] = [];
  const available: number[] = [];
  pins.forEach((pin, i) => {
    if (pin.video) occupied.push(i);
    else if (canAnimate(pin)) available.push(i);
  });
  const result = new Set<number>();
  const count = Math.min(available.length, Math.max(0, target - occupied.length));
  if (!occupied.length) {
    for (const i of videoPositions(available.length, count)) result.add(available[i]);
    return result;
  }
  while (result.size < count) {
    const distance = (i: number) => Math.min(...occupied.map(j => Math.abs(j - i)));
    const best = available.reduce((a,b) => distance(a) >= distance(b) ? a : b);
    occupied.push(best);
    result.add(best);
  }
  return result;
}
