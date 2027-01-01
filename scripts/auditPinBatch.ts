import assert from 'node:assert/strict';
import type { PinterestPin, PinVideo } from '../src/types/contentEngine';
import { campaignMix, canAnimate, suggestedStyle, renderBatch } from '../src/utils/pinMix';

const pin = (angle: PinterestPin['angle'], extra = {}) =>
  ({ id: angle, angle, status: 'DRAFT', ...extra } as PinterestPin);
const pins = [pin('problem'), pin('solution'), pin('mistake'), pin('list', {bulletPoints:['One']}), pin('curiosity'), pin('example')];
assert.deepEqual(pins.map(suggestedStyle), ['focus','type','curtain','steps','zoom','split']);
assert.equal(suggestedStyle(pin('list', {bulletPoints:[' ']})), 'type');
const signal = new AbortController().signal;
const choices = new Map<number, PinVideo['style']>([[0,'type'],[3,'steps']]);
const calls: number[] = [];
const render = async (p: PinterestPin, style: PinVideo['style'], i: number): Promise<PinVideo> => {
  calls.push(i);
  return { id:p.id, style, seconds:10 };
};
for (const extra of [{video:{id:'saved'}}, {publishedAt:'2027-01-01'}, {status:'QUEUED'}, {status:'PUBLISHED'}, {status:'UNKNOWN'}]) {
  const locked = pin('example', extra);
  assert.equal(canAnimate(locked), false);
  await assert.rejects(renderBatch([locked], choices, signal, render));
}
await assert.rejects(renderBatch(pins, new Map([[0,'steps']]), signal, render));
assert.deepEqual(calls, []);
const result = await renderBatch(pins, choices, signal, render);
assert.deepEqual(calls, [0,3]);
assert.equal(result[0].video?.style,'type');
assert.equal(result[3].video?.style,'steps');
assert.equal(result[1],pins[1]);
await assert.rejects(renderBatch(pins, choices, signal, async (p,s,i) => {
  if (i === 3) throw new Error('upload');
  return render(p,s,i);
}), /upload/);
const abort = new AbortController();
calls.length = 0;
await assert.rejects(renderBatch(pins, choices, abort.signal, async (p,s,i) => {
  abort.abort();
  return render(p,s,i);
}), {name:'AbortError'});
assert.deepEqual(calls,[0]);
assert.ok(pins.every(p => !p.video));
console.log('Pin batch PASS');

assert.deepEqual([...campaignMix(pins)], [1,3,5]);
const saved = { id: 'existing', style: 'zoom', seconds: 10 } as const;
const mixed = pins.map((p,i) => [0,1,3,5].includes(i) ? {...p, video:saved} : p);
assert.equal(campaignMix(mixed,3).size,0);
assert.deepEqual([...campaignMix(mixed,6)], [2,4]);
assert.deepEqual([...campaignMix([{...pins[0],video:saved}, ...pins.slice(1)], 2)], [5]);
for (let mask=0; mask<64; mask++) {
  const sample = pins.map((p,i) => mask & (1<<i) ? {...p,video:saved} : i===2 ? pin('mistake',{status:'scheduled'}) : p);
  const existing = sample.filter(p=>p.video).length;
  for (let total=0; total<=6; total++) {
    const plan = campaignMix(sample,total);
    assert.equal(plan.size, Math.min(sample.filter(canAnimate).length, Math.max(0,total-existing)));
    for (const i of plan) assert.ok(canAnimate(sample[i]));
  }
}
console.log('Campaign mix PASS');
