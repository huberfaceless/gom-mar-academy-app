import { uploadPin } from './PinVideo';
import { useEffect, useRef, useState } from 'react';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import { authenticatedFetch } from '../../services/authenticatedFetch';
import type { PinterestPin, ProjectSettings } from '../../types/contentEngine';
import { preparePin, drawFrame, exportPin, type Scene, type Style, type Duration } from '../../utils/pinMotion';

const copy = {
  de: {
    title: 'Pin animieren', close: 'Schließen', duration: 'Dauer', play: 'Abspielen', pause: 'Pause',
    download: 'MP4 herunterladen', cancel: 'Export abbrechen', position: 'Videoposition', loading: 'Vorschau wird vorbereitet …',
    info: 'Speichern legt dieses Video für Pinterest fest. Nach Designänderungen erneut speichern.',
    noSteps: 'Für die Checkliste braucht der Pin Stichpunkte.',
    failed: 'Vorschau nicht verfügbar. Prüfe deine Admin-Anmeldung und das Pin-Bild.',
    unsupported: 'Kein H.264-Export verfügbar. Versuche es in einem aktuellen Chrome auf dem Desktop.',
    storage: 'MP4 erstellt. Upload fehlgeschlagen. Prüfe Verbindung und Speicherzugriff.',
    size: 'Das Video überschreitet 16 MB. Wähle eine kürzere Dauer.',
    format: 'Der Server konnte das MP4-Format nicht bestätigen.',
    assign: 'Video hochgeladen. Die Zuordnung zum Pin konnte nicht gespeichert werden.',
    error: 'Export fehlgeschlagen. Bitte erneut versuchen.',
    styles: { zoom: 'Sanfter Zoom', type: 'Zeile für Zeile', steps: 'Checkliste', split: 'Bild und Text', focus: 'Fokuskreis', curtain: 'Vorhang' },
  },
  en: {
    title: 'Animate Pin', close: 'Close', duration: 'Duration', play: 'Play', pause: 'Pause',
    download: 'Download MP4', cancel: 'Cancel export', position: 'Video position', loading: 'Preparing preview…',
    info: 'Save to use this video on Pinterest. Save again after design changes.',
    noSteps: 'Add bullet points to the Pin to use the checklist.',
    failed: 'Preview unavailable. Check your admin sign-in and Pin image.',
    unsupported: 'H.264 export unavailable. Try a recent desktop version of Chrome.',
    storage: 'MP4 created. Upload failed. Check your connection and storage access.',
    size: 'Video exceeds 16 MB. Choose a shorter duration.',
    format: 'The server could not verify the MP4 format.',
    assign: 'Video uploaded but could not be linked to the Pin.',
    error: 'Export failed. Please try again.',
    styles: { zoom: 'Gentle zoom', type: 'Line by line', steps: 'Checklist', split: 'Image and text', focus: 'Focus ring', curtain: 'Curtain' },
  },
  pl: {
    title: 'Animuj pin', close: 'Zamknij', duration: 'Czas trwania', play: 'Odtwórz', pause: 'Pauza',
    download: 'Pobierz MP4', cancel: 'Anuluj eksport', position: 'Pozycja filmu', loading: 'Przygotowywanie podglądu…',
    info: 'Zapisz film do publikacji na Pintereście. Po zmianie projektu zapisz ponownie.',
    noSteps: 'Dodaj punkty do pina, aby użyć listy kontrolnej.',
    failed: 'Podgląd niedostępny. Sprawdź logowanie administratora i obraz pina.',
    unsupported: 'Eksport H.264 jest niedostępny. Użyj aktualnej wersji Chrome na komputerze.',
    storage: 'Utworzono MP4. Przesyłanie nie powiodło się. Sprawdź połączenie i dostęp do pamięci.',
    size: 'Film przekracza 16 MB. Wybierz krótszy czas.',
    format: 'Serwer nie potwierdził formatu MP4.',
    assign: 'Film przesłano, ale nie udało się przypisać go do pina.',
    error: 'Eksport się nie udał. Spróbuj ponownie.',
    styles: { zoom: 'Łagodne zbliżenie', type: 'Wiersz po wierszu', steps: 'Lista kontrolna', split: 'Obraz i tekst', focus: 'Okrąg', curtain: 'Kurtyna' },
  },
};
const access = async (signal: AbortSignal): Promise<Style[]> => {
  const res = await authenticatedFetch('/api/content-engine/pin-motion', { signal });
  if (!res.ok) throw new Error('denied');
  const { templates } = await res.json();
  if (!Array.isArray(templates) || !templates.includes('zoom')) throw new Error('denied');
  return templates.filter(key => Object.hasOwn(copy.de.styles, key));
};

export default function PinMotionStudio({ pin, settings, onSave, onClose }: {
  onSave?: (video: NonNullable<PinterestPin["video"]>) => unknown; pin: PinterestPin; settings: ProjectSettings; onClose: () => void;
}) {
  const { language } = useContentHubCopy();
  const t = copy[language] || copy.de;
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<AbortController | null>(null);
  const [studio, setStudio] = useState<{ scene: Scene; styles: Style[] }>();
  const [style, setStyle] = useState<Style>(pin.video?.style || 'zoom');
  const [seconds, setSeconds] = useState<Duration>(pin.video?.seconds || 10);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<'failed' | 'unsupported' | 'error' | 'format' | 'size' | 'storage' | 'assign'>();
  const busy = progress !== null;
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => { modal.close(); task.current?.abort(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setStudio(undefined); setError(undefined); setPlaying(false); setPosition(0); setProgress(null);
    access(controller.signal).then(async styles => {
      const scene = await preparePin(pin, settings);
      if (controller.signal.aborted) return;
      setStudio({ scene, styles });
      setStyle('zoom');
      setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }).catch(() => { if (!controller.signal.aborted) setError('failed'); });
    return () => { controller.abort(); task.current?.abort(); };
  }, [pin, settings]);

  const cursor = useRef(0);
  useEffect(() => {
    cursor.current = position;
    if (studio && canvas.current) drawFrame(canvas.current, studio.scene, style, position);
  }, [studio, style, position]);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - cursor.current * seconds * 1000;
    let id: number;
    const tick = (now: number) => {
      setPosition(Math.max(0, (now - start) / (seconds * 1000)) % 1);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, seconds, style]);

  async function download(save = false) {
    if (!studio || task.current) return;
    const controller = new AbortController();
    let stage: 'error' | 'storage' | 'assign' = 'error';
    task.current = controller;
    setPlaying(false); setError(undefined); setProgress(0);
    try {
      const styles = await access(controller.signal);
      if (!styles.includes(style)) throw new Error('denied');
      const blob = await exportPin(studio.scene, style, seconds, controller.signal, setProgress);
      controller.signal.throwIfAborted();
      if (save && onSave) {
        stage = 'storage';
        const id = await uploadPin(blob,controller.signal);
        controller.signal.throwIfAborted();
        stage = 'assign';
        if (await onSave({id,style,seconds}) === false) throw new Error();
        onClose();
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = (pin.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60) || 'pin') + '-' + style + '-' + seconds + 's.mp4';
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error && e.message === 'unsupported' ? 'unsupported'
        : e instanceof Error && e.message === 'denied' ? 'failed'
        : e instanceof Error && (e.message === 'format' || e.message === 'size') ? e.message : stage);
    } finally {
      if (task.current === controller) { task.current = null; setProgress(null); }
    }
  }
  const choice = (active: boolean) => 'rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-40 ' +
    (active ? 'bg-teal-800 text-white border-teal-800' : 'bg-white text-slate-800 border-slate-300 hover:border-teal-600');
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="motion-title"
    className="m-auto w-[94vw] max-w-3xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/70">
    <header className="mb-4 flex items-center justify-between gap-3">
      <h2 id="motion-title" className="text-xl font-bold">{t.title}</h2>
      <button type="button" className={choice(false)} onClick={onClose}>{t.close}</button>
    </header>
    {!studio && !error && <p role="status">{t.loading}</p>}
    {studio && <div className="grid items-start gap-5 sm:grid-cols-2">
      <div>
        <canvas width={540} height={810} ref={canvas} aria-label={pin.title}
          className="mx-auto block aspect-[2/3] max-h-[52dvh] w-auto max-w-full rounded-xl bg-slate-900" />
        <div className="mt-3 flex items-center gap-3">
          <button type="button" className={choice(false)} disabled={busy}
            onClick={() => setPlaying(!playing)}>{playing ? t.pause : t.play}</button>
          <input type="range" min={0} max={1} step={.001} value={position} aria-label={t.position}
            className="min-w-0 flex-1 accent-teal-700" disabled={busy}
            onChange={e => { setPlaying(false); setPosition(Number(e.target.value)); }} />
          <span className="text-xs tabular-nums">{(seconds * position).toFixed(1)} s</span>
        </div>
      </div>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <p className="break-words font-bold">{pin.title}</p>
        <div className="grid grid-cols-2 gap-2">{studio.styles.map(key =>
          <button type="button" key={key} className={choice(style === key)} aria-pressed={style === key}
            disabled={key === 'steps' && !studio.scene.points.length}
            onClick={() => { setStyle(key); setPosition(0); setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches); }}>
            {t.styles[key]}
          </button>)}</div>
        {!studio.scene.points.length && <p className="text-xs text-slate-600">{t.noSteps}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm">{t.duration}
          {([6, 10, 15] as const).map(n => <button key={n} type="button" aria-pressed={seconds === n}
            className={choice(seconds === n)} onClick={() => setSeconds(n)}>{n} s</button>)}
        </div>
        <p className="text-xs text-slate-600">1080 × 1620 · H.264 · 24 fps</p>
        <p className="text-sm text-slate-600">{t.info}</p>
        <button type="button" onClick={() => download()} className="w-full rounded-xl bg-teal-800 p-3 font-bold text-white disabled:opacity-60">
          {busy ? progress + ' %' : t.download}
        </button>
        {onSave && <button type="button" className="w-full rounded-xl border p-3 font-bold" onClick={() => download(true)}>
          {{de:'Video für Pin speichern',en:'Save video for Pin',pl:'Zapisz film dla pina'}[language]}
        </button>}
      </fieldset>
    </div>}
    {busy && <div className="mt-4 flex items-center gap-3">
      <progress className="flex-1" value={progress} max={100} aria-label={t.download}/>
      <button type="button" className={choice(false)} onClick={() => task.current?.abort()}>{t.cancel}</button>
    </div>}
    {error && <p role="alert" className="mt-3 text-red-700">{t[error]}</p>}
  </dialog>;
}
