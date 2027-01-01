import { createHash } from 'node:crypto';
import { GoogleAuth } from 'google-auth-library';
import { publishMediaOnce, PinUncertain } from './instagramPublishingGuard.js';
import { pinterestApiBase, type PinterestEnvironment } from '../src/utils/pinterestEnvironment.js';
import { resolvePinterestTargetUrl } from '../src/utils/pinterestTargetUrl.js';
import type { PublishingJob } from '../src/types/contentEngine.js';

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
async function credential() {
  const token = await auth.getAccessToken();
  if (!token) throw new Error('Zugriff fehlt');
  return token;
}
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
export function objectName(uid: string, id: string) {
  if (!uid || typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw new Error('Ungültige Video-ID');
  return encodeURIComponent('pin-videos/' + digest(uid) + '/' + id + '.mp4');
}
export function videoBuckets(project: string, env = process.env) {
  const dedicated = env.PIN_VIDEO_BUCKET?.trim();
  if (dedicated) return [encodeURIComponent(dedicated)];
  const previous = env.FIREBASE_STORAGE_BUCKET?.trim() || env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || project + '.firebasestorage.app';
  return [...new Set([env.LESSON_AUDIO_BUCKET?.trim() || previous, previous])].map(encodeURIComponent);
}
export class VideoStorageError extends Error {}
const limit = 16 * 1024 * 1024;
export async function validateVideo(bytes: Buffer) {
  if (!Buffer.isBuffer(bytes) || bytes.length > limit || bytes.toString('ascii', 4, 8) !== 'ftyp') throw new Error('MP4 erforderlich');
  const { Input, MP4, BufferSource } = await import('mediabunny');
  const input = new Input({ formats: [MP4], source: new BufferSource(bytes) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || (await input.getTracks()).length !== 1 || await track.getCodec() !== 'avc'
      || await track.getDisplayWidth() !== 1080 || await track.getDisplayHeight() !== 1620
      || ![6,10,15].includes(Math.round(await input.computeDuration()))) throw new Error('Ungültiges Pin-Format');
  } finally { input.dispose(); }
}
export async function saveVideo(project: string, uid: string, bytes: Buffer) {
  await validateVideo(bytes);
  try { return await storeValidatedVideo(project,uid,bytes); }
  catch (error) {
    if (error instanceof VideoStorageError) throw error;
    throw new VideoStorageError('unavailable');
  }
}
async function storeValidatedVideo(project: string, uid: string, bytes: Buffer) {
  const id = digest(bytes);
  const url = 'https://storage.googleapis.com/upload/storage/v1/b/' + videoBuckets(project)[0] + '/o?uploadType=media&ifGenerationMatch=0&name=' + objectName(uid,id);
  const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await credential(), 'Content-Type': 'video/mp4' },
    body: new Uint8Array(bytes), redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!res.ok && res.status !== 412) throw new VideoStorageError(String(res.status));
  return id;
}
export async function readVideo(project: string, uid: string, id: string) {
  const name = objectName(uid,id);
  const token = await credential();
  for (const bucket of videoBuckets(project)) {
    const url = 'https://storage.googleapis.com/storage/v1/b/' + bucket + '/o/' + name + '?alt=media';
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (res.status === 404) continue;
    if (!res.ok || Number(res.headers.get('content-length')) > limit) throw new Error('Video fehlt');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > limit || digest(bytes) !== id) throw new Error('Video beschädigt');
    return bytes;
  }
  throw new Error('Video fehlt');
}

const failureMessages = {
  registration: 'Pinterest konnte den Video-Upload nicht registrieren.',
  upload: 'Die MP4-Datei konnte nicht an Pinterest übertragen werden.',
  status: 'Der Verarbeitungsstatus des Videos konnte nicht abgerufen werden.',
  rejected: 'Pinterest hat die Verarbeitung des Videos als fehlgeschlagen gemeldet.',
  pending: 'Pinterest hat die Verarbeitung noch nicht bestätigt. Es wurde kein Pin angefordert. Ein weiterer Versuch mit derselben Pinnwand prüft den Upload erneut und erstellt den Pin bei Erfolg.',
  cache: 'Der Upload-Status konnte nicht gespeichert oder gelesen werden. Es wurde kein Pin angefordert.',
  storage: 'Das gespeicherte Pin-Video konnte nicht geladen werden.',
};
class MediaError extends Error {
  constructor(readonly phase: keyof typeof failureMessages) { super(failureMessages[phase]); }
}

type MediaApi = (path: string, body?: object) => Promise<any>;
async function transfer(api: MediaApi, bytes: Buffer) {
  const { media_id, upload_url, upload_parameters } = await api('/media', { media_type: 'video' }).catch(() => { throw new MediaError('registration'); });
  const url = new URL(upload_url);
  if (!/^\d+$/.test(media_id) || url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^pinterest-media-upload\.s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/.test(url.hostname)) throw new Error('Upload abgelehnt');
  const form = new FormData();
  for (const [key,value] of Object.entries(upload_parameters)) {
    if (typeof value !== 'string' || key === 'file') throw new Error('Uploadparameter ungültig');
    form.append(key,value);
  }
  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }), 'pin.mp4');
  const response = await fetch(url, { method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Upload fehlgeschlagen');
  return String(media_id);
}

// Only the server can access this collection. Keep the upload separate from the
// permanent publication reservation so a pending video never blocks a later check.
function mediaCheckpoint(project: string, uid: string, env: PinterestEnvironment, board: string, pin: string, video: string) {
  const key = digest(JSON.stringify([uid,env,board,pin,video]));
  const db = encodeURIComponent(process.env.FIREBASE_DATABASE_ID || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/${db}/documents/academyPinterestPendingMedia/${key}`;
  async function request(method: string, fields?: object) {
    try {
      const response = await fetch(url, {
        method, headers: { Authorization: 'Bearer ' + await credential(), 'Content-Type': 'application/json' },
        body: fields ? JSON.stringify({fields}) : undefined, signal: AbortSignal.timeout(10000), redirect: 'error',
      });
      if (response.status === 404 && method !== 'PATCH') return;
      if (!response.ok) throw new MediaError('cache');
      if (method === 'GET') return (await response.json()).fields;
    } catch { throw new MediaError('cache'); }
  }
  return {
    async load(): Promise<string | undefined> {
      const fields = await request('GET');
      const id = fields?.mediaId?.stringValue;
      if (Date.parse(fields?.expiresAt?.timestampValue) > Date.now() && typeof id === 'string' && /^\d+$/.test(id)) return id;
    },
    save: (id: string) => request('PATCH', {
      mediaId: { stringValue: id },
      expiresAt: { timestampValue: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
    }),
    clear: () => request('DELETE').catch(() => undefined),
  };
}

// Poll the same upload for up to two minutes. Never repeat the Pin creation request.
export async function uploadMedia(api: MediaApi, bytes: Buffer | (() => Promise<Buffer>),
  pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms)),
  checkpoint?: ReturnType<typeof mediaCheckpoint>) {
  const saved = await checkpoint?.load();
  let mediaId = saved;
  if (!mediaId) {
    try { mediaId = await transfer(api,typeof bytes === 'function' ? await bytes() : bytes); }
    catch (error) { throw error instanceof MediaError ? error : new MediaError('upload'); }
    await checkpoint?.save(mediaId);
  }
  const deadline = Date.now() + 120_000;
  for (let i = 0; i < 27; i++) {
    const delay = i < 5 ? 2000 : 5000;
    if (Date.now() + delay > deadline) break;
    await pause(delay);
    let status: unknown;
    try { status = (await api('/media/' + mediaId)).status; }
    catch { throw new MediaError('status'); }
    if (status === 'succeeded') return mediaId;
    if (status === 'failed') {
      await checkpoint?.clear();
      throw new MediaError('rejected');
    }
    if (saved && (status === 'registered' || status === 'processing')) throw new MediaError('pending');
    if (status !== 'registered' && status !== 'processing') throw new MediaError('status');
  }
  throw new MediaError('pending');
}

export async function publishVideo(project: string, uid: string, token: string | undefined, env: PinterestEnvironment, pinId: string, data: NonNullable<PublishingJob['payload']>) {
  try {
    // https://developer.pinterest.com/docs/developer-tools/sandbox/ — Sandbox limitations
    if (env === 'sandbox') return { success: false, status: 'FAILED' as const, phase: 'sandboxVideo',
      error: 'Pinterest unterstützt keine Video-Pins in der Sandbox.' };
    if (!token || !pinId || !data.video || !data.title || !data.boardId || !/^\d+$/.test(data.boardId)) throw new Error();
    const id = data.video.id;
    objectName(uid,id);
    const link = resolvePinterestTargetUrl(data.targetUrl);
    const api = async (path: string, body?: object) => {
      const res = await fetch(pinterestApiBase(env) + path, { method: body ? 'POST' : 'GET', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error('Pinterest-Fehler');
      return res.json();
    };
    const checkpoint = mediaCheckpoint(project, uid, env, data.boardId, pinId, id);
    const published = await publishMediaOnce(project, uid, JSON.stringify([env,pinId,id]),
      async () => uploadMedia(api, () => readVideo(project,uid,id).catch(() => { throw new MediaError('storage'); }), undefined, checkpoint),
      async media_id => {
        const pin = await api('/pins', { board_id: data.boardId, title: data.title.slice(0,100),
          description: (data.description || '').slice(0,500), ...(link ? { link } : {}),
          media_source: { source_type: 'video_id', media_id, cover_image_key_frame_time: 0 } });
        if (!/^\d+$/.test(pin.id)) throw new Error();
        return { id: String(pin.id), url: 'https://www.pinterest.com/pin/' + pin.id + '/' };
      }, credential, 'Pinterest');
    await checkpoint.clear();
    return { success: true, status: 'PUBLISHED' as const, publishedUrl: published.url, externalId: published.id };
  } catch (e) {
    return { success: false, status: 'FAILED' as const, publicationUncertain: e instanceof PinUncertain,
      phase: e instanceof MediaError ? e.phase : undefined,
      error: e instanceof PinUncertain || e instanceof MediaError ? e.message : 'Pinterest-Video konnte nicht veröffentlicht werden. Verbindung, Video und Pinnwand prüfen.' };
  }
}
