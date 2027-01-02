import * as wearerealPromotion from '../src/utils/wearerealPromotion';
import * as additionalSocialContent from '../src/utils/additionalSocialContent';
import { automaticWordPressPublication, wordpressSiteOrigin } from '../src/utils/wordpressSites';
import { resolveEditorialStrategy } from '../src/utils/editorialStrategy';
import { campaignSourcePrompt } from '../src/utils/articleCampaign';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup as renderMarkup } from 'react-dom/server';
import { LanguageProvider } from '../src/context/LanguageContext';
import { contentLanguageInstruction, recommendationLabel } from '../server/contentGenerationLanguage';
import { contentHubText } from '../src/i18n/contentHubCopy';
const renderToStaticMarkup = (element: React.ReactNode) => renderMarkup(React.createElement(LanguageProvider, null, element));
import { PinterestPinsTab } from '../src/components/ContentEngine/PinterestPinsTab';
import { selectContentProjectScope } from '../src/utils/contentProjectSelection';
import { createBlogArticleProject } from '../src/utils/blogArticleProjects';
import { createOnlineBusinessProject } from '../src/utils/contentStorage';

// Exercise the real view's hooks, selection handlers and generation callbacks with isolated services.
const settings = createOnlineBusinessProject('topic-audit');
const article = (id: string, topic: string, projectSettings = settings) => ({ id, topic, projectSettings, contentBrief: { h1: topic }, blogArticle: { title: topic }, pinterestPins: [], calendarItems: [] });
const first = article('one', 'Ü50: Geld verdienen mit Affiliate');
const second = article('two', 'Ein anderes Artikelthema');
const otherSettings = { ...settings, id: 'other-brand', name: 'Anderes Projekt' };
const other = article('other', 'Thema der anderen Marke', otherSettings);
let saved = [first, second, other];
const slots: any[] = []; const deps: any[][] = [];
let cursor = 0; let dirty = false; let effects: Array<() => void> = [];
const hookReact = {
  useMemo: (factory: () => unknown) => factory(),
  createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
  useState(initial: any) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], (value: any) => { const next = typeof value === 'function' ? value(slots[i]) : value; if (!Object.is(next, slots[i])) { slots[i] = next; dirty = true; } }]; },
  useRef(value: any) { const i = cursor++; if (!(i in slots)) slots[i] = { current: value }; return slots[i]; },
  useEffect(effect: () => void, next: any[]) { const i = cursor++; if (!deps[i] || next.some((v, n) => !Object.is(v, deps[i][n]))) { deps[i] = next; effects.push(effect); } },
};
let signedIn = false; let cloudFails = false; let publicationFails = false;
const publicationEvents: any[] = [];
const requests: Array<{ kind: string; topic: string }> = [];
let resolveLinks: (value: any) => void;
let waitForLinks = false;
let waitForSeo = false;
let resolveSeo: (value: any) => void;
const AIContentService = {
  async prepareSeoGeo() {
    if (waitForSeo) return new Promise(resolve => { resolveSeo = resolve; });
    return { seoTitle: 'SEO-Titel', metaDescription: 'Beschreibung', focusKeyword: 'Keyword', answerSummary: 'Zusammenfassung' };
  },
  async addInternalLinks(_topic: string, _brief: any, _settings: any, article: any) {
    if (waitForLinks) return new Promise(resolve => { resolveLinks = resolve; });
    return { ...article, contentMarkdown: 'Text mit passenden Links', internalLinking: { state: 'checked', links: [] } };
  },
  async generateContentBrief(topic: string, _settings: unknown, _angle?: string, _url?: string, _cta?: string, _source?: unknown, draft?: any) {
    requests.push({ kind: 'brief', topic });
    return { brief: { mainKeyword: topic, ...draft, h1: draft?.mainKeyword || topic, needsResearchReview: false } };
  },
  async generateBlogArticle(topic: string, brief: any) { requests.push({ kind: 'blog', topic }); return { title: brief.h1 }; },
  async generateYouTubeScript() { return { title: 'Video' }; },
  async generateYouTubeShorts() { return []; },
  async generatePinterestPins(topic: string) { requests.push({ kind: 'pinterest', topic }); return [{ id: 'model-pin', title: topic, angle: 'solution', status: 'ai_generated' }]; },
};
const context = vm.createContext({ campaignSourcePrompt, contentLanguageInstruction, recommendationLabel, exports: {}, console, require(name: string) {
  if (name.endsWith('wearerealPromotion')) return wearerealPromotion;
  if (name.endsWith('additionalSocialContent')) return additionalSocialContent;
  if (name.endsWith('wordpressSites')) return { automaticWordPressPublication, wordpressSiteOrigin };
  if (name === 'react') return hookReact;
  if (name.endsWith('pinterestOAuthReturn')) return { readPinterestOAuthReturn: () => null };
  if (name.endsWith('useContentHubCopy')) return { useContentHubCopy: () => ({ language: 'de', hubText: (source: string, ...values: unknown[]) => contentHubText('de', source, ...values) }) };
  if (name.endsWith('AuthContext')) return { useAuth: () => ({ user: signedIn ? { uid: 'owner' } : null }) };
  if (name.endsWith('authenticatedFetch')) return { authenticatedFetch: async (url: string) => { publicationEvents.push({ kind: 'publish', url }); return Response.json(publicationFails ? { error: 'Bitte zuerst WordPress verbinden.' } : { status: 'publish', publishedUrl: 'https://gomo-marketing.at/mein-artikel/' }, { status: publicationFails ? 400 : 200 }); } };
  if (name.endsWith('firestoreContentService')) return { FirestoreContentService: {
    async syncLocalDataToFirestore() {}, async getProjectSettings() { return [settings, otherSettings]; }, async getContentProjects() { return saved; },
    async saveContentProject(_uid: string, project: any) { publicationEvents.push({ kind: 'save', project: structuredClone(project) }); if (cloudFails) throw new Error('Cloud-Testfehler'); },
  } };
  if (name.endsWith('contentStorage')) return {
    loadAllProjectSettings: () => [settings, otherSettings], loadAllContentProjects: () => saved,
    createStarterProjects: () => [settings], DEFAULT_VITAL50_PROJECT: { id: 'vital50' },
    saveOrUpdateContentProject(value: any) { saved = [value, ...saved.filter(p => p.id !== value.id)]; },
  };
  if (name.endsWith('editorialStrategy')) return { resolveEditorialStrategy };
  if (name.endsWith('contentProjectSelection')) return { selectContentProjectScope };
  if (name.endsWith('contentProjectAccess')) return { canUseContentProject: () => true };
  if (name.endsWith('blogArticleProjects')) return { createBlogArticleProject };
  if (name.endsWith('aiContentService')) return { AIContentService };
  return new Proxy({}, { get: (_target, key) => String(key) });
} });
vm.runInContext(ts.transpileModule(readFileSync('src/components/ContentEngine/ContentEngineView.tsx', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText, context);
const View = (context.exports as any).ContentEngineView;
let tree: any;
let adminRole = true;
const render = () => { for (let n = 0; n < 10; n++) { dirty = false; cursor = 0; effects = []; tree = View({ isAdmin: adminRole }); for (const effect of effects) effect(); if (!dirty) return; } throw new Error('Instabile Hooks'); };
const find = (predicate: (node: any) => boolean, node: any): any => {
  if (Array.isArray(node)) { for (const child of node) { const found = find(predicate, child); if (found) return found; } }
  else if (node && typeof node === 'object') { if (predicate(node)) return node; return node.props?.children ? find(predicate, node.props.children) : undefined; }
};
const input = () => find(n => n.type === 'input' && n.props['aria-label'] === 'Thema für den Inhaltsablauf', tree);
const component = (name: string) => find(n => n.type === name, tree);
render();
assert.equal(input().props.value, first.topic, 'Gespeicherter Artikel muss das Themenfeld beim Laden füllen.');
component('BlogArticleLibrary').props.onSelect(second.id); render();
assert.equal(input().props.value, second.topic);
input().props.onChange({ target: { value: 'Eigener neuer Themenentwurf' } }); render();
assert.equal(input().props.value, 'Eigener neuer Themenentwurf', 'Normale Renders dürfen Eingaben nicht überschreiben.');
component('BlogArticleLibrary').props.onSelect(first.id); render();
assert.equal(input().props.value, first.topic);
component('BlogEditorTab').props.onGeneratePinterest(); render();
component('AffiliateLinkModal').props.onConfirm(null); await new Promise(setImmediate); render();
assert.deepEqual(requests.at(-1), { kind: 'pinterest', topic: first.topic });
assert.equal(component('PinterestPinsTab').props.topic, first.topic);
assert.equal(component('PinterestPinsTab').props.projectSettings.pinterestTextPosition, 'bottom-left', 'Admin pins use the fixed position even for existing projects.');
assert.equal(first.projectSettings.pinterestTextPosition, undefined, 'Preview does not mutate existing project data.');
component('PinterestPinsTab').props.onGenerate(); render();
component('AffiliateLinkModal').props.onConfirm(null); await new Promise(setImmediate); render();
assert.deepEqual(requests.at(-1), { kind: 'pinterest', topic: first.topic });
component('BlogArticleLibrary').props.onCreate(); render();
component('AffiliateLinkModal').props.onConfirm(null, 'Zusätzlicher Artikel mit eigenem Thema'); await new Promise(setImmediate); render();
assert.equal(input().props.value, 'Zusätzlicher Artikel mit eigenem Thema');
assert.ok(saved.some(p => p.id === first.id && p.topic === first.topic));
const selector = find(n => n.type === 'select' && n.props.value === settings.id, tree);
selector.props.onChange({ target: { value: otherSettings.id } }); render();
assert.equal(input().props.value, other.topic, 'Ein Projektwechsel muss das passende Thema übernehmen.');
const html = renderToStaticMarkup(React.createElement(PinterestPinsTab, { pins: [], topic: first.topic, projectSettings: settings, onChange() {}, onOpenInstagram() {}, onGenerate() {} }));
assert.ok(html.includes(first.topic));
assert.ok(html.includes('Pinterest-Pins zu diesem Thema erstellen'));
console.log('Themenübergabe geprüft: Laden, Artikelauswahl, eigener Entwurf, zusätzlicher Artikel, Projektwechsel und Pinterest-Erstellung mit dem ausgewählten Thema.');

// A delayed link check must not overwrite an article edited while the request was running.
settings.websiteUrl = 'https://vital50.gomo-marketing.at';
const brandSelector = find(n => n.type === 'select' && n.props.value === otherSettings.id, tree);
brandSelector.props.onChange({ target: { value: settings.id } }); render();
component('BlogArticleLibrary').props.onSelect(first.id); render();
waitForLinks = true;
const pendingLinks = component('BlogEditorTab').props.wordpress.onAddInternalLinks();
component('BlogEditorTab').props.onChange({ ...first.blogArticle, title: 'Manuell geändert', contentMarkdown: 'Meine Änderung' }); render();
resolveLinks!({ ...first.blogArticle, contentMarkdown: 'Veraltete Antwort' });
await assert.rejects(pendingLinks, /inzwischen geändert/);
assert.equal(saved.find(p => p.id === first.id)?.blogArticle.title, 'Manuell geändert');
waitForLinks = false;
await component('BlogEditorTab').props.wordpress.onAddInternalLinks(); render();
assert.equal((saved.find(p => p.id === first.id)?.blogArticle as any).contentMarkdown, 'Text mit passenden Links');
console.log('Interne Linkprüfung überschreibt keine zwischenzeitlichen Artikeländerungen.');

const contentBeforeSeo = (saved.find(p => p.id === first.id)?.blogArticle as any).contentMarkdown;
await component('BlogEditorTab').props.seoGeo.onPrepare(); render();
assert.equal((saved.find(p => p.id === first.id)?.blogArticle as any).seoTitle, 'SEO-Titel');
assert.equal((saved.find(p => p.id === first.id)?.blogArticle as any).contentMarkdown, contentBeforeSeo);
waitForSeo = true;
const pendingSeo = component('BlogEditorTab').props.seoGeo.onPrepare();
component('BlogEditorTab').props.onChange({ ...component('BlogEditorTab').props.article, metaDescription: 'Meine neue Beschreibung' }); render();
resolveSeo!({ seoTitle: 'Veralteter Vorschlag', metaDescription: 'Veraltet' });
await assert.rejects(pendingSeo, /inzwischen geändert/);
assert.equal((saved.find(p => p.id === first.id)?.blogArticle as any).metaDescription, 'Meine neue Beschreibung');
console.log('SEO-/GEO-Vorbereitung erhält Artikeltext und zwischenzeitliche Änderungen.');

// Exercise publication through the actual new-article callback, including persistence failures.
settings.websiteUrl = 'https://gomo-marketing.at'; signedIn = true;
render(); await new Promise(setImmediate); render();
component('BlogArticleLibrary').props.onCreate(); render();
component('AffiliateLinkModal').props.onConfirm(null, 'Neuer öffentlicher Artikel'); await new Promise(setImmediate); render();
assert.deepEqual(publicationEvents.map(e => e.kind), ['save', 'publish', 'save']);
assert.equal(publicationEvents[0].project.blogArticle.status, undefined, 'Save original before publication');
assert.equal(publicationEvents.at(-1).project.blogArticle.status, 'published');
assert.equal(publicationEvents.at(-1).project.targetUrl, 'https://gomo-marketing.at/mein-artikel/');
publicationEvents.length = 0; publicationFails = true;
component('BlogArticleLibrary').props.onCreate(); render();
component('AffiliateLinkModal').props.onConfirm(null, 'Gespeichert trotz Verbindungsfehler'); await new Promise(setImmediate); render();
assert.deepEqual(publicationEvents.map(e => e.kind), ['save', 'publish']);
assert.ok(saved.some(p => p.topic === 'Gespeichert trotz Verbindungsfehler'));
publicationEvents.length = 0; cloudFails = true;
component('BlogArticleLibrary').props.onCreate(); render();
component('AffiliateLinkModal').props.onConfirm(null, 'Nicht ohne Cloud-Bestätigung'); await new Promise(setImmediate); render();
assert.deepEqual(publicationEvents.map(e => e.kind), ['save'], 'Never publish content not confirmed in Firestore');
console.log('Automatische Veröffentlichung: echte Academy-Erstellung speichert vor Veröffentlichung, übernimmt den bestätigten Link und erhält Artikel bei Cloud-/Verbindungsfehlern.');

publicationEvents.length = 0; cloudFails = false; publicationFails = false; settings.wordpressAutoPublish = false;
component('BlogArticleLibrary').props.onCreate(); render();
component('AffiliateLinkModal').props.onConfirm(null, 'Automatik bewusst ausgeschaltet'); await new Promise(setImmediate); render();
assert.deepEqual(publicationEvents.map(e => e.kind), ['save'], 'Explicit opt-out prevents publication');

const newTopic = 'Nebenverdienst mit einem Blog';
input().props.onChange({ target: { value: newTopic } }); render();
const startResearch = find(n => n.type === 'button' && JSON.stringify(n.props.children).includes('Recherche starten'), tree);
await startResearch.props.onClick(); render();
assert.equal(component('BriefEditorTab').props.needsResearchReview, true);
const briefCount = requests.filter(request => request.kind === 'brief').length;
component('BriefEditorTab').props.onGenerateAll(); render();
assert.equal(find(n => n.type?.name === 'AffiliateLinkModal', tree), undefined);
const researchedKeyword = 'Nebenverdienst ab 50 mit einem Blog';
const draft = component('BriefEditorTab').props.brief;
await component('BriefEditorTab').props.onChange({ ...draft, mainKeyword: researchedKeyword }); render();
await component('BriefEditorTab').props.onFinalizeBrief(); render();
assert.equal(component('BriefEditorTab').props.needsResearchReview, false);
assert.equal(component('BriefEditorTab').props.brief.h1, researchedKeyword);
component('BriefEditorTab').props.onGenerateAll(); render();
component('AffiliateLinkModal').props.onConfirm(null); await new Promise(setImmediate); render();
assert.equal(requests.filter(request => request.kind === 'brief').length, briefCount + 1);
assert.ok(saved.some(project => project.topic === newTopic && project.blogArticle?.title === researchedKeyword));
console.log('Das Komplett-Set verwendet das aktualisierte Briefing mit dem gewählten Hauptkeyword.');

// The admin opens a separate, unsaved WeAreReal preset instead of overwriting a project.
signedIn = true; render();
const weAreReal = find(n => n.type === 'button' && JSON.stringify(n.props.children).includes('WeAreReal-Projekt'), tree);
assert.ok(weAreReal);
weAreReal.props.onClick(); render();
const presetModal = find(n => n.props?.project?.promotionPreset === 'wearereal' && n.props?.isOpen === true, tree);
assert.ok(presetModal);
assert.equal(presetModal.props.project.defaultTargetUrl, wearerealPromotion.WEAREREAL_REFERRAL_URL);
assert.ok(saved.every(project => project.projectSettings.promotionPreset !== 'wearereal'), 'Opening a preset does not overwrite saved campaigns.');

adminRole = false; render();
assert.equal(find(n => n.type === 'button' && JSON.stringify(n.props.children).includes('WeAreReal-Projekt'), tree), undefined, 'Referral preset button belongs to the admin interface only.');
