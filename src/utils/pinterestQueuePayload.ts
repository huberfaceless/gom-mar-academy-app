import type { PublishingJob } from '../types/contentEngine';

// Leave room for title, description, document fields and Firestore encoding overhead.
export const MAX_QUEUE_IMAGE_CHARS = 780_000;
const MAX_QUEUE_DOCUMENT_BYTES = 950_000;

export function assertQueueDocumentFits(value: unknown): void {
  const serialized = JSON.stringify(value);
  if (new TextEncoder().encode(serialized).length > MAX_QUEUE_DOCUMENT_BYTES) {
    throw new Error('Die Bild- oder Inhaltsdaten sind für die Warteschlange zu groß. Bitte ein kleineres Bild verwenden. (document-too-large)');
  }
  const check = (item: unknown, inArray = false): void => {
    if (Array.isArray(item)) {
      if (inArray) throw new Error('Die Auftragsdaten enthalten verschachtelte Listen. Bitte die Keywords des Pins prüfen. (nested-array)');
      item.forEach(entry => check(entry, true));
    } else if (item && typeof item === 'object') {
      Object.values(item).forEach(entry => check(entry));
    }
  };
  check(JSON.parse(serialized));
}

async function compactInlineImage(source: string): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => { img.onload = null; img.onerror = null; reject(new Error('Das Pin-Bild konnte nicht rechtzeitig vorbereitet werden. Bitte erneut versuchen.')); }, 15000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new Error('Das hochgeladene Pin-Bild ist nicht lesbar. Bitte erneut als JPG oder PNG auswählen.')); };
    img.src = source;
  });
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 1080 / image.naturalWidth, 1620 / image.naturalHeight);
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Das Pin-Bild konnte nicht für die Warteschlange vorbereitet werden.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.92, 0.84, 0.74, 0.62, 0.5]) {
    const result = canvas.toDataURL('image/jpeg', quality);
    if (result.startsWith('data:image/jpeg;base64,') && result.length <= MAX_QUEUE_IMAGE_CHARS) return result;
  }
  throw new Error('Das Pin-Bild bleibt für die Warteschlange zu groß. Bitte ein kleineres Bild auswählen. (document-too-large)');
}

export async function preparePinterestQueuePayload(payload: NonNullable<PublishingJob['payload']>): Promise<NonNullable<PublishingJob['payload']>> {
  const result = { ...payload };
  if (result.video != null) {
    delete result.imageUrl;
    delete result.imageBase64;
  }
  // Old/AI-generated keyword lists can contain nested arrays; Firestore rejects those.
  if (Array.isArray(result.tags)) result.tags = result.tags.flat(Infinity).filter((tag): tag is string => typeof tag === 'string');
  if (result.imageUrl && /^https?:\/\//i.test(result.imageUrl)) {
    // The publisher uses this URL; an additional inline copy is unused.
    delete result.imageBase64;
  } else {
    const inline = result.imageBase64 || (result.imageUrl?.startsWith('data:image/') ? result.imageUrl : '');
    if (inline) {
      const dataUrl = inline.startsWith('data:') ? inline : `data:image/png;base64,${inline}`;
      if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(dataUrl)) {
        throw new Error('Das Pin-Bild hat ein ungültiges Datenformat. Bitte als JPG oder PNG erneut auswählen. (invalid-image)');
      }
      result.imageBase64 = dataUrl.length > MAX_QUEUE_IMAGE_CHARS || dataUrl.startsWith('data:image/webp;')
        ? await compactInlineImage(dataUrl) : dataUrl;
      delete result.imageUrl;
    }
  }
  assertQueueDocumentFits(result);
  return result;
}

export function pinterestBase64Media(image: string): { source_type: 'image_base64'; content_type: string; data: string } {
  const match = image.match(/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (image.startsWith('data:') && !match) throw new Error('Das gespeicherte Pin-Bild hat ein nicht unterstütztes Datenformat.');
  return { source_type: 'image_base64', content_type: match?.[1] || 'image/png', data: match?.[2] || image };
}
