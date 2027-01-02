import { useState, useEffect, useRef } from 'react';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import type { PinterestPin, ProjectSettings } from '../../types/contentEngine';
import { renderPinToCanvas } from '../../utils/pinterestCanvasRenderer';
import { calendarRequest } from '../../services/publicationCalendarService';
import { safeCalendarUrl } from '../../utils/publicationCalendar';
import { PinVideoPreview } from './PinVideo';

type Card = {
  pin: PinterestPin; index: number; title: string; status: string; date: string;
  jobId?: string; videoId?: string; image?: string; board?: string;
};

function ImagePreview({ card, settings, fallback }: { card: Card; settings: ProjectSettings; fallback: string }) {
  const { pin, jobId, image } = card;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setSrc('');
    async function load() {
      if (!jobId && (pin.weeklyLayout !== undefined || settings.pinBrand)) {
        const source = document.createElement('canvas');
        await renderPinToCanvas(source, pin, settings);
        if (!signal.aborted) canvas.current?.getContext('2d')?.drawImage(source, 0, 0, 240, 360);
        return;
      }
      const raw = image || (jobId ? (await calendarRequest<{image?: string}>('/images/' + encodeURIComponent(jobId), {signal})).image : '');
      const url = raw && /^data:image\/(png|jpeg|webp);base64,/i.test(raw) ? raw : safeCalendarUrl(raw);
      if (!url) throw new Error();
      if (!signal.aborted) setSrc(url);
    }
    load().catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [pin, settings, jobId, image]);
  if (failed) return <p>{fallback}</p>;
  return src ? <img src={src} alt={pin.title} referrerPolicy="no-referrer" onError={() => setFailed(true)} className="w-full rounded-lg"/>
    : <canvas ref={canvas} width={240} height={360} className="w-full rounded-lg"/>;
}

export function PinCampaignPreview({ cards, settings }: { cards: Card[]; settings: ProjectSettings }) {
  const { language } = useContentHubCopy();
  const [open, setOpen] = useState(false);
  const t = {
    de: ['Pinterest-Vorschau', 'Bilder', 'Zum Eintrag', 'Bild nicht verfügbar'],
    en: ['Pinterest preview', 'Images', 'Go to entry', 'Image unavailable'],
    pl: ['Podgląd Pinterest', 'Obrazy', 'Przejdź do wpisu', 'Obraz niedostępny'],
  }[language];
  const videos = cards.filter(c => c.videoId).length;
  return <details onToggle={e => setOpen(e.currentTarget.open)} className="rounded-2xl border bg-white p-4">
    <summary className="cursor-pointer font-semibold">{t[0]} · MP4 {videos} · {t[1]} {cards.length - videos}</summary>
    {open && <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cards.map(card => <article key={card.index} className="flex min-w-0 flex-col gap-2 rounded-xl bg-slate-50 p-2 text-xs">
        <strong className="break-words">#{card.index + 1} {card.title}</strong>
        {card.videoId ? <PinVideoPreview key={card.videoId} id={card.videoId}/> :
          <ImagePreview card={card} settings={settings} fallback={t[3]}/>}
        <p className="mt-auto">{card.board}</p>
        <p>{card.status}</p>
        <time dateTime={card.date}>{card.date.replace('T',' ')}</time>
        <button type="button" className="rounded-lg border bg-white p-2 font-semibold text-teal-900"
          onClick={() => document.getElementById('pin-entry-' + card.index)?.focus()}>{t[2]} #{card.index + 1}</button>
      </article>)}
    </div>}
  </details>;
}
