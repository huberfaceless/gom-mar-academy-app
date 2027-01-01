import { PinVideoPreview } from './ContentEngine/PinVideo';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw, Plus, ExternalLink, Image as ImageIcon, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { publicationCalendarCopy, type CalendarCopy } from '../i18n/publicationCalendarCopy';
import { calendarRequest, loadPublicationCalendar } from '../services/publicationCalendarService';
import { CALENDAR_PLATFORMS, calendarMonthDays, localDayKey, type PublicationCalendarData, type PublicationEntry } from '../utils/publicationCalendar';

const statusColors: Record<PublicationEntry['status'], string> = {
  published: 'bg-emerald-50 text-emerald-800 border-emerald-200', planned: 'bg-indigo-50 text-indigo-800 border-indigo-200', publishing: 'bg-cyan-50 text-cyan-800 border-cyan-200', failed: 'bg-rose-50 text-rose-800 border-rose-200', review: 'bg-amber-50 text-amber-800 border-amber-200', cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};
const field = 'w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm text-slate-900';
const button = 'rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';

function CalendarThumbnail({ entry, label }: { entry: PublicationEntry; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState(entry.thumbnailUrl);
  useEffect(() => {
    if (entry.thumbnailUrl || !entry.imageJobId) return;
    let active = true;
    const controller = new AbortController();
    const load = () => { void calendarRequest<{ image: string | null }>(`/images/${encodeURIComponent(entry.imageJobId!)}`, { signal: controller.signal }).then(data => { if (active && data.image) setSrc(data.image); }).catch(() => {}); };
    const observer = new IntersectionObserver(items => { if (items.some(item => item.isIntersecting)) { observer.disconnect(); load(); } });
    if (host.current) observer.observe(host.current);
    return () => { active = false; controller.abort(); observer.disconnect(); };
  }, [entry.imageJobId, entry.thumbnailUrl]);
  return <div ref={host} className="flex h-20 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
    {src ? <img src={src} alt={entry.title} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setSrc(undefined)} /> : <ImageIcon aria-label={label} className="h-5 w-5" />}
  </div>;
}

function ManualEntryDialog({ projects, copy, onClose, onSaved }: { projects: PublicationCalendarData['projects']; copy: CalendarCopy; onClose: () => void; onSaved: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { dialog.current?.showModal(); return () => dialog.current?.close(); }, []);
  const now = new Date();
  const localNow = `${localDayKey(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return <dialog ref={dialog} onCancel={event => { if (saving) event.preventDefault(); else onClose(); }} aria-labelledby="manual-calendar-title" className="m-auto max-h-[90vh] w-[min(34rem,95vw)] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl backdrop:bg-slate-900/50">
    <h2 id="manual-calendar-title" className="mb-4 text-xl font-bold text-slate-900">{copy.formTitle}</h2>
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault(); if (saving) return;
      const data = new FormData(event.currentTarget);
      setSaving(true); setError('');
      try {
        await calendarRequest('/manual', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: data.get('project'), title: data.get('title'), platform: data.get('platform'), at: new Date(String(data.get('at'))).toISOString(), publishedUrl: data.get('url'), confirmed: data.get('confirmed') === 'on' }) });
        await onSaved(); onClose();
      } catch (error) { setError(error instanceof Error ? error.message : copy.error); }
      finally { setSaving(false); }
    }}>
      <label className="block text-sm font-semibold text-slate-800">{copy.project}<select name="project" className={field} required disabled={saving}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="block text-sm font-semibold text-slate-800">{copy.platform}<select name="platform" className={field} disabled={saving}>{CALENDAR_PLATFORMS.map(p => <option key={p}>{p}</option>)}</select></label>
      <label className="block text-sm font-semibold text-slate-800">{copy.name}<input name="title" maxLength={240} className={field} required disabled={saving} /></label>
      <label className="block text-sm font-semibold text-slate-800">{copy.time}<input name="at" type="datetime-local" defaultValue={localNow} max={localNow} className={field} required disabled={saving} /></label>
      <label className="block text-sm font-semibold text-slate-800">{copy.url}<input name="url" type="url" placeholder="https://…" className={field} required disabled={saving} /></label>
      <label className="flex items-start gap-2 text-sm text-slate-700"><input name="confirmed" type="checkbox" required disabled={saving} className="mt-1" />{copy.confirm}</label>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" className={button} onClick={onClose} disabled={saving}>{copy.cancel}</button><button type="submit" disabled={saving} className="rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">{saving ? copy.saving : copy.save}</button></div>
    </form>
  </dialog>;
}

export function PublicationCalendarView() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const copy = publicationCalendarCopy(language);
  const locale = language === 'en' ? 'en-GB' : language === 'pl' ? 'pl-PL' : 'de-AT';
  const [data, setData] = useState<PublicationCalendarData>({ entries: [], projects: [], truncated: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'month' | 'list'>('month');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12));
  const [day, setDay] = useState('');
  const [project, setProject] = useState('');
  const [platform, setPlatform] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [deleting, setDeleting] = useState('');
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const current = ++requestId.current;
    if (!user?.uid) { setData({ entries: [], projects: [], truncated: false }); setLoading(false); return; }
    setLoading(true); setError('');
    try { const result = await loadPublicationCalendar(); if (current === requestId.current) setData(result); }
    catch (error) { if (current === requestId.current) setError(error instanceof Error ? error.message : 'Kalender nicht verfügbar.'); }
    finally { if (current === requestId.current) setLoading(false); }
  }, [user?.uid]);
  useEffect(() => { setData({ entries: [], projects: [], truncated: false }); void load(); return () => { requestId.current++; }; }, [load]);
  const filters = data.entries.filter(e => (!project || e.projectId === project) && (!platform || e.platform === platform) && (!status || e.status === status) && e.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const projects = new Map(data.projects.map(p => [p.id, p.name]));
  data.entries.forEach(e => { if (!projects.has(e.projectId)) projects.set(e.projectId, e.projectName); });
  const days = calendarMonthDays(month);
  const monthPrefix = localDayKey(month).slice(0, 7);
  const dated = filters.filter(e => e.at && (mode === 'list' || localDayKey(new Date(e.at)).startsWith(monthPrefix)) && (!day || mode === 'list' || localDayKey(new Date(e.at!)) === day));
  const undated = filters.filter(e => !e.at);
  const moveMonth = (offset: number) => { setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1, 12)); setDay(''); };
  const renderEntry = (entry: PublicationEntry) => <article key={entry.id} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4">
    {entry.videoId ? <PinVideoPreview id={entry.videoId}/> : <CalendarThumbnail key={entry.id} entry={entry} label={copy.noImage} />}
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex flex-wrap gap-2 text-xs"><span className={`rounded-full border px-2 py-1 font-bold ${statusColors[entry.status]}`}>{copy[entry.status]}</span><span className="py-1 font-bold text-slate-600">{entry.platform}</span><span className="py-1 text-slate-500">{entry.projectName}</span></div>
      <h3 className="break-words font-bold text-slate-900">{entry.title}</h3>
      <p className="text-sm text-slate-600">{entry.at ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.at)) : copy.unknown} · {copy[entry.source]}</p>
      <div className="flex flex-wrap items-center gap-4">
        {entry.publishedUrl && <a href={entry.publishedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-800 underline">{copy.open}<ExternalLink className="h-3 w-3" /></a>}
        {entry.source === 'manual' && <button type="button" title={copy.remove} aria-label={`${copy.remove}: ${entry.title}`} disabled={deleting === entry.id} className="text-rose-700 disabled:opacity-50" onClick={async () => {
          if (!window.confirm(copy.removeConfirm)) return;
          setDeleting(entry.id); setError('');
          try { await calendarRequest(`/manual/${encodeURIComponent(entry.id)}`, { method: 'DELETE' }); await load(); }
          catch (error) { setError(error instanceof Error ? error.message : copy.error); }
          finally { setDeleting(''); }
        }}><Trash2 className="h-4 w-4" /></button>}
      </div>
    </div>
  </article>;
  return <section className="space-y-5 text-slate-900">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="flex items-center gap-2 text-2xl font-black"><CalendarDays className="h-7 w-7 text-emerald-700" />{copy.title}</h1><p className="mt-2 text-sm text-slate-600">{copy.intro}</p><p className="mt-1 text-xs text-slate-500">{copy.zone}: {Intl.DateTimeFormat().resolvedOptions().timeZone}</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void load()} disabled={loading} className={button}><RefreshCw className={`mr-1 inline h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{copy.refresh}</button><button type="button" disabled={!data.projects.length || loading} onClick={() => { setNotice(''); setManualOpen(true); }} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Plus className="mr-1 inline h-4 w-4" />{copy.add}</button></div>
    </header>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {data.truncated && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{copy.limited}</p>}
    <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs font-bold">{copy.project}<select className={field} value={project} onChange={e => setProject(e.target.value)}><option value="">{copy.all}</option>{[...projects].map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className="text-xs font-bold">{copy.platform}<select className={field} value={platform} onChange={e => setPlatform(e.target.value)}><option value="">{copy.all}</option>{CALENDAR_PLATFORMS.map(p => <option key={p}>{p}</option>)}</select></label>
      <label className="text-xs font-bold">{copy.status}<select className={field} value={status} onChange={e => setStatus(e.target.value)}><option value="">{copy.all}</option>{Object.keys(statusColors).map(s => <option key={s} value={s}>{copy[s as PublicationEntry['status']]}</option>)}</select></label>
      <label className="text-xs font-bold">{copy.search}<input className={field} type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex gap-1 rounded-xl bg-slate-200 p-1">{(['month','list'] as const).map(value => <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setMode(value); setDay(''); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${mode === value ? 'bg-white shadow-sm' : ''}`}>{copy[value]}</button>)}</div><span className="text-sm text-slate-600">{filters.length} {copy.total}</span>
    </div>
    {loading && <p role="status" className="text-sm text-slate-600">{copy.loading}</p>}
    {mode === 'month' && <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3"><h2 className="font-bold">{new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(month)}</h2><div className="flex gap-2"><button type="button" onClick={() => moveMonth(-1)} aria-label={copy.previous} className={button}><ChevronLeft className="h-4 w-4" /></button><button type="button" onClick={() => { setMonth(new Date(new Date().getFullYear(), new Date().getMonth(),1,12)); setDay(''); }} className={button}>{copy.today}</button><button type="button" onClick={() => moveMonth(1)} aria-label={copy.next} className={button}><ChevronRight className="h-4 w-4" /></button></div></div>
      <div className="grid grid-cols-7">{days.slice(0,7).map(d => <div key={localDayKey(d)} className="border-b bg-slate-50 py-2 text-center text-xs font-bold text-slate-500">{new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d)}</div>)}</div>
      <div className="grid grid-cols-7">{days.map(date => { const key = localDayKey(date); const entries = filters.filter(e => e.at && localDayKey(new Date(e.at)) === key); return <button type="button" key={key} aria-pressed={day === key} aria-label={`${new Intl.DateTimeFormat(locale, {dateStyle:'full'}).format(date)}: ${entries.length} ${copy.total}`} onClick={() => { if (date.getMonth() !== month.getMonth()) setMonth(new Date(date.getFullYear(),date.getMonth(),1,12)); setDay(key); }} className={`min-h-24 min-w-0 border-b border-r p-1 text-left align-top sm:min-h-32 sm:p-2 ${day === key ? 'bg-emerald-50 ring-2 ring-inset ring-emerald-600' : date.getMonth() !== month.getMonth() ? 'bg-slate-50 text-slate-400' : 'hover:bg-slate-50'}`}>
        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${key === localDayKey(new Date()) ? 'bg-emerald-700 text-white' : ''}`}>{date.getDate()}</span>
        {entries.slice(0,2).map(e => <span key={e.id} title={`${e.projectName}: ${e.title}`} className={`mt-1 block truncate rounded border px-1 py-0.5 text-[10px] ${statusColors[e.status]}`}>{new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(new Date(e.at!))} <span className="hidden sm:inline">{e.platform} · {e.title}</span></span>)}{entries.length > 2 && <span className="text-[10px]">+{entries.length - 2} {copy.more}</span>}
      </button>; })}</div>
    </div>}
    {day && mode === 'month' && <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{copy.selection}: {new Intl.DateTimeFormat(locale, {dateStyle:'medium'}).format(new Date(`${day}T12:00:00`))}</h2><button type="button" className={button} onClick={() => setDay('')}>{copy.clearDay}</button></div>}
    <div className="space-y-3">{dated.map(renderEntry)}{!dated.length && !loading && <p className="rounded-xl bg-white p-5 text-sm text-slate-600">{copy.empty}</p>}</div>
    {undated.length > 0 && <section className="space-y-3"><h2 className="font-bold">{copy.undated}</h2><p className="text-sm text-slate-600">{copy.unknownHint}</p>{undated.map(renderEntry)}</section>}
    {!loading && !data.projects.length && <p className="text-sm text-slate-600">{copy.noProjects}</p>}
    {manualOpen && <ManualEntryDialog projects={data.projects} copy={copy} onClose={() => setManualOpen(false)} onSaved={async () => { setNotice(copy.saved); await load(); }} />}
  </section>;
}
