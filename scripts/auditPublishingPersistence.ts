import { assertQueueDocumentFits, preparePinterestQueuePayload, pinterestBase64Media, MAX_QUEUE_IMAGE_CHARS } from '../src/utils/pinterestQueuePayload';
import vm from 'node:vm';
import ts from 'typescript';
import { matchesPublishingTarget, matchesCurrentYouTubeUpload } from '../src/utils/publishingTarget';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { selectContentProjectScope } from '../src/utils/contentProjectSelection';
import type { CentralContentProject } from '../src/types/contentEngine';

const worker = readFileSync('src/services/serverSchedulerWorker.ts', 'utf8');
const publishing = readFileSync('src/services/publishingService.ts', 'utf8');
const admin = readFileSync('server/publishingQueueAdmin.ts', 'utf8');
const storage = readFileSync('src/utils/contentStorage.ts', 'utf8');
const contentEngine = readFileSync('src/components/ContentEngine/ContentEngineView.tsx', 'utf8');
const calendar = readFileSync('src/components/ContentEngine/ContentCalendarTab.tsx', 'utf8');
const server = readFileSync('server.ts', 'utf8');
const firestoreContent = readFileSync('src/services/firestoreContentService.ts', 'utf8');
const publishingJobsReadMethod = firestoreContent.slice(
  firestoreContent.indexOf('static async getPublishingJobs'),
  firestoreContent.indexOf('static async savePublishingJob'),
);

assert.doesNotMatch(worker, /firebase\/firestore|contentStorage/,
  'Der Server-Scheduler darf weder Browser-Firestore noch lokalen Browser-Speicher verwenden.');
assert.match(worker, /listServerPublishingJobs/,
  'Der Server-Scheduler muss Publishing-Jobs über den Admin-Zugriff laden.');
assert.match(worker, /claimServerPublishingJob/,
  'Der Server-Scheduler muss Jobs zentral und konkurenzsicher sperren.');
assert.match(worker, /saveServerPublishingJob/,
  'Der Server-Scheduler muss Ergebnisse zentral speichern.');
assert.match(worker, /syncServerPublishingOutcome/,
  'Der Server-Scheduler muss Queue-Ergebnisse mit Scheduler und Content-Projekt synchronisieren.');
assert.match(worker, /triggeredBy,\s*false/,
  'Die Serververarbeitung darf nicht auf den Browser-Firestore-Client zurückfallen.');

assert.match(publishing, /persistWithClient: boolean = true/,
  'PublishingService benötigt eine explizite serverseitige Persistenzgrenze.');
assert.match(admin, /GoogleAuth/,
  'Der zentrale Queue-Zugriff muss das Cloud-Run-Dienstkonto verwenden.');
assert.match(admin, /currentDocument\.updateTime/,
  'Das Sperren eines Jobs muss eine Firestore-Precondition verwenden.');

assert.match(storage, /scopedKey/,
  'Lokale Content-Daten müssen einen nutzerspezifischen Schlüssel verwenden.');
assert.match(storage, /`\$\{baseKey\}:\$\{userId\}`/,
  'Der lokale Schlüssel muss die Firebase-Benutzerkennung enthalten.');
assert.match(storage, /migrateLegacyContentStorage/,
  'Bestehende nutzerzugeordnete Browserdaten müssen kontrolliert übernommen werden.');
assert.match(storage, /project\.userId === userId/,
  'Die Altdatenmigration darf nur Content-Projekte des angemeldeten Nutzers übernehmen.');
assert.match(storage, /STORAGE_KEY_LEGACY_MIGRATION/,
  'Die Altdatenmigration benötigt eine nutzerbezogene Einmal-Markierung.');
assert.match(storage, /safeGetItem\(migrationMarker\) === ['"]done['"]/,
  'Bereits migrierte Altbestände dürfen gelöschte Queue-Jobs nicht erneut herstellen.');
assert.doesNotMatch(contentEngine, /saveOrUpdateContentProject\(updated\);/,
  'Content-Projekte dürfen nicht in einem kontounabhängigen Cache gespeichert werden.');
assert.match(contentEngine, /saveOrUpdateContentProject\(updated, userId\)/,
  'Content-Projekte müssen mit der aktuellen Firebase-Benutzerkennung gespeichert werden.');
assert.match(server, /['"]\/api\/admin\/scheduler\/run-tick['"][\s\S]*requireVerifiedMember,[\s\S]*requireAcademyAdmin/,
  'Der manuelle Scheduler-Endpunkt muss eine bestätigte Admin-Anmeldung verlangen.');
assert.match(server, /['"]\/api\/internal\/scheduler\/run['"][\s\S]*requireSchedulerSecret/,
  'Der interne Scheduler-Endpunkt muss weiterhin mit dem Scheduler-Secret geschützt sein.');
assert.match(calendar, /authenticatedFetch\(['"]\/api\/admin\/scheduler\/run-tick['"]/,
  'Die Adminoberfläche muss den manuellen Scheduler mit Firebase-Authentifizierung auslösen.');
assert.doesNotMatch(calendar, /fetch\(['"]\/api\/scheduler\/run-tick['"]/,
  'Die Adminoberfläche darf den geheimnisgeschützten Server-Endpunkt nicht direkt aufrufen.');
assert.match(publishing, /isUploadedYouTubeVideo/,
  'Nur bereits hochgeladene YouTube-Langvideos dürfen neue Warteschlangenaufträge anlegen.');
assert.match(publishing, /result\.status === ['"]NOT_IMPLEMENTED['"]/,
  'Nicht implementierte Veröffentlichungen dürfen nicht wiederholt werden.');
assert.match(publishing, /Dieser Inhalt befindet sich bereits in der Publishing Queue/,
  'Ein Inhalt darf nicht mehrfach gleichzeitig eingereiht werden.');
assert.match(calendar, /items\.filter\(supportsPublishingQueue\)/,
  'Die Sammelaktion darf nur unterstützte Inhalte einreihen.');
assert.doesNotMatch(calendar, /handleStatusChange\(item\.id, ['"]scheduled['"]\)/,
  'Das Einreihen darf nicht über eine Statusänderung unbemerkt einen zweiten Job erzeugen.');
assert.match(firestoreContent, /function rethrowFirestoreWriteError\(err: unknown\): never/,
  'Fehler bei Firestore-Schreibvorgängen müssen an die Oberfläche weitergegeben werden.');
assert.match(firestoreContent, /FIRESTORE_WRITE_TIMEOUT_MS = 8000/,
  'Cloud-Schreibvorgänge benötigen ein realistisches Zeitfenster für eine bestätigte Antwort.');
assert.match(contentEngine, /setErrorMsg\(err instanceof Error \? err\.message/,
  'Fehler beim Speichern von Content-Projekten müssen sichtbar angezeigt werden.');
assert.match(contentEngine, /<span>\{hubText\("Projekt bearbeiten"\)\}<\/span>/,
  'Die Bearbeitung bestehender Projekte muss eine eindeutig beschriftete Aktion besitzen.');
assert.match(contentEngine, /hubText\('Projekt „\{0\}“ wurde erfolgreich gespeichert\.', updatedSettings\.name\)/,
  'Erfolgreich gespeicherte Projekte müssen sichtbar bestätigt werden.');
assert.match(contentEngine, /contentSaved = await handleUpdateActiveProject/,
  'Die Speicherbestätigung darf erst nach dem zugehörigen Content-Projekt erscheinen.');
assert.match(contentEngine, /const getSuggestedTopics = \(project: ProjectSettings, hubText:/,
  'Themen-Inspirationen müssen aus den Einstellungen des aktiven Projekts abgeleitet werden.');
assert.match(contentEngine, /const suggestedTopics = getSuggestedTopics\(activeProjectSettings, hubText\)/,
  'Die sichtbaren Inspirationen müssen beim Projektwechsel neu bestimmt werden.');
assert.match(contentEngine, /suggestedTopics\.map\(\(topic, i\)/,
  'Die Oberfläche muss die projektspezifischen Themen-Inspirationen anzeigen.');
assert.match(calendar, /text: err instanceof Error \? err\.message : hubText\("Der Auftrag konnte nicht gelöscht werden\."\)/,
  'Fehler beim Löschen eines Queue-Jobs müssen sichtbar angezeigt werden.');


assert.doesNotMatch(calendar, /In Queue|Publishing Queue|>Queue<|in Queue einreihen|Queue Job:/,
  'Die deutsche Oberfläche darf die englische Bezeichnung „Queue“ nicht anzeigen.');
assert.match(calendar, /Content-Planung & Veröffentlichungswarteschlange/,
  'Die Veröffentlichungswarteschlange muss vollständig deutsch beschriftet sein.');


assert.doesNotMatch(calendar, /\{(?:job|log|matchingJob)\.status\}|\$\{result\.status\}/,
  'Technische Statuswerte dürfen nicht direkt in der Oberfläche erscheinen.');
assert.match(calendar, /getStatusLabel\(job\.status\)/,
  'Auftragsstatus müssen vor der Anzeige deutsch übersetzt werden.');
assert.match(calendar, /getTriggerLabel\(log\.triggeredBy\)/,
  'Technische Auslöser müssen vor der Anzeige deutsch übersetzt werden.');


const youtubeScript = readFileSync('src/components/ContentEngine/YouTubeScriptTab.tsx', 'utf8');
assert.match(youtubeScript, /flex flex-col items-start gap-4/,
  'Der YouTube-Kopfbereich muss Überschrift und Aktionsleiste überlaufsicher untereinander anordnen.');
assert.match(youtubeScript, /flex flex-wrap items-center gap-2\.5 w-full min-w-0/,
  'Die YouTube-Aktionsleiste muss innerhalb des Containers umbrechen können.');
assert.doesNotMatch(youtubeScript, /lg:flex-row items-start lg:items-center justify-between/,
  'Der YouTube-Kopfbereich darf nicht erneut in eine überlaufende starre Desktop-Zeile wechseln.');


const youtubeView = readFileSync('src/components/ContentEngine/YouTubeScriptTab.tsx', 'utf8');
const youtubeAdmin = readFileSync('server/youtubeConnectionAdmin.ts', 'utf8');
assert.match(youtubeView, /videoId: result\.videoId/,
  'Die YouTube-Video-ID muss nach dem nicht gelisteten Upload dauerhaft dem Content-Projekt zugeordnet werden.');
assert.match(calendar, /Zuerst Video hochladen/,
  'Nicht hochgeladene YouTube-Videos müssen in der Inhaltsplanung verständlich blockiert werden.');
assert.match(calendar, /video\.videoId \|\| getYouTubeVideoId\(video\.videoUrl\)/,
  'Bestehende nicht gelistete YouTube-Videos müssen anhand ihrer gespeicherten URL planbar bleiben.');
assert.match(worker, /publishExistingYouTubeVideo/,
  'Der Server-Scheduler muss geplante YouTube-Langvideos veröffentlichen können.');
assert.match(youtubeAdmin, /privacyStatus: 'public'/,
  'Die geplante YouTube-Veröffentlichung muss den Sichtbarkeitsstatus serverseitig auf öffentlich setzen.');
assert.match(publishing, /params\.platform === 'YOUTUBE'[\s\S]*params\.contentType === 'VIDEO'[\s\S]*videoId/,
  'Die Warteschlange darf YouTube nur für hochgeladene Langvideos öffnen.');

assert.match(calendar, /type="datetime-local"/,
  'Die Inhaltsplanung muss Datum und Uhrzeit gemeinsam erfassen.');
assert.match(calendar, /toScheduledIso\(item\.scheduledDate\)/,
  'Der gewählte lokale Veröffentlichungszeitpunkt muss für Firestore in UTC umgewandelt werden.');
assert.doesNotMatch(calendar, /T09:00:00\.000Z/,
  'Die Veröffentlichungszeit darf nicht mehr fest auf 09:00 Uhr UTC gesetzt sein.');
assert.match(calendar, /hour: '2-digit'[\s\S]*minute: '2-digit'/,
  'Die Warteschlange muss neben dem Datum auch die geplante Uhrzeit anzeigen.');

assert.doesNotMatch(calendar, /PublishingService\.(processJob|retryJob)\(/,
  'Die Kalenderoberfläche darf keine Plattform direkt veröffentlichen oder Versuchszähler zurücksetzen.');
assert.match(calendar, /\/api\/publishing\/jobs\/\$\{encodeURIComponent\(job.id\)\}\/retry/,
  'Wiederholungen müssen den geschützten Server-Endpunkt verwenden.');
assert.match(calendar, /item\.platform === 'YOUTUBE'[\s\S]*Automatische Veröffentlichung geplant/,
  'Geplante YouTube-Videos dürfen in der Inhaltskarte keine manuelle Ausführung anbieten.');

assert.doesNotMatch(publishingJobsReadMethod, /isFirestoreOperational|loadAllPublishingJobs/,
  'Angemeldete Benutzer dürfen die Veröffentlichungswarteschlange nicht unbemerkt nur lokal laden.');
assert.match(firestoreContent, /savePublishingJob[\s\S]*await firestoreWithTimeout\(setDoc[\s\S]*const current = loadAllPublishingJobs/,
  'Veröffentlichungsaufträge müssen vor der lokalen Spiegelung von Firestore bestätigt werden.');
assert.match(firestoreContent, /saveSchedulerJob[\s\S]*await firestoreWithTimeout\(setDoc[\s\S]*const current = loadAllSchedulerJobs/,
  'Scheduler-Aufträge müssen vor der lokalen Spiegelung von Firestore bestätigt werden.');
assert.doesNotMatch(firestoreContent, /savePublishingJob[\s\S]*if \(isFirestoreOperational\(\)\)[\s\S]*saveSchedulerJob/,
  'Kritische Veröffentlichungsaufträge dürfen nicht von der optionalen Firestore-Verfügbarkeitsmarkierung abhängen.');

assert.match(youtubeView, /handleUploadShort/,
  'Jedes YouTube-Kurzvideo muss eine eigene Upload-Funktion besitzen.');
assert.match(youtubeView, /videoId: result\.videoId, videoUrl: result\.videoUrl/,
  'Video-ID und Link müssen dauerhaft am hochgeladenen Kurzvideo gespeichert werden.');
assert.match(calendar, /short\.videoId \|\| getYouTubeVideoId\(short\.videoUrl\)/,
  'Hochgeladene Kurzvideos müssen ihre Video-ID an die Warteschlange übergeben.');
assert.match(calendar, /item\.contentType === 'VIDEO' \|\| item\.contentType === 'SHORT'/,
  'Lang- und Kurzvideos dürfen erst nach einem erfolgreichen Upload eingeplant werden.');
assert.match(publishing, /params\.contentType === 'VIDEO' \|\| params\.contentType === 'SHORT'/,
  'Die Warteschlange muss hochgeladene Lang- und Kurzvideos akzeptieren.');
assert.match(publishing, /publishShort[\s\S]*return this\.publishVideo\(job, youtubeVideoPublisher\)/,
  'Der Server-Scheduler muss hochgeladene Kurzvideos über den geprüften YouTube-Publisher veröffentlichen.');
assert.doesNotMatch(publishing, /YouTube Shorts Upload API ist in dieser Entwicklungsphase noch nicht angebunden/,
  'Kurzvideos dürfen nicht mehr als nicht implementiert abgewiesen werden.');

assert.match(calendar, /job\.platform === 'YOUTUBE' && \(job\.contentType === 'VIDEO' \|\| job\.contentType === 'SHORT'\)/,
  'Lang- und Kurzvideo-Aufträge müssen in der Warteschlange als automatisch geplant angezeigt werden.');

assert.match(calendar, /await FirestoreContentService\.reschedulePublishingJob/,
  'Datumsänderungen bestehender Aufträge müssen von Firestore bestätigt werden.');
assert.match(calendar, /formatLocalDateTime\(matchingJob\.scheduledAt\)/,
  'Datumsfelder müssen den tatsächlichen Auftragstermin anzeigen.');

// Den echten Service mit einem isolierten Firestore-Adapter ausführen: kein Cloud-Zugriff.
let documents: Record<string, any> = {};
let queueRead: (parts: unknown[]) => Promise<any>;
let cachedPublishing: any[] = [];
let cachedScheduler: any[] = [];
let failCommit = false;
let writeError: unknown = null;
const deletedField = '__deleted__';
const snapshot = (key: string) => ({ id: key.split('/').pop(), exists: () => Boolean(documents[key]), data: () => structuredClone(documents[key]) });
const mock = {
  writeBatch: () => {
    const writes: Record<string, unknown> = {};
    return {
      set: (key: string, value: unknown) => { writes[key] = structuredClone(value); },
      commit: async () => {
        if (writeError) throw writeError;
        Object.assign(documents, writes);
      },
    };
  },
  setDoc: async (key: string, value: any) => {
    if (writeError) throw writeError;
    documents[key] = structuredClone(value);
  },
  doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
  collection: (_db: unknown, name: string) => name,
  query: (...parts: any[]) => parts,
  where: (...parts: any[]) => parts,
  getDocsFromServer: (parts: unknown[]) => queueRead(parts),
  getDocs: async () => ({ docs: Object.keys(documents).filter(key => key.startsWith('schedulerJobs/')).map(snapshot) }),
  deleteField: () => deletedField,
  runTransaction: async (_db: unknown, callback: (transaction: any) => Promise<void>) => {
    const writes: Array<{ key: string; fields: any }> = [];
    await callback({ get: async (key: string) => snapshot(key), update: (key: string, fields: any) => writes.push({ key, fields }) });
    if (failCommit) throw new Error('simulierter Cloud-Fehler');
    for (const write of writes) {
      for (const [field, value] of Object.entries(write.fields)) {
        if (value === deletedField) delete documents[write.key][field];
        else documents[write.key][field] = value;
      }
    }
  },
  loadAllPublishingJobs: () => structuredClone(cachedPublishing),
  saveAllPublishingJobs: (jobs: any[]) => { cachedPublishing = structuredClone(jobs); },
  loadAllSchedulerJobs: () => structuredClone(cachedScheduler),
  saveAllSchedulerJobs: (jobs: any[]) => { cachedScheduler = structuredClone(jobs); },
};
(globalThis as any).__publishingScheduleAudit = mock;
const bundled = await build({
  entryPoints: ['src/services/firestoreContentService.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'isolated-firestore', setup(builder) {
    builder.onResolve({ filter: /^firebase\/firestore$|firebase\/config$|utils\/contentStorage$/ }, args => ({ path: args.path, namespace: 'audit-mock' }));
    builder.onLoad({ filter: /.*/, namespace: 'audit-mock' }, args => {
      if (args.path.endsWith('firebase/config')) return { contents: 'export const db = {}; export const isFirestoreOperational = () => true; export const setFirestoreOperational = () => {}; export const handleFirestoreError = () => {};', loader: 'js' };
      const names = args.path === 'firebase/firestore'
        ? ['collection', 'doc', 'setDoc', 'getDoc', 'getDocs', 'getDocsFromServer', 'query', 'where', 'deleteDoc', 'updateDoc', 'runTransaction', 'deleteField', 'writeBatch']
        : ['loadAllProjectSettings', 'saveAllProjectSettings', 'loadAllContentProjects', 'saveAllContentProjects', 'loadAllPublishingJobs', 'saveAllPublishingJobs', 'loadAllSchedulerJobs', 'saveAllSchedulerJobs', 'DEFAULT_VITAL50_PROJECT', 'createStarterProjects', 'migrateLegacyContentStorage', 'removeContentProjectLocally', 'reconcileContentProjectCache'];
      return { contents: names.map(name => `export const ${name} = (...args) => globalThis.__publishingScheduleAudit.${name}(...args);`).join('\n'), loader: 'js' };
    });
  } }],
});
const { FirestoreContentService: scheduleService } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
cachedPublishing = [{ id: 'another-project' }];
let reads = 0;
queueRead = async parts => {
  assert.deepEqual(parts, ['publishingJobs', ['userId', '==', 'owner'], ['contentProjectId', '==', 'content']]);
  if (++reads === 1) throw { code: 'unavailable' };
  await new Promise(resolve => setTimeout(resolve, 1600));
  return { docs: [{ id: 'confirmed', data: () => ({ contentProjectId: 'content' }) }] };
};
assert.equal((await scheduleService.getPublishingJobs('owner', 'content'))[0].id, 'confirmed');
assert.equal(reads, 2);
assert.equal(cachedPublishing[0].id, 'another-project');
queueRead = async () => { reads++; throw { code: 'permission-denied' }; };
await assert.rejects(scheduleService.getPublishingJobs('owner', 'content'), /Firestore/);
assert.equal(reads, 3);
cachedPublishing = [];

const loadSource = calendar.slice(calendar.indexOf('  const loadJobs = useCallback'), calendar.indexOf('  // Trigger server background sweep'));
const queueContext: any = vm.createContext({
  user: { uid: 'owner' }, project: { id: 'content' }, jobsRequestId: { current: 0 }, readingQueue: { current: false },
  useCallback: (fn: any) => fn, setIsLoadingJobs: () => {}, authenticatedFetch: async () => ({ json: async () => ({}) }),
  setPublishingJobs: (jobs: any[]) => { queueContext.jobs = jobs; },
  setQueueState: (state: string) => { queueContext.state = state; },
  FirestoreContentService: { getPublishingJobs: async () => { throw Error('offline'); } },
});
vm.runInContext(ts.transpileModule(loadSource + '\nglobalThis.load = loadJobs;', {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText, queueContext);
await queueContext.load();
assert.equal(queueContext.state, 'error');
queueContext.FirestoreContentService.getPublishingJobs = async () => [{ id: 'confirmed' }];
await queueContext.load(true);
assert.equal(queueContext.state, 'ready');
assert.equal(queueContext.jobs[0].id, 'confirmed');
let rejectOld!: (reason: Error) => void;
queueContext.FirestoreContentService.getPublishingJobs = () => new Promise((_, reject) => { rejectOld = reject; });
const oldRead = queueContext.load(true);
queueContext.FirestoreContentService.getPublishingJobs = async () => [];
await queueContext.load();
rejectOld(Error('late'));
await oldRead;
assert.equal(queueContext.state, 'ready');
assert.equal(queueContext.jobs.length, 0);

// Echter Queue-Schreibpfad: konkrete Diagnose statt einer falschen lokalen Speicherzusage.
for (const [failure, expected] of [
  [Object.assign(new Error('private data https://secret.invalid'), { code: 'permission-denied' }), /Schreibzugriff.*permission-denied/],
  [Object.assign(new Error('private data'), { code: 'firestore/unauthenticated' }), /Kontoberechtigung.*unauthenticated/],
  [new Error('The value of property imageUrl is longer than 1048487 bytes'), /kleineres Hintergrundbild.*document-too-large/],
  [Object.assign(new Error('private data'), { code: 'invalid-argument' }), /Auftragsdaten.*invalid-argument/],
  [Object.assign(new Error('private data'), { code: 'resource-exhausted' }), /Kontingent.*resource-exhausted/],
  [Object.assign(new Error('private data'), { code: 'unavailable' }), /Warteschlange aktualisieren.*cloud-timeout/],
  [new Error('Firestore operation timed out'), /Warteschlange aktualisieren.*cloud-timeout/],
  [new Error('private data https://secret.invalid'), /cloud-write-failed/],
] as const) {
  writeError = failure;
  for (const [method, cache] of [
    ['savePublishingJob', () => cachedPublishing], ['saveSchedulerJob', () => cachedScheduler],
  ] as const) {
    const before = structuredClone(cache());
    await assert.rejects(scheduleService[method]('owner', { id: 'failed-job' } as any), (error: Error) => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /lokal gesichert|private data|secret[.]invalid/);
      return true;
    });
    assert.deepEqual(cache(), before, 'Ein nicht bestätigter Auftrag darf nicht als lokal gespeichert gelten.');
  }
}
writeError = null;
assert.match(calendar, /enqueueErrors\[item.id\][\s\S]*role="alert"/, 'Der Fehler muss direkt beim betroffenen Inhalt stehen.');

const oldDate = '2026-10-04T07:00:00.000Z';
const newDate = '2026-10-03T07:10:00.000Z';
const resetSchedule = () => {
  documents = {
    'publishingJobs/job': { id: 'job', userId: 'owner', status: 'SCHEDULED', scheduledAt: oldDate, attempts: 0, nextAttemptAt: oldDate, payload: { title: 'Test' } },
    'schedulerJobs/scheduler': { id: 'scheduler', userId: 'owner', publishingJobId: 'job', status: 'PENDING', scheduledAt: oldDate },
    'publishingJobs/other': { id: 'other', userId: 'owner', status: 'SCHEDULED', scheduledAt: oldDate },
  };
  cachedPublishing = [structuredClone(documents['publishingJobs/job'])];
  cachedScheduler = [structuredClone(documents['schedulerJobs/scheduler'])];
  failCommit = false;
};
resetSchedule();
await scheduleService.reschedulePublishingJob('owner', 'job', newDate);
assert.equal(documents['publishingJobs/job'].scheduledAt, newDate);
assert.equal(documents['schedulerJobs/scheduler'].scheduledAt, newDate);
assert.equal(cachedPublishing[0].scheduledAt, newDate);
assert.equal(cachedScheduler[0].scheduledAt, newDate);
assert.equal(documents['publishingJobs/other'].scheduledAt, oldDate);
assert.equal(documents['publishingJobs/job'].status, 'SCHEDULED');
assert.equal(documents['publishingJobs/job'].attempts, 0);
assert.equal(documents['publishingJobs/job'].payload.title, 'Test');
assert.equal(documents['publishingJobs/job'].nextAttemptAt, oldDate, 'Umplanen darf die serverseitige Wiederholungssperre nicht entfernen.');
for (const status of ['PUBLISHING', 'PUBLISHED', 'FAILED', 'CANCELLED']) {
  resetSchedule(); documents['publishingJobs/job'].status = status;
  await assert.rejects(scheduleService.reschedulePublishingJob('owner', 'job', newDate), /Nur wartende/);
  assert.equal(documents['publishingJobs/job'].scheduledAt, oldDate);
  assert.equal(documents['schedulerJobs/scheduler'].scheduledAt, oldDate);
}
resetSchedule();
await assert.rejects(scheduleService.reschedulePublishingJob('stranger', 'job', newDate), /gehört nicht/);
await assert.rejects(scheduleService.reschedulePublishingJob('owner', 'missing', newDate), /nicht gefunden/);
await assert.rejects(scheduleService.reschedulePublishingJob('owner', 'job', 'ungültig'), /gültiges Datum/);
resetSchedule(); documents['publishingJobs/job'].externalId = 'already-published';
await assert.rejects(scheduleService.reschedulePublishingJob('owner', 'job', newDate), /Nur wartende/);
resetSchedule(); documents['schedulerJobs/scheduler'].status = 'RUNNING';
await assert.rejects(scheduleService.reschedulePublishingJob('owner', 'job', newDate), /nicht mehr verschoben/);
resetSchedule(); failCommit = true;
await assert.rejects(scheduleService.reschedulePublishingJob('owner', 'job', newDate), /Cloud-Fehler/);
assert.equal(documents['publishingJobs/job'].scheduledAt, oldDate);
assert.equal(documents['schedulerJobs/scheduler'].scheduledAt, oldDate);
assert.equal(cachedPublishing[0].scheduledAt, oldDate);
assert.equal(cachedScheduler[0].scheduledAt, oldDate);
// Ziel-Pinnwand am bestehenden Auftrag ändern, ohne Worker-Zustand zurückzusetzen.
const resetPinterestJob = () => {
  resetSchedule();
  Object.assign(documents['publishingJobs/job'], { platform: 'PINTEREST', contentType: 'PIN', attempts: 2 });
  cachedPublishing = [structuredClone(documents['publishingJobs/job'])];
};
resetPinterestJob();
await scheduleService.updatePinterestJobBoard('owner', 'job', 'board-42', 'Gesund ab 50');
assert.equal(documents['publishingJobs/job'].payload.boardId, 'board-42');
assert.equal(documents['publishingJobs/job'].payload.boardName, 'Gesund ab 50');
assert.equal(documents['publishingJobs/job'].payload.title, 'Test');
assert.equal(documents['publishingJobs/job'].attempts, 2);
assert.equal(documents['publishingJobs/job'].nextAttemptAt, oldDate);
assert.equal(cachedPublishing[0].payload.boardId, 'board-42');
for (const changes of [
  { status: 'PUBLISHING' }, { status: 'PUBLISHED' }, { status: 'FAILED' }, { status: 'CANCELLED' },
  { lockedAt: oldDate }, { lockedBy: 'worker' }, { lockExpiresAt: newDate },
  { publicationUncertain: true }, { externalId: 'published' }, { publishedAt: oldDate },
  { userId: 'other-user' }, { platform: 'YOUTUBE' },
]) {
  resetPinterestJob();
  Object.assign(documents['publishingJobs/job'], changes);
  const before = structuredClone(documents);
  await assert.rejects(scheduleService.updatePinterestJobBoard('owner', 'job', 'board-42', 'Gesund ab 50'));
  assert.deepEqual(documents, before);
  assert.equal(cachedPublishing[0].payload.boardId, undefined);
}
resetPinterestJob();
failCommit = true;
await assert.rejects(scheduleService.updatePinterestJobBoard('owner', 'job', 'board-42', 'Gesund ab 50'), /Cloud-Fehler/);
assert.equal(cachedPublishing[0].payload.boardId, undefined);
assert.equal(documents['publishingJobs/job'].payload.boardId, undefined);

console.log('Publishing-Persistenz geprüft: Terminänderung, gemeinsame Cloud-Aktualisierung, Statusschutz und Fehlerfälle erfolgreich.');

// A selection in another category must never leak into the displayed calendar.
const scopeFixture = [
  { id: 'vital-a', topic: 'Gemeinsamer Titel', projectSettings: { id: 'vital50' } },
  { id: 'business-a', topic: 'Gemeinsamer Titel', projectSettings: { id: 'business' } },
  { id: 'vital-b', topic: 'Weiteres Thema', projectSettings: { id: 'vital50' } },
  { id: 'legacy', topic: 'Ohne Zuordnung' },
] as CentralContentProject[];
const scopeBefore = structuredClone(scopeFixture);
const vitalScope = selectContentProjectScope(scopeFixture, 'vital50', 'business-a');
assert.deepEqual(vitalScope.scopedProjects.map(project => project.id), ['vital-a', 'vital-b']);
assert.equal(vitalScope.activeProject?.id, 'vital-a');
assert.equal(selectContentProjectScope(scopeFixture, 'vital50', 'vital-b').activeProject?.id, 'vital-b');
const businessScope = selectContentProjectScope(scopeFixture, 'business', 'vital-b');
assert.deepEqual(businessScope.scopedProjects.map(project => project.id), ['business-a']);
assert.equal(businessScope.activeProject?.id, 'business-a');
assert.equal(selectContentProjectScope(scopeFixture, 'empty', 'vital-a').activeProject, null);
assert.deepEqual(selectContentProjectScope(scopeFixture, 'empty').scopedProjects, []);
assert.equal(selectContentProjectScope(scopeFixture.filter(project => project.id !== 'vital-b'), 'vital50', 'vital-b').activeProject?.id, 'vital-a');
assert.deepEqual(scopeFixture, scopeBefore);
console.log('Kategorieauswahl geprüft: Vital50 und Online Business getrennt, leere Bereiche und gelöschte Auswahl berücksichtigt.');

// Den echten Einreihungsservice ausführen: fehlende Pinnwand vor jedem Cloud-Zugriff stoppen.
const queueWrites: any[] = [];
let queueReads = 0;
let existingQueueJobs: any[] = [];
(globalThis as any).__pinterestQueueAudit = {
  getPublishingJobs: async () => { queueReads++; return existingQueueJobs; },
  savePublicationSchedule: async (_user: string, job: any, scheduler: any) => { queueWrites.push(job, scheduler); },
};
const queueBundle = await build({
  entryPoints: ['src/services/publishingService.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'isolated-pinterest-queue', setup(builder) {
    const mocks: Record<string, string> = {
      './firestoreContentService': 'export const FirestoreContentService = globalThis.__pinterestQueueAudit;',
      './pinterestService': 'export const pinterestService = {};',
      'firebase/firestore': 'export const doc = () => {}; export const runTransaction = () => {};',
      '../firebase/config': 'export const db = {}; export const isFirestoreOperational = () => true; export const setFirestoreOperational = () => {}; export const handleFirestoreError = () => {};',
      '../utils/contentStorage': 'export const loadAllPublishingJobs = () => []; export const saveAllPublishingJobs = () => {};',
    };
    builder.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'queue-audit' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'queue-audit' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }],
});
const { PublishingService: queueService } = await import(`data:text/javascript;base64,${Buffer.from(queueBundle.outputFiles[0].text).toString('base64')}`);
const pinParams = { projectId: 'project', contentProjectId: 'content', contentId: 'pin', platform: 'PINTEREST', contentType: 'PIN', scheduledAt: '2099-12-11T08:00:00.000Z' };
for (const boardId of [undefined, null, '', '   ', 42]) {
  await assert.rejects(queueService.enqueueJob('owner', { ...pinParams, payload: { boardId } }), /Ziel-Pinnwand/);
}
for (const scheduledAt of ['', 'invalid', '2000-01-01T00:00:00.000Z']) {
  await assert.rejects(queueService.enqueueJob('owner', { ...pinParams, scheduledAt, payload: { boardId: 'board-42' } }), /Veröffentlichungstermin in der Zukunft/);
}
assert.equal(queueReads, 0);
assert.equal(queueWrites.length, 0);
await queueService.enqueueJob('owner', { ...pinParams, payload: { title: 'Testpin', boardId: 'board-42', boardName: 'Gesund ab 50' } });
assert.equal(queueReads, 1);
assert.equal(queueWrites.length, 2);
assert.equal(queueWrites[0].payload.boardId, 'board-42');
assert.equal(queueWrites[0].scheduledAt, pinParams.scheduledAt);
assert.equal(queueWrites[1].scheduledAt, pinParams.scheduledAt);
assert.equal(queueWrites[1].publishingJobId, queueWrites[0].id);
const [publishingJob, schedulerJob] = queueWrites;
const publishingPath = `publishingJobs/${publishingJob.id}`;
const schedulerPath = `schedulerJobs/${schedulerJob.id}`;
writeError = Object.assign(new Error('simulated batch rejection'), { code: 'permission-denied' });
await assert.rejects(scheduleService.savePublicationSchedule('owner', publishingJob, schedulerJob), /permission-denied/);
assert.equal(documents[publishingPath], undefined);
assert.equal(documents[schedulerPath], undefined);
writeError = null;
await scheduleService.savePublicationSchedule('owner', publishingJob, schedulerJob);
assert.equal(documents[schedulerPath].publishingJobId, documents[publishingPath].id);
const { buildPublicationEntries } = await import('../src/utils/publicationCalendar');
const entries = buildPublicationEntries([], [], [documents[publishingPath]], []);
assert.equal(entries[0].status, 'planned');
assert.equal(entries[0].at, pinParams.scheduledAt);
delete (globalThis as any).__publishingScheduleAudit;
// Browser-upload regression: large embedded images and nested tags must not reach Firestore unchanged.
const largeImage = 'data:image/png;base64,' + 'A'.repeat(1_100_000);
assert.throws(() => assertQueueDocumentFits({ payload: { imageUrl: largeImage } }), /document-too-large/);
await assert.rejects(scheduleService.savePublishingJob('owner', { id: 'oversized', payload: { imageUrl: largeImage } } as any), /document-too-large/);
assert.equal(documents['publishingJobs/oversized'], undefined);
assert.throws(() => assertQueueDocumentFits({ payload: { tags: [['community']] } }), /nested-array/);
let canvasDraws = 0;
const qualities: number[] = [];
const dimensions: number[][] = [];
const previousImage = (globalThis as any).Image;
const previousDocument = (globalThis as any).document;
(globalThis as any).Image = class {
  naturalWidth = 2160; naturalHeight = 3240;
  onload?: () => void;
  set src(_value: string) { queueMicrotask(() => this.onload?.()); }
};
(globalThis as any).document = { createElement: () => ({
  width: 0, height: 0,
  getContext() { const canvas = this; return { fillRect: () => {}, drawImage: () => { canvasDraws++; dimensions.push([canvas.width, canvas.height]); } }; },
  toDataURL(type: string, quality: number) { assert.equal(type, 'image/jpeg'); qualities.push(quality); return 'data:image/jpeg;base64,' + 'A'.repeat(quality > .84 ? 900_000 : 600_000); },
}) };
try {
  existingQueueJobs = [];
  const payload = { title: 'Pin mit Upload', boardId: 'board-42', targetUrl: 'https://wearereal.com/de/tribe/wearereal?real=2002708', imageUrl: largeImage, tags: [['community'], 'echte Verbindung'] };
  const untouched = structuredClone(payload);
  const writesBefore = queueWrites.length;
  await queueService.enqueueJob('owner', { ...pinParams, payload });
  const saved = queueWrites[writesBefore];
  assert.equal(queueWrites.length, writesBefore + 2);
  assert.equal(saved.payload.imageUrl, undefined);
  assert.ok(saved.payload.imageBase64.startsWith('data:image/jpeg;base64,'));
  assert.ok(saved.payload.imageBase64.length <= MAX_QUEUE_IMAGE_CHARS);
  assert.deepEqual(saved.payload.tags, ['community', 'echte Verbindung']);
  assert.equal(saved.payload.targetUrl, payload.targetUrl);
  assert.deepEqual(payload, untouched, 'Das Originalbild und der gespeicherte Pin dürfen nicht verändert werden.');
  assertQueueDocumentFits(saved);
  assert.deepEqual(dimensions, [[1080, 1620]]);
  assert.equal(canvasDraws, 1);
  assert.deepEqual(qualities, [.92, .84]);
  const remote = await preparePinterestQueuePayload({ title: 'Remote', imageUrl: 'https://example.com/pin.png', imageBase64: largeImage });
  assert.equal(remote.imageBase64, undefined, 'Eine vom Publisher ungenutzte Inline-Kopie darf den Auftrag nicht vergrößern.');
  assert.equal(remote.imageUrl, 'https://example.com/pin.png');
  const small = await preparePinterestQueuePayload({ title: 'Small', imageUrl: 'data:image/png;base64,AAAA' });
  assert.equal(small.imageBase64, 'data:image/png;base64,AAAA');
  assert.equal(canvasDraws, 1, 'Kleine PNGs bleiben unverändert.');
  await assert.rejects(preparePinterestQueuePayload({ title: 'Broken', imageUrl: 'data:image/png;base64,broken!' }), /invalid-image/);
  (globalThis as any).document.createElement = () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,' + 'A'.repeat(900_000) });
  const failedBefore = queueWrites.length;
  await assert.rejects(queueService.enqueueJob('owner', { ...pinParams, payload }), /document-too-large/);
  assert.equal(queueWrites.length, failedBefore, 'Nicht passende Bilder dürfen keinen halben Auftrag erzeugen.');
} finally {
  if (previousImage === undefined) delete (globalThis as any).Image; else (globalThis as any).Image = previousImage;
  if (previousDocument === undefined) delete (globalThis as any).document; else (globalThis as any).document = previousDocument;
}
assert.deepEqual(pinterestBase64Media('data:image/jpeg;base64,AAAA'), { source_type: 'image_base64', content_type: 'image/jpeg', data: 'AAAA' });
assert.equal(pinterestBase64Media('data:image/png;base64,AAAA').content_type, 'image/png');
assert.equal(pinterestBase64Media('AAAA').content_type, 'image/png', 'Alte rohe PNG-Aufträge bleiben lesbar.');
assert.throws(() => pinterestBase64Media('data:image/svg+xml;base64,AAAA'), /nicht unterstütztes/);
const originalFetch = globalThis.fetch;
try {
  let publishedPayload: any;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    publishedPayload = JSON.parse(String(init.body));
    return { ok: true, json: async () => ({ id: 'mock-pin' }) } as Response;
  }) as typeof fetch;
  const result = await queueService.publishPin({ payload: { title: 'JPEG', boardId: 'board', targetUrl: 'https://example.com', imageBase64: 'data:image/jpeg;base64,AAAA' } }, 'mock-token');
  assert.equal(result.success, true);
  assert.equal(publishedPayload.media_source.content_type, 'image/jpeg');
  assert.equal(publishedPayload.media_source.data, 'AAAA');
} finally { globalThis.fetch = originalFetch; }


// A completed upload blocks only that exact YouTube video, never its replacement.
const youtubeParams = { projectId: 'project', contentProjectId: 'content', contentId: 'yt_video_main', platform: 'YOUTUBE', contentType: 'VIDEO', scheduledAt: pinParams.scheduledAt, payload: { title: 'New video', metadata: { videoId: 'new-upload' } } };
const oldYouTubeJob = { ...youtubeParams, id: 'old-job', status: 'PUBLISHED', payload: { title: 'Old video', metadata: { videoId: 'old-upload' } } };
existingQueueJobs = [oldYouTubeJob];
const beforeYouTube = queueWrites.length;
await queueService.enqueueJob('owner', youtubeParams);
assert.equal(queueWrites.length, beforeYouTube + 2);
assert.equal(queueWrites[beforeYouTube].payload.metadata.videoId, 'new-upload');
assert.equal(oldYouTubeJob.status, 'PUBLISHED');
assert.equal(oldYouTubeJob.payload.metadata.videoId, 'old-upload');
for (const status of ['SCHEDULED', 'PUBLISHING', 'PUBLISHED']) {
  existingQueueJobs = [{ ...queueWrites[beforeYouTube], status }];
  await assert.rejects(queueService.enqueueJob('owner', youtubeParams), /bereits/);
}
assert.equal(matchesPublishingTarget(oldYouTubeJob as any, youtubeParams as any), false);
assert.equal(matchesPublishingTarget(queueWrites[beforeYouTube], youtubeParams as any), true);
assert.equal(matchesCurrentYouTubeUpload(oldYouTubeJob as any, { youtubeVideo: { videoId: 'new-upload' } } as any), false);
assert.equal(matchesCurrentYouTubeUpload(queueWrites[beforeYouTube], { youtubeVideo: { videoUrl: 'https://youtu.be/new-upload' } } as any), true);
const shortJob = { ...oldYouTubeJob, contentId: 'short_0', contentType: 'SHORT' };
assert.equal(matchesCurrentYouTubeUpload(shortJob as any, { youtubeShorts: [{ videoId: 'new-upload' }] } as any), false);
assert.equal(matchesCurrentYouTubeUpload(shortJob as any, { youtubeShorts: [{ videoId: 'old-upload' }] } as any), true);
console.log('YouTube-Aufträge geprüft: neue Video-ID einreihbar, gleicher Upload gegen Doppelveröffentlichung geschützt.');
delete (globalThis as any).__pinterestQueueAudit;
assert.match(calendar, /handlePinterestBoardChange/);
assert.match(calendar, /await FirestoreContentService.updatePinterestJobBoard/);
assert.match(calendar, /pinterestBoardId: board.id/);
console.log('Pinterest-Pinnwand geprüft: Auswahl, Queue-Payload, atomare Korrektur und Schutz laufender Aufträge erfolgreich.');

// Run the calendar's actual board loader and mount effect with isolated hooks.
const boardEffects: Array<() => (() => void)> = [];
const boardRequest = { current: 0 };
let boardCalls = 0;
let boardList: unknown[] = [];
let boardLoading = false;
let boardNotice: any;
let boardResponse: any = { success: true, boards: [{ id: 'board-42', name: 'Abnehmen ab 50' }] };
let pendingBoardResponse: ((value: any) => void) | undefined;
const boardContext = vm.createContext({
  user: { uid: 'owner' }, userId: 'owner', project: { pinterestPins: [{}] },
  hubText: (text: string) => text,
  useRef: () => boardRequest, useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => (() => void)) => { boardEffects.push(fn); },
  setPinterestBoards: (boards: unknown[]) => { boardList = boards; },
  setLoadingPinterestBoards: (value: boolean) => { boardLoading = value; },
  setActionNotice: (notice: unknown) => { boardNotice = notice; },
  pinterestService: { async getBoards() { boardCalls++; return boardResponse; } },
});
const boardLoaderSource = calendar.slice(calendar.indexOf('  const pinterestBoardsRequest'), calendar.indexOf('  const handlePinterestBoardChange'));
vm.runInContext(ts.transpileModule(boardLoaderSource + '\nglobalThis.reloadBoards = loadPinterestBoards;', {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText, boardContext);
const cleanupBoardLoad = boardEffects[0]();
await new Promise(setImmediate);
assert.equal(boardCalls, 1, 'Opening a signed-in calendar must automatically fetch boards.');
assert.equal((boardList[0] as any).id, 'board-42');
assert.equal(boardLoading, false);
boardResponse = { success: false, boards: [], error: 'Verbindung erneuern' };
await boardContext.reloadBoards();
assert.equal(boardNotice.text, 'Verbindung erneuern');
assert.equal(boardLoading, false);
boardResponse = { success: true, boards: [] };
await boardContext.reloadBoards();
assert.match(boardNotice.text, /Keine Pinterest-Pinnwand/);
boardResponse = new Promise(resolve => { pendingBoardResponse = resolve; });
const staleLoad = boardContext.reloadBoards();
cleanupBoardLoad();
boardList = [];
pendingBoardResponse!({ success: true, boards: [{ id: 'old-account-board' }] });
await staleLoad;
assert.equal(boardList.length, 0, 'An obsolete response must not populate boards after leaving the calendar or changing accounts.');
boardContext.user = null;
boardEffects[0]();
assert.equal(boardCalls, 4, 'A signed-out calendar must not request boards.');
assert.match(calendar.slice(calendar.indexOf("{item.platform === 'PINTEREST' && (")), /onClick=\{\(\) => void loadPinterestBoards\(\)\}/);
console.log('Kalender-Pinnwände geprüft: automatisches Laden, Fehler, leere Liste, Wiederholung, veraltete Antworten und Laden direkt beim Pin.');

// Exercise the calendar's date conversion and early-publication action.
let earlyPublishConfirmed = false;
let manualReschedules = 0;
const calendarTimingContext = vm.createContext({
  user: { uid: 'owner' }, hasPendingDate: false, savingDateRef: { current: false }, language: 'de',
  hubText: (value: string) => value, window: { confirm: () => earlyPublishConfirmed },
  setActiveJobRunningId() {}, setActionNotice() {}, loadJobs() {},
  FirestoreContentService: { async reschedulePublishingJob() { manualReschedules++; } },
});
const calendarTimingSource = calendar.slice(calendar.indexOf('const formatLocalDateTime'), calendar.indexOf('interface ContentCalendarTabProps'));
const executeJobStart = calendar.indexOf('  const handleExecuteJob');
const executeJobSource = calendar.slice(executeJobStart, calendar.indexOf('\n  const ', executeJobStart + 10));
vm.runInContext(ts.transpileModule(calendarTimingSource + executeJobSource
  + '\nglobalThis.testTiming = { toScheduledIso, formatLocalDateTime, handleExecuteJob };', {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText, calendarTimingContext);
const calendarTiming = calendarTimingContext.testTiming;
assert.equal(calendarTiming.toScheduledIso(calendarTiming.formatLocalDateTime(pinParams.scheduledAt)), pinParams.scheduledAt);
for (const date of ['', 'invalid', '2099-02-31T12:00', '2000-12-11T09:00']) {
  assert.throws(() => calendarTiming.toScheduledIso(date), /Datum|Veröffentlichungstermin/);
}
const futureJob = { id: 'pin', status: 'SCHEDULED', scheduledAt: pinParams.scheduledAt };
await calendarTiming.handleExecuteJob(futureJob);
assert.equal(manualReschedules, 0);
earlyPublishConfirmed = true;
await calendarTiming.handleExecuteJob(futureJob);
assert.equal(manualReschedules, 1);
calendarTimingContext.hasPendingDate = true;
await calendarTiming.handleExecuteJob(futureJob);
assert.equal(manualReschedules, 1);
console.log('Kalendertermine und Bestätigung vor vorzeitiger Veröffentlichung geprüft.');

let rejectedEnqueue = true;
let calendarProjectUpdate: any;
let pinError = '';
const calendarPin = {
  id: 'pin_0', type: 'pinterest', platform: 'PINTEREST', title: 'Testpin', scheduledDate: '2099-12-11T09:00',
};
const enqueueContext = vm.createContext({
  Error, user: { uid: 'owner' }, hasPendingDate: false, savingDateRef: { current: false }, enqueueInProgress: { current: false },
  savingBoardId: null, items: [calendarPin], toCanonicalStatus: (value: string) => value,
  project: { id: 'content', projectSettings: { id: 'project' }, calendarItems: [], pinterestPins: [{}] },
  supportsPublishingQueue: () => true, hubText: (value: string) => value, preparePayload: async () => ({}),
  setIsEnqueueing() {}, setPublishingJobs() {}, setActionNotice() {}, loadJobs() {},
  setEnqueueErrors: (update: (errors: Record<string, string>) => Record<string, string>) => { pinError = update({}).pin_0; },
  onUpdateProject: async (project: unknown) => { calendarProjectUpdate = project; return true; },
  PublishingService: { async enqueueJob() {
    if (rejectedEnqueue) throw new Error('simulierter Firestore-Fehler');
    return { publishingJob: { id: 'job-42', scheduledAt: pinParams.scheduledAt } };
  } },
});
const enqueueSource = calendar.slice(calendar.indexOf('  const handleEnqueueItem'), calendar.indexOf('  // Approve all & enqueue all'));
const statusSource = calendar.slice(calendar.indexOf('  const handleStatusChange'), calendar.indexOf('  // All platform publishing'));
vm.runInContext(ts.transpileModule(calendarTimingSource + enqueueSource + statusSource
  + '\nglobalThis.schedulePin = () => handleStatusChange("pin_0", "SCHEDULED");', {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText, enqueueContext);
await enqueueContext.schedulePin();
assert.equal(calendarProjectUpdate, undefined);
assert.equal(pinError, 'simulierter Firestore-Fehler');
rejectedEnqueue = false;
await enqueueContext.schedulePin();
assert.equal(calendarProjectUpdate.pinterestPins[0].status, 'scheduled');
assert.equal(calendarProjectUpdate.calendarItems[0].publishingJobId, 'job-42');
assert.equal(calendarProjectUpdate.calendarItems[0].scheduledDate, pinParams.scheduledAt);
console.log('Pinterest-Status und Kalendertermin folgen der bestätigten Speicherung in Firestore.');
