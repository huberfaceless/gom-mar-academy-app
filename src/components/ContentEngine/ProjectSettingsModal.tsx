import { PinWindowFields } from './PinWindowFields';
import { validWindow } from '../../utils/pinSchedule';
import { PinBrandFields } from './PinBrandFields';
import { WEAREREAL_SOURCE_URL } from '../../utils/wearerealPromotion';
import { automaticWordPressPublication, wordpressSiteOrigin, GOMO_WORDPRESS_ORIGIN } from '../../utils/wordpressSites';
import { publicResearchUrl, resolveEditorialStrategy } from '../../utils/editorialStrategy';
import { resolveProjectBlogDefaults } from '../../utils/projectBlogDefaults';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import React, { useEffect, useState } from 'react';
import { X, Save, Plus, Trash2, Globe, Sparkles, Building2 } from 'lucide-react';
import { resolvePinterestTargetUrl } from '../../utils/pinterestTargetUrl';
import { ProjectSettings } from '../../types/contentEngine';

interface ProjectSettingsModalProps {
  fixedPinPosition?: boolean;
  videoEnabled?: boolean;
  isOpen: boolean;
  onClose: () => void;
  project: ProjectSettings;
  onSave: (updated: ProjectSettings) => void;
}

export const ProjectSettingsModal: React.FC<ProjectSettingsModalProps> = ({
  isOpen,
  fixedPinPosition = false,
  videoEnabled = false,
  onClose,
  project,
  onSave,
}) => {
  const { language, hubText } = useContentHubCopy();
  const [formData, setFormData] = useState<ProjectSettings>({ ...project });
  const [newTopic, setNewTopic] = useState('');
  const [logoBusy,setLogoBusy] = useState(false);
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setFormData({ ...project, coreTopics: [...project.coreTopics] });
      setNewTopic('');
      setLinkError('');
    }
  }, [isOpen, project]);

  if (!isOpen) return null;

  const handleAddTopic = () => {
    if (!newTopic.trim()) return;
    if (!formData.coreTopics.includes(newTopic.trim())) {
      setFormData({
        ...formData,
        coreTopics: [...formData.coreTopics, newTopic.trim()],
      });
    }
    setNewTopic('');
  };

  const handleRemoveTopic = (topicToRemove: string) => {
    setFormData({
      ...formData,
      coreTopics: formData.coreTopics.filter((t) => t !== topicToRemove),
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (logoBusy || (formData.pinWindow && !validWindow(formData.pinWindow))) return;
    let defaultTargetUrl: string;
    try { defaultTargetUrl = resolvePinterestTargetUrl(formData.defaultTargetUrl); }
    catch (error) { setLinkError((error as Error).message); return; }
    const competitorWebsites = (formData.editorialStrategy?.competitorWebsites || []).map(url => url.trim()).filter(Boolean);
    if (competitorWebsites.length > 5 || competitorWebsites.some(url => !publicResearchUrl(url))) {
      setLinkError(hubText('Bitte höchstens fünf öffentliche HTTPS-Websites für die Recherche angeben.')); return;
    }
    onSave({ ...formData, editorialStrategy: resolveEditorialStrategy(formData), defaultTargetUrl, blogDefaults: resolveProjectBlogDefaults(formData) });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{hubText("Projekt-Einstellungen bearbeiten")}</h2>
              <p className="text-xs text-slate-500">{hubText("Zentrale Marken- und Zielgruppen-Parameter für die KI-Generierung")}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          <p className="text-sm text-slate-600">{hubText("Passe diese Vorlage an dein eigenes Business an. Trage deine Website, Zielseite und Kanalnamen ein. Wenn du noch keine Website hast, kannst du das Feld leer lassen.")}</p>
          <div>
            <label htmlFor="content-project-language" className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText('Inhaltssprache')}</label>
            <select id="content-project-language" value={formData.language || 'de'}
              onChange={event => setFormData({ ...formData, language: event.target.value as ProjectSettings['language'] })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm">
              <option value="de">{hubText('Deutsch')}</option>
              <option value="en">{hubText('Englisch')}</option>
              <option value="pl">{hubText('Polnisch')}</option>
            </select>
            <p className="mt-1 text-xs text-slate-500">{hubText('Diese Sprache gilt für neu erzeugte Inhalte. Gespeicherte Inhalte werden nicht automatisch übersetzt.')}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Projektname")}</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                {hubText("Website für Analyse & Markenbezug")}
              </label>
              <input
                type="url"
                placeholder={hubText("https://deine-website.at")}
                value={formData.websiteUrl}
                onChange={(e) => setFormData({ ...formData, websiteUrl: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Zielgruppe & Persona")}</label>
            <input
              type="text"
              value={formData.targetAudience}
              onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value })}
              required
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Kernthemen & Nischen")}</label>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                placeholder={hubText("Neues Thema hinzufügen...")}
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTopic();
                  }
                }}
                className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-hidden focus:bg-white focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleAddTopic}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {formData.coreTopics.map((topic) => (
                <span
                  key={topic}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200/80 text-emerald-800 rounded-lg text-xs font-semibold"
                >
                  {topic}
                  <button
                    type="button"
                    onClick={() => handleRemoveTopic(topic)}
                    className="hover:text-rose-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Standard-Link für Empfehlungen und Werbung")}</label>
              <input
                type="url"
                maxLength={2048}
                aria-label={hubText("Standard-Link für Empfehlungen und Werbung")}
                aria-invalid={Boolean(linkError)}
                aria-describedby="project-link-help"
                placeholder={hubText("https://deine-zielseite.at (optional)")}
                value={formData.defaultTargetUrl || ''}
                onChange={(e) => { setFormData({ ...formData, defaultTargetUrl: e.target.value }); setLinkError(''); }}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
              />
              <p id="project-link-help" className="mt-2 text-xs text-slate-600">{hubText("Diese Adresse ist die Vorgabe für Briefing, Blog, Pinterest, YouTube und Shorts. Beim Erstellen kannst du gezielt eine andere Adresse wählen. Bestehende Inhalte behalten ihren bisherigen Link.")}</p>
              {linkError && <p role="alert" className="mt-1 text-xs text-rose-700">{linkError}</p>}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Standard Call to Action (CTA)")}</label>
              <input
                type="text"
                value={formData.defaultCta}
                onChange={(e) => setFormData({ ...formData, defaultCta: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Brand Voice & Tonalität")}</label>
            <textarea
              rows={2}
              value={formData.brandVoice}
              onChange={(e) => setFormData({ ...formData, brandVoice: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("Standard Pinterest Board Name")}</label>
              <input
                type="text"
                value={formData.pinterestBoardDefault || ''}
                onChange={(e) => setFormData({ ...formData, pinterestBoardDefault: e.target.value })}
                placeholder={hubText("Name deiner Pinterest-Pinnwand (optional)")}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">{hubText("YouTube Kanal Name")}</label>
              <input
                type="text"
                value={formData.youtubeChannelName || ''}
                onChange={(e) => setFormData({ ...formData, youtubeChannelName: e.target.value })}
                placeholder={hubText("Name deines YouTube-Kanals (optional)")}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:border-emerald-500 outline-hidden"
              />
            </div>
          </div>

          <PinWindowFields value={formData.pinWindow} change={pinWindow=>setFormData(prev=>({...prev,pinWindow}))}/>
          <PinBrandFields videoEnabled={videoEnabled} key={formData.id} project={formData} busy={logoBusy} setBusy={setLogoBusy}
            update={pinBrand=>setFormData(prev=>({...prev,pinBrand}))}/>
          {wordpressSiteOrigin(formData.websiteUrl) === GOMO_WORDPRESS_ORIGIN && <label className="block rounded-xl border border-emerald-200 p-4 text-sm">
            <input type="checkbox" checked={automaticWordPressPublication(formData)} onChange={event => setFormData({ ...formData, wordpressAutoPublish: event.target.checked })} />{' '}
            {hubText("Neue Blogartikel sofort auf gomo-marketing.at veröffentlichen")}
            <span className="mt-2 block text-slate-600">{hubText("Nach der Erstellung und Cloud-Speicherung öffentlich veröffentlichen, einschließlich SEO-Daten, GEO-Kurzantwort und Kategorie. Die WordPress- und SEOPress-Verbindung müssen eingerichtet sein.")}</span>
          </label>}
          <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-bold">{hubText('Storytelling & Pin-Textposition')}</legend>
            {formData.promotionPreset === 'wearereal' && <p className="text-xs text-slate-600">
              {hubText('WeAreReal: Gemeinschaft, Vertrauen, Wissensaustausch und Zusammenarbeit. Quelle: Advertorial auf Forbes.at vom 5. November 2026; keine unabhängige Forbes-Empfehlung.')}<br />
              <a href={WEAREREAL_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="underline">{hubText('Quellenartikel öffnen')}</a>
            </p>}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={formData.storytelling === true} onChange={event => setFormData({ ...formData, storytelling: event.target.checked })} />
              {hubText('Mini-Stories: Alltagsszene, Spannung, Wendepunkt und Einladung')}
            </label>
            <p className="text-xs text-slate-600">{hubText('Wiedererkennen und Neugier wecken, ohne erfundene Erfahrungen oder Mitgliederstimmen. Gilt für neu erzeugte Inhalte.')}</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" disabled={fixedPinPosition} checked={fixedPinPosition || formData.pinterestTextPosition === 'bottom-left'} onChange={event => { const next = { ...formData }; if (event.target.checked) next.pinterestTextPosition = 'bottom-left'; else delete next.pinterestTextPosition; setFormData(next); }} />
              {hubText('Pin-Texte immer linksbündig unten platzieren')}
            </label>
            <p className="text-xs text-slate-600">{hubText('Feste Position in Vorschau und Bildexport, auch bei analysierten Designvorlagen. Wird beim Rendern mit diesen Projektvorgaben angewendet.')}</p>
          </fieldset>
          <fieldset className="space-y-3 rounded-xl border border-emerald-200 p-4">
            <legend className="px-1 text-sm font-bold">{hubText('Recherche und redaktionelle Strategie')}</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={resolveEditorialStrategy(formData).competitorResearch}
                onChange={event => setFormData({ ...formData, editorialStrategy: { ...resolveEditorialStrategy(formData), competitorResearch: event.target.checked } })} />
              {hubText('Vor neuen Briefings passende Mitbewerber recherchieren')}
            </label>
            <p className="text-xs text-slate-600">{hubText('Die Recherche verwendet eine zusätzliche KI-Websuche und kann länger dauern sowie zusätzliche API-Kosten verursachen. Ergebnis, Datum und Quellen werden mit dem Briefing gespeichert. Ohne belegbare Recherche wird die Erstellung gestoppt.')}</p>
            <label className="block text-sm font-semibold">{hubText('Mitbewerber-Websites (optional, eine HTTPS-Adresse je Zeile)')}
              <textarea rows={3} maxLength={10240} value={(formData.editorialStrategy?.competitorWebsites || []).join('\n')}
                onChange={event => setFormData({ ...formData, editorialStrategy: { ...resolveEditorialStrategy(formData), competitorWebsites: event.target.value.split('\n') } })}
                className="mt-1 block w-full rounded-xl border border-slate-300 p-3 font-normal" />
            </label>
            <p className="text-xs text-slate-600">{hubText('Ohne Vorgaben sucht die KI nach Anbietern für die gespeicherte Zielgruppe und das jeweilige Thema. Es werden nur öffentlich auffindbare Inhalte berücksichtigt.')}</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={resolveEditorialStrategy(formData).boldHonest}
                onChange={event => setFormData({ ...formData, editorialStrategy: { ...resolveEditorialStrategy(formData), boldHonest: event.target.checked } })} />
              {hubText('Hart, ehrlich, glasklar: klare Thesen und begründete Gegenpositionen')}
            </label>
            <p className="text-xs text-slate-600">{hubText('Zugespitzt in der Haltung, präzise bei den Fakten. Keine erfundenen Belege, Gegner, Erfolgsversprechen oder Angst- und Schamtricks. Beobachtung, Meinung und Unsicherheit werden getrennt.')}</p>
          </fieldset>

          <fieldset className="space-y-2 rounded-xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-bold">{hubText('SEO-/GEO-Vorgaben für neue Blogartikel')}</legend>
            <p className="text-xs text-slate-600">{hubText('Diese Vorgaben werden mit dem Projekt gespeichert und bei neuen Artikeln automatisch angewendet. Keyword, Beschreibung und Kurzantwort werden passend zum jeweiligen Thema erstellt.')}</p>
            {([
              ['keywordChecks', 'Keyword im SEO-Titel, in der Beschreibung und in einer Zwischenüberschrift sicherstellen'],
              ['shortUrls', 'Kurze URL-Slugs automatisch vorbereiten'],
              ['geoSummary', 'Sichtbare GEO-Kurzantwort ergänzen'],
              ['internalLinks', 'Passende veröffentlichte WordPress-Artikel intern verlinken'],
              ['verifiedSources', 'Bis zu zwei erreichbare Fachstellenquellen automatisch auswählen'],
              ['imageAsFeatured', 'Ein ausgewähltes Artikelbild zusätzlich als Beitragsbild verwenden'],
            ] as const).map(([key, label]) => <label key={key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name={`blogDefaults.${key}`} checked={resolveProjectBlogDefaults(formData)[key]} onChange={event => setFormData({ ...formData, blogDefaults: { ...resolveProjectBlogDefaults(formData), [key]: event.target.checked } })} />
              {hubText(label)}
            </label>)}
            <p className="text-xs text-slate-600">{hubText('Bilder und Alt-Texte werden weiterhin passend zum einzelnen Artikel gewählt. Die fachliche Prüfung vor Veröffentlichung bleibt erforderlich.')}</p>
          </fieldset>

          {/* Footer actions */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900"
            >{hubText("Abbrechen")}</button>
            <button
              type="submit" disabled={logoBusy || Boolean(formData.pinWindow && !validWindow(formData.pinWindow))}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl shadow-xs flex items-center gap-2"
            >
              <Save className="w-4 h-4" />{hubText("Einstellungen speichern")}</button>
          </div>
        </form>
      </div>
    </div>
  );
};
