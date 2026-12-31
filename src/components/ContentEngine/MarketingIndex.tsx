import type { CampaignArticle } from '../../utils/articleCampaign';
import { useEffect, useState } from 'react';
import { authenticatedFetch } from '../../services/authenticatedFetch';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';

const createLabel = {
  de: 'Kampagne aus diesem Artikel erstellen',
  en: 'Create a campaign from this article',
  pl: 'Utwórz kampanię z tego artykułu',
};

const copy = {
  de: ['Jetzt synchronisieren', 'Wird geladen …', 'Nicht mehr gefunden', 'Abruf fehlgeschlagen. Bitte erneut versuchen.', 'Noch kein Import', 'Eine Minute zwischen Abrufen warten.', 'Aktive Beiträge'],
  en: ['Sync now', 'Loading…', 'No longer found', 'Request failed. Please try again.', 'No import yet', 'Wait one minute between requests.', 'Active posts'],
  pl: ['Synchronizuj teraz', 'Wczytywanie…', 'Nie znaleziono', 'Błąd pobierania. Spróbuj ponownie.', 'Brak importu', 'Odczekaj minutę między próbami.', 'Aktywne wpisy'],
};
type Index = { syncedAt: string | null; articles: { id: number; title: string; link: string; missing: boolean; text: string }[] };

export function MarketingIndex({ host, disabled, onCampaign }: {
  host: string;
  disabled: boolean;
  onCampaign: (source: CampaignArticle) => void;
}) {
  const { language } = useContentHubCopy();
  const t = copy[language] || copy.de;
  const [data, setData] = useState<Index>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(0);
  async function request(sync: boolean, signal?: AbortSignal) {
    setBusy(true);
    setError(0);
    try {
      const response = await authenticatedFetch('/api/marketing-index/' + host + (sync ? '/sync' : ''),
        { method: sync ? 'POST' : 'GET', signal });
      if ([401, 403, 404].includes(response.status)) { setData(undefined); return; }
      if (!response.ok) { setError(response.status === 429 ? 5 : 3); return; }
      const next = await response.json();
      if (!signal?.aborted) setData(next);
    } catch { if (!signal?.aborted) setError(3); }
    finally { if (!signal?.aborted) setBusy(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    void request(false, controller.signal);
    return () => controller.abort();
  }, [host]);
  if (!data && !error) return null;
  return <section className="my-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <strong>Marketing Intelligence · {host}</strong>
      <button type="button" disabled={busy} onClick={() => void request(!!data)}
        className="rounded-lg bg-emerald-700 px-3 py-2 font-bold text-white disabled:opacity-60">{busy ? t[1] : t[0]}</button>
    </div>
    {error > 0 && <p role="alert" className="text-red-700">{t[error]}</p>}
    {data && <details className="mt-2">
      <summary className="cursor-pointer">{t[6]} ({data.articles.filter(a => !a.missing).length}) · {data.syncedAt ? new Date(data.syncedAt).toLocaleString(language) : t[4]}</summary>
      {data.articles.map(a => <details key={a.id} className="mt-2 border-t pt-2">
        <summary className="cursor-pointer">{a.missing && <b>{t[2]} · </b>}{a.title || a.id}</summary>
        <a className="break-all underline" href={a.link} target="_blank" rel="noopener noreferrer">{a.link}</a>
        {!a.missing && <div className="my-3">
          <button type="button" disabled={busy || disabled}
            className="rounded-lg bg-emerald-700 px-3 py-2 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            onClick={() => onCampaign({ title: a.title, contentMarkdown: a.text, url: a.link })}>
            {createLabel[language] || createLabel.de}
          </button>
        </div>}
        <p className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{a.text}</p>
      </details>)}
    </details>}
  </section>;
}
