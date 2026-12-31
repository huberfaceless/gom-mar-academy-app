import assert from 'node:assert/strict';
import { drawFrame, type Scene, type Style } from '../src/utils/pinMotion';

const scene: Scene = {
  title: 'Ruch na co dzień', subtitle: 'Drei Ideen', brand: 'TEST', accent: '#08796c',
  points: ['Spazieren', 'Schwimmen', 'Radfahren'],
  photo: {} as HTMLCanvasElement, poster: {} as HTMLCanvasElement,
};
function frame(style: Style, time: number) {
  const events: unknown[][] = [];
  const context = new Proxy({
    measureText: (s: string) => ({ width: s.length * 52 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    drawImage: (img: unknown, ...args: number[]) => events.push([img === scene.poster ? 'poster' : 'photo', ...args]),
  }, { get: (obj, key) => Reflect.get(obj, key) ?? ((...args: unknown[]) => events.push([key, ...args])) });
  drawFrame({ width: 540, height: 810, getContext: () => context } as unknown as HTMLCanvasElement, scene, style, time);
  return events;
}
const templates: Style[] = ['zoom', 'type', 'steps', 'split', 'focus', 'curtain'];
const signatures = new Set<string>();
for (const style of templates) {
  const middle = frame(style, .3);
  assert.deepEqual(middle, frame(style, .3));
  assert.notDeepEqual(frame(style, 0), middle);
  assert.ok(middle.some(([op, text]) => op === 'fillText' && text === scene.brand));
  assert.deepEqual(frame(style, 1).at(-2), ['poster', 0, 0]);
  signatures.add(JSON.stringify(middle));
}
assert.equal(signatures.size, templates.length);
assert.ok(frame('steps', .55).some(([op, text]) => op === 'fillText' && text === 'Radfahren'));
console.log('Sechs Animationsvorlagen, Markenangabe, reproduzierbare Vorschau und Original-Schlussbild geprüft.');
