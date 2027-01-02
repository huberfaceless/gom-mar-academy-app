import { useState, useRef, useEffect } from 'react';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import type { CentralContentProject } from '../../types/contentEngine';
import { FirestoreContentService } from '../../services/firestoreContentService';
import { applyPinPlan, dayKey, defaultWindow, planPins, type PinSlot, type PinWindow } from '../../utils/pinSchedule';

import { plannerCopy as copy } from './PinWindowFields';
const field='block w-full rounded-lg border bg-white p-2';
const button='rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50';

type Props={
  project:CentralContentProject; campaigns:CentralContentProject[]; uid:string;
  window?:PinWindow; disabled:boolean;
  save:(value:CentralContentProject)=>void|boolean|Promise<void|boolean>;
};
export function PinPlanner({project,campaigns,uid,window=defaultWindow,disabled,save}:Props) {
  const {language}=useContentHubCopy();
  const t=copy[language];
  const modal=useRef<HTMLDialogElement>(null);
  const [start,setStart]=useState(()=>{const d=new Date();d.setDate(d.getDate()+1);return dayKey(d);});
  const [replace,setReplace]=useState(false);
  const [slots,setSlots]=useState<PinSlot[]>([]);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const current=useRef(project);
  current.current=project;
  const reset=()=>{setSlots([]);setNotice('');};
  useEffect(()=>{if(!busy) reset();},[project,window]);
  async function calculate(commit:boolean) {
    if (busy || disabled || !uid || (commit && !slots.length)) return;
    setBusy(true);
    setNotice('');
    let saving=false;
    try {
      const jobs=await FirestoreContentService.getPublishingJobs(uid);
      if (!modal.current?.open || current.current!==project) {
        setSlots([]);setNotice(t.changed);return;
      }
      const proposal=planPins(project,campaigns,jobs,uid,window,start,replace);
      if (!commit || JSON.stringify(proposal)!==JSON.stringify(slots)) {
        setSlots(proposal);
        setNotice(!proposal.length?t.none:commit?t.changed:'');
        return;
      }
      saving=true;
      const ok=await save(applyPinPlan(project,proposal));
      setSlots([]);
      setNotice(ok===false?t.failed:t.saved);
    } catch {setSlots([]);setNotice(saving?t.failed:t.error);}
    finally {setBusy(false);}
  }
  return <>
    <button type="button" className={button} disabled={disabled || !uid} onClick={()=>{
      reset();setReplace(false);modal.current?.showModal();
    }}>{t.title}</button>
    <dialog ref={modal} aria-label={t.title} className="m-auto w-[min(94vw,42rem)] rounded-2xl p-6 text-sm backdrop:bg-black/50"
      onCancel={e=>{if(busy)e.preventDefault();}}>
      <h2 className="text-lg font-bold">{t.title}</h2>
      <p className="my-3">{t.hint}</p>
      <p className="rounded-lg bg-teal-50 p-3 font-semibold text-teal-950">
        {window.days.map(d=>new Date(2024,0,7+d).toLocaleDateString(language,{weekday:'short'})).join(' · ')}
        {' · '}{window.from}–{window.to} · {window.hours} h · {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </p>
      <fieldset disabled={busy || disabled} className="my-4 space-y-3">
        <label className="block">{t.start}<input className={field} type="date" min={dayKey(new Date())}
          value={start} onChange={e=>{setStart(e.target.value);reset();}}/></label>
        <label className="flex gap-2"><input type="checkbox" checked={replace} onChange={e=>{setReplace(e.target.checked);reset();}}/>{t.replace}</label>
        <button type="button" className={button} onClick={()=>calculate(false)}>{t.preview}</button>
        {slots.map(slot=>{
          const pin=project.pinterestPins[slot.index];
          return pin && <div key={slot.id} className="grid gap-1 border-t pt-2 sm:grid-cols-[1fr_auto]">
            <span>#{slot.index+1} · {pin.video?'MP4':t.image} · {pin.title}</span>
            <time className="font-semibold" dateTime={slot.time}>{new Date(slot.time).toLocaleString(language,{dateStyle:'medium',timeStyle:'short'})}</time>
          </div>;
        })}
        {!!slots.length && <button type="button" className={button} onClick={()=>calculate(true)}>{t.save} ({slots.length})</button>}
      </fieldset>
      {busy && <progress/>}
      {notice && <p role="status" className="my-3 font-semibold">{notice}</p>}
      <button type="button" className="underline" disabled={busy} onClick={()=>modal.current?.close()}>{t.close}</button>
    </dialog>
  </>;
}
