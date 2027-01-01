import { GoogleAuth } from 'google-auth-library';
import { randomUUID } from 'node:crypto';
import { buildPublicationEntries, calendarDate, safeCalendarUrl, CALENDAR_PLATFORMS, type PublicationEntry, type PublicationCalendarData } from '../src/utils/publicationCalendar';
import { canUseContentProject } from '../src/utils/contentProjectAccess';
import { decodeWordPressContentValue } from './wordpressDraftAdmin';
import type { ProjectSettings, CentralContentProject, PublishingJob } from '../src/types/contentEngine';

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/datastore'] });
export class CalendarInputError extends Error { constructor(message: string, readonly status = 400) { super(message); } }
const decode = (doc: any): any => ({ ...Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, decodeWordPressContentValue(v)])), id: doc.name.split('/').pop() });
const encode = (data: Record<string, unknown>) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined).map(([k, v]) => [k, { stringValue: String(v) }]));
export function createPublicationCalendarStore(project: string, request: typeof fetch = async (url, init) => {
  const token = (await (await auth.getClient()).getAccessToken()).token;
  if (!token) throw new Error('Cloud-Zugriff fehlt.');
  return fetch(url, { ...init, headers: { ...init?.headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
}) {
  const root = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/${encodeURIComponent(process.env.FIREBASE_DATABASE_ID || '(default)')}/documents`;
  const read = async (collection: string, id: string, fields?: string[]) => {
    const mask = fields?.map(f => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&');
    const res = await request(`${root}/${collection}/${encodeURIComponent(id)}${mask ? `?${mask}` : ''}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Kalenderdaten konnten nicht geladen werden.');
    return decode(await res.json());
  };
  const ownRows = async (collection: string, uid: string, fields?: string[]) => {
    const res = await request(`${root}:runQuery`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: collection }], where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: uid } } },
      ...(fields ? { select: { fields: [...new Set(['userId', ...fields])].map(fieldPath => ({ fieldPath })) } } : {}), limit: 1001,
    } }) });
    if (!res.ok) throw new Error('Der Veröffentlichungskalender konnte nicht aus der Cloud geladen werden.');
    const rows = (await res.json() as any[]).filter(row => row.document).map(row => decode(row.document)).filter(row => row.userId === uid);
    return { rows: rows.slice(0, 1000), truncated: rows.length > 1000 };
  };
  const projectFor = async (uid: string, id: unknown, admin: boolean) => {
    if (typeof id !== 'string' || !/^[\w-]{1,160}$/.test(id)) throw new CalendarInputError('Bitte ein Projekt auswählen.');
    const project = await read('projects', id);
    if (!project || project.userId !== uid || project.deletedAt || !canUseContentProject(project, admin)) throw new CalendarInputError('Dieses Projekt ist nicht verfügbar.', 403);
    return project;
  };
  return {
    async list(uid: string, admin: boolean): Promise<PublicationCalendarData> {
      const [p, c, j, m] = await Promise.all([
        ownRows('projects', uid, ['name', 'websiteUrl', 'defaultTargetUrl', 'deletedAt']),
        ownRows('contentProjects', uid, ['projectSettings', 'topic', 'deletedAt', 'campaignSource', 'blogArticle.title', 'blogArticle.status', 'blogArticle.publishedUrl', 'blogArticle.publishedAt', 'blogArticle.wordpressImage', 'pinterestPins', 'instagramPosts']),
        ownRows('publishingJobs', uid, ['projectId', 'contentProjectId', 'contentId', 'platform', 'contentType', 'status', 'publishedAt', 'publishedUrl', 'scheduledAt', 'updatedAt', 'payload.video', 'payload.title', 'payload.targetUrl', 'payload.imageUrl', 'executionLogs']),
        ownRows('publicationCalendarEntries', uid),
      ]);
      const projects = p.rows.filter(row => canUseContentProject(row, admin));
      const content = c.rows.filter(row => canUseContentProject(row.projectSettings, admin));
      const jobs = j.rows.filter(row => canUseContentProject(row, admin) && (!p.rows.some(p => p.id === row.projectId) || projects.some(p => p.id === row.projectId)));
      return { entries: buildPublicationEntries(projects as ProjectSettings[], content as CentralContentProject[], jobs as PublishingJob[], m.rows.filter(row => canUseContentProject({ ...row, name: row.projectName }, admin)) as PublicationEntry[]),
        projects: projects.filter(p => !p.deletedAt).map(p => ({ id: p.id, name: p.name || p.id })), truncated: [p,c,j,m].some(part => part.truncated) };
    },
    async add(uid: string, input: any, admin: boolean): Promise<void> {
      const project = await projectFor(uid, input?.projectId, admin);
      const title = typeof input?.title === 'string' ? input.title.trim() : '';
      const at = calendarDate(input?.at);
      const url = safeCalendarUrl(input?.publishedUrl);
      if (!title || title.length > 240 || !CALENDAR_PLATFORMS.includes(input?.platform) || !at || Date.parse(at) > Date.now() + 60_000 || !url || input?.confirmed !== true) throw new CalendarInputError('Titel, Plattform, vergangener Zeitpunkt, öffentlicher Beitragslink und Bestätigung sind erforderlich.');
      const id = randomUUID();
      const entry = { userId: uid, projectId: project.id, projectName: project.name, title, at, platform: input.platform, publishedUrl: url, status: 'published', source: 'manual', createdAt: new Date().toISOString() };
      const res = await request(`${root}/publicationCalendarEntries/${id}?currentDocument.exists=false`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: encode(entry) }) });
      if (!res.ok) throw new Error('Der manuelle Eintrag wurde nicht von der Cloud bestätigt.');
    },
    async remove(uid: string, id: string): Promise<void> {
      if (!/^[\w-]{1,160}$/.test(id)) throw new CalendarInputError('Ungültiger Eintrag.');
      const entry = await read('publicationCalendarEntries', id);
      if (!entry || entry.userId !== uid) throw new CalendarInputError('Dieser manuelle Eintrag ist nicht verfügbar.', 404);
      const res = await request(`${root}/publicationCalendarEntries/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Der manuelle Eintrag konnte nicht gelöscht werden.');
    },
    async image(uid: string, id: string, admin: boolean): Promise<string | null> {
      if (!/^[\w-]{1,160}$/.test(id)) throw new CalendarInputError('Ungültiger Auftrag.');
      const job = await read('publishingJobs', id, ['userId', 'projectId', 'payload.imageUrl', 'payload.imageBase64', 'payload.targetUrl']);
      if (!job || job.userId !== uid || !canUseContentProject(job, admin)) throw new CalendarInputError('Dieser Auftrag ist nicht verfügbar.', 404);
      const remote = safeCalendarUrl(job.payload?.imageUrl);
      if (remote) return remote;
      const inline = job.payload?.imageBase64 || job.payload?.imageUrl;
      if (typeof inline !== 'string' || inline.length > 1_050_000) return null;
      const data = inline.startsWith('data:') ? inline : `data:image/png;base64,${inline}`;
      return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(data) ? data : null;
    },
  };
}
