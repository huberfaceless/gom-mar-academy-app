import type { PinterestPin, PinVideo, ProjectSettings } from '../types/contentEngine';
import { normalizePinDesign } from './pinterestDesign';
import { suggestedStyle } from './pinMix';

export const brandFonts = { sans: 'Arial, sans-serif', serif: 'Georgia, serif', modern: 'Trebuchet MS, sans-serif' };
export const motions = ['auto','zoom','type','steps','split','focus','curtain'] as const;
export type BrandProfile = {
  background: string; foreground: string; accent: string;
  font: keyof typeof brandFonts; logo: string;
  motion: typeof motions[number]; seconds: PinVideo['seconds']; videoPercent: number;
};
export const initialBrand: BrandProfile = {
  background:'#faf7ef', foreground:'#152d36', accent:'#08796c', font:'sans', logo:'',
  motion:'auto', seconds:10, videoPercent:50,
};

export function brandProfile(settings: Pick<ProjectSettings,'pinBrand'>) {
  const b = settings.pinBrand;
  if (!b || typeof b !== 'object') return null;
  const colors = normalizePinDesign(b)!;
  const profile: BrandProfile = {
    background: colors.background, foreground: colors.foreground, accent: colors.accent,
    font: typeof b.font === 'string' && Object.hasOwn(brandFonts,b.font) ? b.font : 'sans',
    logo: typeof b.logo === 'string' && b.logo.length <= 36000 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(b.logo) ? b.logo : '',
    motion: motions.includes(b.motion) ? b.motion : 'auto',
    seconds: [6,10,15].includes(b.seconds) ? b.seconds : 10,
    videoPercent: [0,25,50,75,100].includes(b.videoPercent) ? b.videoPercent : 50,
  };
  return profile;
}

export function projectMotion(pin: PinterestPin, profile: BrandProfile | null) {
  if (!profile || profile.motion === 'auto' || (profile.motion === 'steps' && !pin.bulletPoints?.some(p=>p.trim()))) return suggestedStyle(pin);
  return profile.motion;
}

export async function compactLogo(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2_000_000) throw new Error('format');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 72;
    const ctx = canvas.getContext('2d')!;
    const scale = Math.min(120/bitmap.width,72/bitmap.height);
    const w = bitmap.width*scale, h = bitmap.height*scale;
    ctx.drawImage(bitmap,(120-w)/2,(72-h)/2,w,h);
    const logo = canvas.toDataURL('image/png');
    if (logo.length > 36000) throw new Error('size');
    return logo;
  } finally { bitmap.close(); }
}
