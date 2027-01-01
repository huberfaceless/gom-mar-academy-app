import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPublicationEntries, calendarMonthDays, localDayKey, safeCalendarUrl } from '../src/utils/publicationCalendar';
import { createPublicationCalendarStore } from '../server/publicationCalendarAdmin';
import { wordPressPublishedAt } from '../server/wordpressDraftAdmin';
import { canAccessView } from '../src/utils/membershipAccess';
import { publicationCalendarCopy } from '../src/i18n/publicationCalendarCopy';

const projects = [{ id: 'one', name: 'WeAreReal', userId: 'owner' }, { id: 'two', name: 'GOM-MAR', userId: 'owner' }];
const content = [{ id: 'content', userId: 'owner', projectSettings: projects[0], pinterestPins: [{ id: 'pin', title: 'Direkter Pin', status: 'published', publishedUrl: 'https://pinterest.com/pin/1', scheduledDate: '2026-01-01' }], blogArticle: { title: 'Alter Blog', status: 'published', publishedUrl: 'https://example.com/blog' } }];
const jobs = [
  { id: 'confirmed', userId: 'owner', projectId: 'one', contentProjectId: 'content', contentId: 'pin', platform: 'PINTEREST', status: 'PUBLISHED', scheduledAt: '2026-12-01T08:00:00Z', publishedAt: '2026-12-02T09:05:00Z', publishedUrl: 'https://pinterest.com/pin/1', payload: { title: 'Bestätigt', imageBase64: 'SECRET_IMAGE', accessToken: 'SECRET_TOKEN' } },
  { id: 'planned', userId: 'owner', projectId: 'two', contentProjectId: 'other', contentId: 'pin2', platform: 'YOUTUBE', status: 'SCHEDULED', scheduledAt: '2026-12-05T08:00:00Z', payload: { title: 'Geplant', metadata: { videoId: 'private-unlisted' } } },
  { id: 'undated', userId: 'owner', projectId: 'two', contentId: 'pin3', platform: 'INSTAGRAM', status: 'PUBLISHED', scheduledAt: '2026-12-01', updatedAt: '2026-12-02', payload: { title: 'Ohne Zeitpunkt' } },
  { id: 'failed', userId: 'owner', projectId: 'one', platform: 'PINTEREST', status: 'FAILED', scheduledAt: '2026-12-01', updatedAt: '2026-12-03', payload: { title: 'Fehler' } },
];
const entries = buildPublicationEntries(projects as any, content as any, jobs as any, []);
assert.equal(entries.length, 5);
assert.equal(entries.find(e => e.id === 'job:confirmed')?.at, '2026-12-02T09:05:00.000Z');
assert.equal(entries.find(e => e.id === 'job:undated')?.at, undefined, 'Planungsdatum und updatedAt dürfen nicht als Veröffentlichung erscheinen.');
assert.equal(entries.find(e => e.id === 'job:planned')?.status, 'planned');
assert.equal(entries.find(e => e.id === 'job:planned')?.publishedUrl, undefined);
assert.equal(entries.find(e => e.platform === 'BLOG')?.at, undefined);
assert.equal(entries.filter(e => e.publishedUrl === 'https://pinterest.com/pin/1').length, 1, 'Job und gespeicherter Pin sind dieselbe Veröffentlichung.');
assert.doesNotMatch(JSON.stringify(entries), /SECRET|private-unlisted/);
assert.equal(safeCalendarUrl('javascript:alert(1)'), undefined);
assert.equal(safeCalendarUrl('https://user:pass@example.com'), undefined);
const days = calendarMonthDays(new Date(2026, 2, 1, 12));
assert.equal(days.length, 42); assert.equal(days[0].getDay(), 1);
assert.equal(new Set(days.map(localDayKey)).size, 42, 'Kalendertage bleiben über die Sommerzeitumstellung eindeutig.');
assert.equal(wordPressPublishedAt({ date_gmt: '2026-12-01T09:30:00' }), '2026-12-01T09:30:00.000Z');
assert.equal(wordPressPublishedAt({}), undefined);
for (const language of ['de', 'en', 'pl']) assert.ok(publicationCalendarCopy(language).unknown);
assert.equal(canAccessView('publicationCalendar', 'FREE', 'member'), false);
assert.equal(canAccessView('publicationCalendar', 'PRO', 'member'), true);

const encode = (v: any): any => v === null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(encode) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k,x]) => [k, encode(x)])) } };
const doc = (collection: string, value: any) => ({ name: `root/${collection}/${value.id}`, fields: Object.fromEntries(Object.entries(value).map(([k,v]) => [k, encode(v)])) });
let writes: { url: string; init?: RequestInit }[] = [];
let manualDocument: any = null;
let fail = false;
const store = createPublicationCalendarStore('test', (async (url: any, init?: RequestInit) => {
  const path = String(url);
  if (fail) return new Response('', { status: 503 });
  if (path.endsWith(':runQuery')) {
    const query = JSON.parse(String(init?.body)).structuredQuery;
    assert.equal(query.where.fieldFilter.value.stringValue, 'owner');
    const collection = query.from[0].collectionId;
    const values: Record<string, any[]> = { projects, contentProjects: content, publishingJobs: jobs, publicationCalendarEntries: [] };
    return Response.json([...(values[collection] || []).map(x => ({ document: doc(collection, x) })), { document: doc(collection, { id: 'foreign', userId: 'other', name: 'FOREIGN_DATA' }) }]);
  }
  if (init?.method === 'PATCH') { writes.push({ url: path, init }); return Response.json({}); }
  if (init?.method === 'DELETE') { writes.push({ url: path, init }); return Response.json({}); }
  if (path.includes('/projects/one')) return Response.json(doc('projects', projects[0]));
  if (path.includes('/projects/foreign')) return Response.json(doc('projects', { id: 'foreign', userId: 'other' }));
  if (path.includes('/publishingJobs/confirmed')) return Response.json(doc('publishingJobs', jobs[0]));
  if (path.includes('/publishingJobs/foreign')) return Response.json(doc('publishingJobs', { id: 'foreign', userId: 'other' }));
  if (path.includes('/publicationCalendarEntries/') && manualDocument) return Response.json(doc('publicationCalendarEntries', manualDocument));
  return new Response('', { status: 404 });
}) as typeof fetch);
const data = await store.list('owner', false);
assert.equal(data.entries.length, 5);
assert.doesNotMatch(JSON.stringify(data), /FOREIGN_DATA|SECRET/);
const manual = { projectId: 'one', platform: 'PINTEREST', title: 'Manuell', at: '2026-01-01T10:00:00Z', publishedUrl: 'https://example.com/post', confirmed: true, userId: 'other', source: 'automation' };
await store.add('owner', manual, false);
const saved = JSON.parse(String(writes[0].init?.body)).fields;
assert.equal(saved.userId.stringValue, 'owner'); assert.equal(saved.source.stringValue, 'manual');
for (const input of [{ ...manual, projectId: 'foreign' }, { ...manual, confirmed: false }, { ...manual, at: '2099-01-01' }, { ...manual, publishedUrl: 'javascript:alert(1)' }]) await assert.rejects(store.add('owner', input, false));
assert.equal(writes.length, 1);
await assert.rejects(store.image('owner', 'foreign', false));
assert.equal(await store.image('owner', 'confirmed', false), null, 'Ungültige Bilddaten werden nicht als Bild ausgeliefert.');
manualDocument = { id: 'foreign', userId: 'other' };
await assert.rejects(store.remove('owner', 'foreign'));
assert.equal(writes.length, 1);
manualDocument = { id: 'own', userId: 'owner' };
await store.remove('owner', 'own'); assert.equal(writes.length, 2);
assert.ok(writes[1].url.includes('/publicationCalendarEntries/own'));
fail = true; await assert.rejects(store.list('owner', false));
const server = readFileSync('server.ts', 'utf8');
for (const route of ['/api/publication-calendar', '/api/publication-calendar/manual', '/api/publication-calendar/manual/:id', '/api/publication-calendar/images/:id']) {
  assert.ok(server.includes(`'${route}', requireVerifiedMember, requireProMember`), `${route}: bestätigte PRO-Anmeldung erforderlich`);
}
assert.match(readFileSync('src/components/PublicationCalendarView.tsx','utf8'), /requestId.current\+\+/);
console.log('Veröffentlichungskalender: bestätigte Zeitpunkte, unbekannte Altdaten, Duplikate, DST, PRO-Zugriff, UID-Isolation, manuelle Bestätigung, Cloud-Fehler und geschützte Bilder geprüft.');

// Echte React-Oberfläche mit isolierter Anmeldung und Cloud-Daten rendern.
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const jsxRuntime = await import('react/jsx-runtime');
const { build } = await import('esbuild');
const { default: vm } = await import('node:vm');
const fixture = { ...data, entries: data.entries.map(e => e.id === 'job:confirmed' ? { ...e, at: new Date().toISOString() } : e) };
const uiBundle = await build({ entryPoints: ['src/components/PublicationCalendarView.tsx'], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['react'], plugins: [{ name: 'calendar-ui', setup(builder) {
  const mocks: Record<string,string> = {
    '../../services/authenticatedFetch': 'export const authenticatedFetch = async () => { throw new Error() };',
    '../../i18n/useContentHubCopy': 'export const useContentHubCopy = () => ({language:globalThis.__language});',
    '../context/AuthContext': 'export const useAuth = () => ({user:{uid:"owner"}});',
    '../context/LanguageContext': 'export const useLanguage = () => ({language:globalThis.__language});',
    '../services/publicationCalendarService': 'export const loadPublicationCalendar = async () => ({}); export const calendarRequest = async () => ({});',
  };
  builder.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
  builder.onLoad({filter: /.*/, namespace:'fixture'}, args => ({contents:mocks[args.path],loader:'js'}));
} }] });
for (const language of ['de','en','pl']) {
  const facade = { ...React, useState: (initial: any) => React.useState(initial?.entries ? fixture : initial) };
  const module = { exports: {} as any };
  const context = vm.createContext({ module, exports: module.exports, require: (name: string) => { if (name === 'react/jsx-runtime') return jsxRuntime; assert.equal(name,'react'); return facade; }, __language: language, console, Intl, Date });
  vm.runInContext(uiBundle.outputFiles[0].text,context);
  const html = renderToStaticMarkup(React.createElement(module.exports.PublicationCalendarView));
  const copy = publicationCalendarCopy(language);
  assert.ok(html.includes(copy.title)); assert.ok(html.includes(copy.unknown));
  assert.ok(html.includes(copy.add)); assert.ok(html.includes('WeAreReal'));
  assert.ok(html.includes('Bestätigt')); assert.ok(html.includes('Alter Blog'));
  assert.doesNotMatch(html, /SECRET|FOREIGN_DATA/);
}
console.log('Kalender-Oberfläche in DE/EN/PL mit bestätigten und undatierten Beiträgen gerendert.');

const preview = await build({
  entryPoints: ['src/components/ContentEngine/PinCampaignPreview.tsx'],
  bundle:true, write:false, platform:'node', format:'cjs', external:['react'],
  plugins:[{name:'pin-preview', setup(builder) {
    const mocks: Record<string,string> = {
      '../../services/authenticatedFetch': 'export const authenticatedFetch = async () => { throw new Error() };',
      '../../i18n/useContentHubCopy': 'export const useContentHubCopy = () => ({language:globalThis.__language});',
      '../../services/publicationCalendarService': 'export const calendarRequest = async () => ({});',
      '../../utils/pinterestCanvasRenderer': 'export const renderPinToCanvas = async () => {};',
    };
    builder.onResolve({filter:/.*/}, args => args.path in mocks ? { path: args.path, namespace:'fixture' } : undefined);
    builder.onLoad({filter:/.*/, namespace:'fixture'}, args => ({contents:mocks[args.path],loader:'js'}));
  }}],
});
for (const [language, jump] of [['de','Zum Eintrag'],['en','Go to entry'],['pl','Przejdź do wpisu']]) {
  const module = {exports:{} as any};
  let first = true;
  const facade = {...React, useState: (initial:unknown) => {
    const open = first;
    first = false;
    return React.useState(open ? true : initial);
  }};
  const context = vm.createContext({module, exports:module.exports, __language:language,
    require:(name:string) => name==='react/jsx-runtime' ? jsxRuntime : facade});
  vm.runInContext(preview.outputFiles[0].text,context);
  const cards = ['Poster','Clip'].map((title,index)=>({
    pin:{title}, index, title, videoId:index ? 'video' : undefined,
    board:'Hydration', status:'Draft', date:'2027-01-03T10:00',
  }));
  const html = renderToStaticMarkup(React.createElement(module.exports.PinCampaignPreview,{cards,settings:{}}));
  assert.ok(html.includes('MP4 1') && html.includes('Video · MP4') && html.includes('<canvas'));
  assert.ok(html.includes(jump+' #1') && html.includes(jump+' #2'));
  assert.ok(html.includes('Hydration') && html.includes('2027-01-03 10:00'));
}
console.log('Gemischte Pinterest-Vorschau in DE/EN/PL gerendert.');
