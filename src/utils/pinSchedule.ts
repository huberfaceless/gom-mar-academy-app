import type { CentralContentProject, PublishingJob } from '../types/contentEngine';
import { isEditablePinterestTarget } from './pinterestTargetUrl';

export type PinWindow = { days: number[]; from: string; to: string; hours: number };
export const defaultWindow: PinWindow = { days: [1,2,3,4,5,6,0], from: '09:00', to: '19:00', hours: 24 };
export type PinSlot = { index: number; id: string; time: string };
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
export function validWindow(w: PinWindow) {
  return !!w && Array.isArray(w.days) && w.days.length > 0 &&
    w.days.every(d => Number.isInteger(d) && d>=0 && d<=6) &&
    clock.test(w.from) && clock.test(w.to) && w.from <= w.to &&
    Number.isInteger(w.hours) && w.hours >= 1 && w.hours <= 168;
}
const pad = (n:number) => String(n).padStart(2,'0');
export function dayKey(date:Date) {
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-');
}
function minutes(time:string) {
  return Number(time.slice(0,2))*60 + Number(time.slice(3));
}

export function planPins(project:CentralContentProject, campaigns:CentralContentProject[], jobs:PublishingJob[],
  uid:string, window:PinWindow, start:string, replace=false, now=Date.now()):PinSlot[] {
  const day = new Date(start+'T12:00');
  if (!validWindow(window) || !/^\d{4}-\d{2}-\d{2}$/.test(start) || dayKey(day)!==start ||
      start<dayKey(new Date(now)) || !uid || (project.userId && project.userId!==uid)) throw new Error('invalid');
  const occupied:number[] = [];
  function reserve(time?:string) {
    if (time && Number.isFinite(Date.parse(time))) occupied.push(Date.parse(time));
  }
  const locked = new Set<string>();
  for (const job of jobs) {
    if (job.userId!==uid || job.platform!=='PINTEREST') continue;
    if (job.contentProjectId===project.id) locked.add(job.contentId);
    if ((job.projectId===project.projectSettings.id || job.contentProjectId===project.id) && job.status!=='CANCELLED') {
      reserve(job.scheduledAt); reserve(job.nextAttemptAt); reserve(job.publishedAt);
    }
  }
  const queue: Omit<PinSlot,'time'>[] = [];
  for (const campaign of [project,...campaigns.filter(c=>c.id!==project.id)]) {
    if (campaign.deletedAt || campaign.projectSettings.id!==project.projectSettings.id ||
        (campaign.userId && campaign.userId!==uid)) continue;
    const ids = new Set<string>();
    for (const [index,pin] of (campaign.pinterestPins || []).entries()) {
      const id = pin.id || 'pin_'+index;
      if (ids.has(id)) throw new Error('duplicate');
      ids.add(id);
      const entry = campaign.calendarItems?.find(c=>c.channel==='pinterest' && c.id===id);
      const fixed = campaign.id!==project.id || locked.has(id) || pin.publishedAt || pin.publishedUrl ||
        !isEditablePinterestTarget(pin.status) || entry?.publishingJobId ||
        (entry && !isEditablePinterestTarget(entry.status)) || (!replace && (pin.scheduledDate || entry?.scheduledDate));
      if (fixed) {
        reserve(pin.publishedAt); reserve(pin.scheduledDate); reserve(entry?.scheduledDate);
      } else queue.push({index,id});
    }
  }

  const gap = window.hours * 3600000;
  const slots:PinSlot[] = [];
  let earliest = now + 5*60000;
  // Advance by calendar days, never by fixed 24-hour increments across DST.
  for (let d=0; d<366 && slots.length<queue.length; d++,day.setDate(day.getDate()+1)) {
    if (!window.days.includes(day.getDay())) continue;
    for (let m=minutes(window.from); m<=minutes(window.to) && slots.length<queue.length; m+=15) {
      const time = dayKey(day)+'T'+pad(Math.floor(m/60))+':'+pad(m%60);
      const date = new Date(time);
      const at = date.getTime();
      if (date.getHours()*60+date.getMinutes()!==m || at<earliest ||
          occupied.some(other=>Math.abs(other-at)<gap)) continue;
      slots.push({...queue[slots.length],time});
      earliest = at+gap;
    }
  }
  if (slots.length!==queue.length) throw new Error('horizon');
  return slots;
}

export function applyPinPlan(project:CentralContentProject, slots:PinSlot[]):CentralContentProject {
  const dates = new Map(slots.map(s=>[s.id,s.time]));
  return {...project,
    pinterestPins:project.pinterestPins.map((pin,index)=>{
      const scheduledDate = dates.get(pin.id || 'pin_'+index);
      return scheduledDate ? {...pin,scheduledDate} : pin;
    }),
    calendarItems:project.calendarItems.map(item=>item.channel==='pinterest' && dates.has(item.id)
      ? {...item,scheduledDate:dates.get(item.id)!} : item),
  };
}
