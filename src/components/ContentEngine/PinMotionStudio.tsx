import { brandProfile, projectMotion } from '../../utils/pinBrandProfile';
import { campaignMix, canAnimate, hasSteps, renderBatch } from "../../utils/pinMix";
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
  const profile = brandProfile(settings);
  const { language } = useContentHubCopy();
  const t = copy[language] || copy.de;
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<AbortController | null>(null);
  const [studio, setStudio] = useState<{ scene: Scene; styles: Style[] }>();
  const [style, setStyle] = useState<Style>(pin.video?.style || 'zoom');
  const [seconds, setSeconds] = useState<Duration>(pin.video?.seconds || profile?.seconds || 10);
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
      const preferred = pin.video?.style || projectMotion(pin,profile);
      setStyle(styles.includes(preferred) && (preferred !== 'steps' || scene.points.length) ? preferred : 'zoom');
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

const batchText = {
  de: { title: 'Mehrere Pins animieren', note: 'Nur bearbeitbare Bilder. Bestehende Videos bleiben erhalten. Es wird nichts veröffentlicht.', save: 'Videos speichern', done: 'Videos gespeichert', fail: 'Auswahl nicht gespeichert. Prüfe die Bilder und versuche es erneut.', stop: 'Abbrechen' },
  en: { title: 'Animate multiple Pins', note: 'Editable images only. Existing videos are kept. Nothing will be published.', save: 'Save videos', done: 'Videos saved', fail: 'Selection not saved. Check the images and try again.', stop: 'Cancel' },
  pl: { title: 'Animuj kilka pinów', note: 'Tylko edytowalne obrazy. Istniejące filmy pozostaną bez zmian. Nic nie zostanie opublikowane.', save: 'Zapisz filmy', done: 'Zapisano filmy', fail: 'Nie zapisano wyboru. Sprawdź obrazy i spróbuj ponownie.', stop: 'Anuluj' },
};

export function PinBatch({ pins, settings, save, close }: {
  pins: PinterestPin[]; settings: ProjectSettings; save: (pins: PinterestPin[]) => unknown; close: () => void;
}) {
  const profile = brandProfile(settings);
  const { language } = useContentHubCopy();
  const t = batchText[language], common = copy[language];
  const modal = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  const existing = pins.filter(pin => pin.video).length;
  const available = pins.filter(canAnimate).length;
  const percent = profile?.videoPercent ?? 50;
  const preferredMix = campaignMix(pins, Math.round(pins.length * percent / 100));
  const balanced = existing + preferredMix.size;
  const mix = {
    de: ['Videos insgesamt', percent + '% vorschlagen', 'Bild', 'Vorhandene Videos zählen mit und bleiben erhalten.'],
    en: ['Total videos', 'Suggest ' + percent + '%', 'Image', 'Existing videos count towards the total and are kept.'],
    pl: ['Łącznie filmów', 'Zaproponuj ' + percent + '%', 'Obraz', 'Istniejące filmy są wliczone i pozostaną bez zmian.'],
  }[language];
  const [styles, setStyles] = useState<Style[]>([]);
  const [choices, setChoices] = useState(new Map<number, Style>());
  const [seconds, setSeconds] = useState<Duration>(profile?.seconds || 10);
  const [phase, setPhase] = useState<'loading'|'ready'|'running'|'saving'|'done'|'failed'>('loading');
  const [progress, setProgress] = useState('');
  const source = JSON.stringify([pins, settings]);
  const original = useRef(source);
  const changed = source !== original.current;
  useEffect(() => {
    if (changed && phase !== 'saving' && phase !== 'done') {
      controller.current?.abort();
      close();
    }
  }, [changed, phase]);
  const busy = phase === 'running' || phase === 'saving';
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    const check = new AbortController();
    access(check.signal).then(allowed => {
      if (check.signal.aborted) return;
      setStyles(allowed);
      setChoices(new Map(pins.flatMap((pin, i) => {
        const style = projectMotion(pin,profile);
        return canAnimate(pin) && (!profile || preferredMix.has(i)) ? [[i, allowed.includes(style) ? style : 'zoom'] as const] : [];
      })));
      setPhase('ready');
    }).catch(() => { if (!check.signal.aborted) setPhase('failed'); });
    return () => { check.abort(); controller.current?.abort(); dialog.close(); };
  }, []);

  function suggest(target: number) {
    const selection = campaignMix(pins, target);
    const next = new Map<number, Style>();
    pins.forEach((pin, i) => {
      if (!selection.has(i)) return;
      const style = choices.get(i) || projectMotion(pin,profile);
      next.set(i, styles.includes(style) ? style : 'zoom');
    });
    setChoices(next);
  }

  async function run() {
    if (changed || controller.current || !choices.size) return;
    const task = new AbortController();
    controller.current = task;
    const { signal } = task;
    setPhase('running');
    let position = 0;
    try {
      const next = await renderBatch(pins, choices, signal, async (pin, style, i) => {
        const label = (++position) + '/' + choices.size + ' · #' + (i + 1);
        setProgress(label);
        if (!(await access(signal)).includes(style)) throw new Error('denied');
        const scene = await preparePin(pin, settings);
        signal.throwIfAborted();
        const blob = await exportPin(scene, style, seconds, signal, p => setProgress(label + ' · ' + p + '%'));
        signal.throwIfAborted();
        return { id: await uploadPin(blob, signal), style, seconds };
      });
      signal.throwIfAborted();
      setPhase('saving');
      if (await save(next) === false) throw new Error('save');
      setPhase('done');
    } catch {
      setPhase(signal.aborted ? 'ready' : 'failed');
    } finally { controller.current = null; }
  }

  return <dialog ref={modal} className="m-auto w-[min(94vw,38rem)] rounded-2xl p-6 text-sm backdrop:bg-black/50"
    aria-label={t.title} onCancel={e => { e.preventDefault(); if (!busy) close(); else if (phase === 'running') controller.current?.abort(); }}>
    <h2 className="text-lg font-bold">{t.title}</h2>
    <p className="my-3 text-slate-600">{t.note}</p>
    {phase === 'loading' && <progress/>}
    {phase === 'done' ? <p role="status">{t.done} · {choices.size}</p> : !!styles.length &&
      <fieldset disabled={busy}>
        <div className="my-3 rounded-xl bg-teal-50 p-3 text-teal-950">
          <label>{mix[0]} <select className="rounded border p-2" value={existing + choices.size}
            onChange={e => suggest(Number(e.target.value))}>
            {Array.from({ length: available + 1 }, (_, i) =>
              <option key={i} value={existing + i}>{existing + i} / {pins.length}</option>)}
          </select></label>
          <button type="button" className="ml-2 font-semibold underline" onClick={() => suggest(balanced)}>{mix[1]} ({balanced}/{pins.length})</button>
          <p className="my-2 text-xs">{mix[3]}</p>
          <div className="flex flex-wrap gap-1" aria-live="polite">
            {pins.map((pin,i) => <span key={i} className="rounded bg-white px-2 py-1 text-xs">
              #{i+1} {pin.video || choices.has(i) ? 'MP4' : mix[2]}</span>)}
          </div>
        </div>
        {pins.map((pin, i) => {
          if (!canAnimate(pin)) return null;
          const style = choices.get(i);
          const change = (value?: Style) => {
            const next = new Map(choices);
            if (value) next.set(i, value); else next.delete(i);
            setChoices(next);
          };
          return <div key={pin.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3">
            <label className="flex flex-1 gap-2"><input type="checkbox" checked={!!style}
              onChange={e => change(e.target.checked ? (styles.includes(projectMotion(pin,profile)) ? projectMotion(pin,profile) : 'zoom') : undefined)}/>
              #{i + 1} {pin.title}</label>
            {style && <select className="rounded border p-2" aria-label={'#' + (i + 1) + ' · ' + pin.title}
              value={style} onChange={e => change(e.target.value as Style)}>
              {styles.filter(key => key !== 'steps' || hasSteps(pin)).map(key =>
                <option key={key} value={key}>{common.styles[key]}</option>)}
            </select>}
          </div>;
        })}
        <label>{common.duration} <select className="my-3 rounded border p-2" value={seconds}
          onChange={e => setSeconds(Number(e.target.value) as Duration)}>
          {[6,10,15].map(n => <option key={n} value={n}>{n} s</option>)}
        </select></label>
      </fieldset>}
    {phase === 'failed' && <p role="alert">{styles.length ? t.fail : common.failed}</p>}
    {busy && <p role="status">MP4 · {progress}</p>}
    <div className="mt-4 flex justify-between gap-3">
      <button type="button" disabled={phase === 'saving'} onClick={() => busy ? controller.current?.abort() : close()}>
        {busy ? t.stop : common.close}</button>
      {phase !== 'done' && !!styles.length && <button type="button" disabled={busy || !choices.size} onClick={run}
        className="rounded-xl bg-teal-800 px-4 py-2 text-white disabled:opacity-50">{t.save} ({choices.size})</button>}
    </div>
  </dialog>;
}
