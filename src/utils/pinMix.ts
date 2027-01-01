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
