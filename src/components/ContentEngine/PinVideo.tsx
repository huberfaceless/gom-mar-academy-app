import { brandProfile, projectMotion } from '../../utils/pinBrandProfile';
import { useEffect, useRef, useState } from 'react';
import { authenticatedFetch } from '../../services/authenticatedFetch';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import type { PinterestPin, ProjectSettings } from '../../types/contentEngine';
import { isEditablePinterestTarget } from '../../utils/pinterestTargetUrl';
import { videoPositions } from '../../utils/pinMix';

const endpoint = '/api/content-engine/pin-videos';
export async function uploadPin(blob: Blob, signal: AbortSignal): Promise<string> {
  const res = await authenticatedFetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'video/mp4' }, body: blob, signal });
  if (!res.ok) throw new Error(res.status === 422 ? 'format' : res.status === 413 ? 'size' : 'storage');
  const { id } = await res.json();
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error();
  return id;
}
export async function loadPin(id: string) {
  const res = await authenticatedFetch(endpoint + '/' + encodeURIComponent(id));
  if (!res.ok || !res.headers.get('content-type')?.startsWith('video/mp4')) throw new Error();
  return res.blob();
}
export function PinVideoPreview({ id }: { id?: string }) {
  const { language } = useContentHubCopy();
  const [open,setOpen] = useState(false);
  const [src,setSrc] = useState('');
  useEffect(() => {
    if (!open || !id) return;
    let active = true, url = '';
    setSrc('');
    loadPin(id).then(blob => { if (active) setSrc(url = URL.createObjectURL(blob)); })
      .catch(() => { if (active) setSrc('error'); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  },[open,id]);
  if (!id) return null;
  return <div>
    <button type="button" className="rounded-lg bg-teal-50 p-2 text-xs font-bold text-teal-900" aria-expanded={open}
      onClick={() => setOpen(!open)}>{open ? '×' : '▶'} Video · MP4</button>
    {open && (src === 'error' ? <p role="alert">{{de:'Video nicht verfügbar',en:'Video unavailable',pl:'Film niedostępny'}[language]}</p>
      : src ? <video controls playsInline className="max-h-80 max-w-full rounded-xl" src={src}/> : <progress/>)}
  </div>;
}
const labels = {
  de: ['Videos unter den bearbeitbaren Pins','Mix ersetzen','Andere bearbeitbare Pins verlieren ihre Videozuordnung. Neue Videos dauern 10 Sekunden.','Abbrechen','Mix konnte nicht gespeichert werden.'],
  en: ['Videos among editable Pins','Replace mix','Other editable Pins lose their video assignments. New videos last 10 seconds.','Cancel','Could not save mix.'],
  pl: ['Filmy wśród edytowalnych pinów','Zastąp podział','Pozostałe edytowalne piny utracą przypisane filmy. Nowe filmy trwają 10 sekund.','Anuluj','Nie udało się zapisać podziału.'],
};
export function PinMix({ pins, settings, save }: {
  pins: PinterestPin[]; settings: ProjectSettings; save: (pins: PinterestPin[]) => unknown;
}) {
  const { language } = useContentHubCopy();
  const profile = brandProfile(settings);
  const seconds = profile?.seconds ?? 10;
  const t = labels[language];
  const editable = pins.filter(p => isEditablePinterestTarget(p.status));
  const [count,setCount] = useState(1);
  const [progress,setProgress] = useState('');
  const modal = useRef<HTMLDialogElement>(null);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(),[]);
  if (editable.length < 2) return null;
  const n = Math.min(count,editable.length);
  const selected = videoPositions(editable.length,n);
  async function apply() {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    modal.current?.showModal();
    setProgress('…');
    try {
      const { preparePin, exportPin } = await import('../../utils/pinMotion');
      const next = pins.slice();
      let index = 0;
      for (const [i,pin] of editable.entries()) {
        signal.throwIfAborted();
        const pos = pins.indexOf(pin);
        if (!selected.has(i)) { next[pos] = { ...pin, video: null }; continue; }
        const style = profile ? projectMotion(pin, profile) : (['zoom','type','split','focus','curtain'] as const)[index % 5];
        index++;
        if (pin.video) continue;
        const scene = await preparePin(pin,settings);
        const blob = await exportPin(scene,style,seconds,signal,p => setProgress(index + '/' + n + ' · ' + p + '%'));
        const id = await uploadPin(blob,signal);
        next[pos] = { ...pin, video: { id, style, seconds } };
      }
      signal.throwIfAborted();
      if (await save(next) === false) throw new Error();
      setProgress('');
    } catch { setProgress(signal.aborted ? '' : t[4]); }
    finally { task.current = null; modal.current?.close(); }
  }
  return <details className="rounded-xl border p-3 text-xs">
    <summary className="cursor-pointer font-bold">{t[0]} · {editable.filter(p => p.video).length}/{editable.length}</summary>
    <label>{t[0]} <select className="my-2 rounded border p-2" value={n} onChange={e => setCount(Number(e.target.value))}>
      {Array.from({ length: editable.length + 1 },(_,i) => <option key={i}>{i}</option>)}
    </select></label>
    <p>{t[2].replace('10', String(seconds))}</p><p>MP4 · {editable.map((p,i) => selected.has(i) ? '#' + (pins.indexOf(p)+1) : '').filter(Boolean).join(', ') || '—'}</p>
    <button type="button" className="mt-2 rounded bg-teal-800 p-2 text-white" onClick={apply}>{t[1]}</button>
    {progress === t[4] && <p role="alert">{progress}</p>}
    <dialog ref={modal} className="m-auto rounded-xl p-6 backdrop:bg-black/50" onCancel={() => task.current?.abort()}>
      <p>MP4 · {progress}</p><button type="button" className="mt-3 underline" onClick={() => task.current?.abort()}>{t[3]}</button>
    </dialog>
  </details>;
}
