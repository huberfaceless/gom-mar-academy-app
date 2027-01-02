import { brandFonts, brandProfile } from './pinBrandProfile';
import type { PinterestPin, ProjectSettings } from '../types/contentEngine';
import { pinBrandText } from './pinBranding';
import { renderPinToCanvas } from './pinterestCanvasRenderer';
import { normalizePinDesign, colorContrast } from './pinterestDesign';

export type Style = 'zoom' | 'type' | 'steps' | 'split' | 'focus' | 'curtain';
export type Duration = 6 | 10 | 15;
const W = 1080, H = 1620, fps = 24;
const ease = (n: number) => 1 - (1 - Math.min(1, Math.max(0, n))) ** 3;
function surface() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return canvas;
}

export async function preparePin(pin: PinterestPin, settings: ProjectSettings) {
  const poster = surface(), photo = surface();
  const profile = brandProfile(settings);
  let logo: HTMLImageElement | undefined;
  let accent = '#0f766e';
  await document.fonts.ready;
  await renderPinToCanvas(poster, pin, settings, {
    captureLogo: image => { logo = image; },
    captureBackdrop: (canvas, color) => {
      photo.getContext('2d')!.drawImage(canvas, 0, 0);
      accent = profile?.accent || normalizePinDesign(pin.design)?.accent || color;
    },
  });
  const points = (pin.bulletPoints || []).map(s => s.trim()).filter(Boolean).slice(0, 4);
  const title = pin.title.trim();
  const brand = pinBrandText(pin, settings);
  const subtitle = pin.subHook?.trim() || '';
  return { poster, photo, accent, points, title, brand, subtitle,
    ...(profile ? { family: brandFonts[profile.font], logo } : {}) };
}
export type Scene = Awaited<ReturnType<typeof preparePin>>;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, size: number, rows: number, family = 'Arial, sans-serif') {
  let lines: string[];
  do {
    ctx.font = `bold ${size}px ${family}`;
    lines = [''];
    for (const word of text.split(/\s+/)) {
      const current = lines.length - 1;
      const next = (lines[current] + ' ' + word).trim();
      if (lines[current] && ctx.measureText(next).width > width) lines.push(word);
      else lines[current] = next;
    }
    if (lines.length <= rows || size <= 30) break;
    size -= 4;
  } while (true);
  if (lines.length > rows) lines[rows - 1] += '…';
  return { lines: lines.slice(0, rows), step: size * 1.12 };
}

// Draw from normalized time. The encoder and the scrubber share this exact composition.
export function drawFrame(canvas: HTMLCanvasElement, scene: Scene, style: Style, t: number) {
  const c = canvas.getContext('2d')!;
  const { photo, poster, title, accent, brand, points, subtitle } = scene;
  c.save();
  c.scale(canvas.width / W, canvas.height / H);
  const center = style === 'focus';
  const split = style === 'split';
  const steps = style === 'steps';
  const zoom = style === 'zoom' ? 1 + .19 * t : 1.09;
  const drift = style === 'type' ? .5 : .12 + .8 * t;
  c.drawImage(photo, (1 - zoom) * W * drift, (1 - zoom) * H / 2, W * zoom, H * zoom);
  const shade = c.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(5,15,24,.65)');
  shade.addColorStop(.28, center || steps ? 'rgba(5,15,24,.60)' : 'rgba(5,15,24,.12)');
  shade.addColorStop(.58, 'rgba(5,15,24,.84)');
  shade.addColorStop(1, '#07151e');
  c.fillStyle = shade;
  c.fillRect(0, 0, W, H);
  if (split) {
    c.fillStyle = '#07151e';
    c.fillRect(0, 680 + 150 * (1 - ease(t * 5)), W, H);
  }
  c.fillStyle = '#fff';
  const family = scene.family || 'Arial, sans-serif';
  c.font = `bold 34px ${family}`;
  if (scene.logo) c.drawImage(scene.logo,76,45,120,72);
  c.fillText(brand, scene.logo ? 216 : 76, 110, scene.logo ? 788 : 928);
  c.fillStyle = accent;
  c.fillRect(76, 142, 160 + 768 * ease(t * 2), 10);
  if (center) {
    c.save();
    c.translate(540, 800);
    c.scale(.83 + .17 * ease(t * 4), .83 + .17 * ease(t * 4));
    c.fillStyle = 'rgba(5,15,24,.89)';
    c.beginPath(); c.arc(0, 0, 490, 0, 2 * Math.PI); c.fill();
    c.strokeStyle = accent; c.lineWidth = 12;
    c.beginPath(); c.arc(0, 0, 480, -Math.PI / 2, 2 * Math.PI * ease(t * 1.55) - Math.PI / 2); c.stroke();
    c.restore();
  }
  c.textAlign = center ? 'center' : 'left';
  const width = center ? 760 : 928;
  const heading = wrap(c, title, width, steps ? 76 : center ? 88 : 102, steps ? 4 : 5,family);
  const middle = steps ? 486 : center ? 800 : 1070;
  const start = middle - heading.lines.length * heading.step / 2 + heading.step * .78;
  c.fillStyle = '#fff';
  heading.lines.forEach((line, i) => {
    const p = ease((t - (style === 'type' ? i * .075 : 0)) * 6);
    c.save();
    if (style === 'type') {
      c.globalAlpha = i === 0 ? 1 : p;
      c.translate((1 - p) * 145, 0);
    } else if (style === 'curtain') {
      c.beginPath(); c.rect(0, 0, W * (.32 + .68 * p), H); c.clip();
    } else c.translate(0, 48 * (1 - p));
    c.fillText(line, center ? 540 : 76, start + i * heading.step, width);
    c.restore();
  });
  if (steps) {
    points.forEach((point, i) => {
      const p = ease((t - .08 - i * .115) * 7);
      c.save(); c.globalAlpha = p; c.translate(76, 788 + i * 165 + 42 * (1 - p));
      c.fillStyle = accent; c.beginPath(); c.arc(42, 0, 42, 0, Math.PI * 2); c.fill();
      c.fillStyle = colorContrast(accent, '#ffffff') > 4.5 ? '#fff' : '#000';
      c.font = 'bold 40px Arial'; c.fillText(String(i + 1), 30, 14);
      c.fillStyle = '#fff';
      const item = wrap(c, point, 800, 44, 2,family);
      item.lines.forEach((line, j) => c.fillText(line, 118, 12 + j * item.step, 800));
      c.restore();
    });
  } else if (subtitle) {
    c.globalAlpha = ease((t - .32) * 6);
    const sub = wrap(c, subtitle, 920, 48, 2,family);
    sub.lines.forEach((line, j) => c.fillText(line, center ? 540 : 76, 1420 + j * sub.step, 920));
    c.globalAlpha = 1;
  }
  // Resolve to the original project layout, including its CTA, for the last quarter.
  const reveal = ease((t - .60) / .16);
  if (style === 'curtain' || split) {
    c.beginPath();
    if (split) c.rect(0, H * (1 - reveal), W, H);
    else c.rect(0, 0, W * reveal, H);
    c.clip();
  } else c.globalAlpha = reveal;
  c.drawImage(poster, 0, 0);
  c.restore();
}

export async function exportPin(scene: Scene, style: Style, seconds: Duration, signal: AbortSignal,
  progress: (percent: number) => void) {
  const { Output, Mp4OutputFormat, CanvasSource, BufferTarget, canEncodeVideo } = await import('mediabunny');
  const bitrate = 5_000_000;
  if (!await canEncodeVideo('avc', { width: W, height: H, bitrate })) throw new Error('unsupported');
  signal.throwIfAborted();
  const canvas = surface();
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  try {
    await output.start();
    const frames = seconds * fps;
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      drawFrame(canvas, scene, style, i / frames);
      await video.add(i / fps, 1 / fps);
      if (i % 6 === 0) {
        progress(Math.floor(100 * i / frames));
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    await output.finalize();
    signal.throwIfAborted();
    if (!output.target.buffer?.byteLength) throw new Error('empty');
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  }
}
