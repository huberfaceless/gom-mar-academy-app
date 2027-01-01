import type { CentralContentProject, PublishingJob, ProjectSettings } from '../types/contentEngine';

export const CALENDAR_PLATFORMS = ['PINTEREST', 'INSTAGRAM', 'YOUTUBE', 'BLOG'] as const;
export type CalendarPlatform = typeof CALENDAR_PLATFORMS[number];
export type PublicationState = 'published' | 'planned' | 'publishing' | 'failed' | 'review' | 'cancelled';
export interface PublicationEntry {
  id: string; projectId: string; projectName: string; title: string; platform: CalendarPlatform;
  status: PublicationState; source: 'automation' | 'direct' | 'manual';
  at?: string; publishedUrl?: string; thumbnailUrl?: string; imageJobId?: string; videoId?: string;
}
export interface PublicationCalendarData { entries: PublicationEntry[]; projects: { id: string; name: string }[]; truncated: boolean }
export function safeCalendarUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined; } catch { return undefined; }
}
export function calendarDate(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined;
}
export function buildPublicationEntries(projects: ProjectSettings[], content: CentralContentProject[], jobs: PublishingJob[], manual: PublicationEntry[]): PublicationEntry[] {
  const names = new Map(projects.map(p => [p.id, p.name]));
  for (const c of content) if (c.projectSettings?.id) names.set(c.projectSettings.id, names.get(c.projectSettings.id) || c.projectSettings.name);
  const result: PublicationEntry[] = [];
  for (const job of jobs) {
    if (!CALENDAR_PLATFORMS.includes(job.platform as CalendarPlatform)) continue;
    const states: Record<string, PublicationState> = { PUBLISHED: 'published', SCHEDULED: 'planned', PUBLISHING: 'publishing', FAILED: 'failed', NEEDS_REVIEW: 'review', CANCELLED: 'cancelled' };
    const status = states[String(job.status).toUpperCase()];
    if (!status) continue;
    result.push({ id: `job:${job.id}`, projectId: job.projectId, projectName: names.get(job.projectId) || job.projectId,
      platform: job.platform as CalendarPlatform, title: job.payload?.title || job.contentId, status, source: 'automation',
      // Never substitute a schedule or updatedAt for a missing publication time.
      at: calendarDate(status === 'published' ? job.publishedAt : status === 'failed' ? job.executionLogs?.[0]?.completedAt || job.updatedAt : job.scheduledAt),
      publishedUrl: status === 'published' ? safeCalendarUrl(job.publishedUrl) : undefined,
      thumbnailUrl: safeCalendarUrl(job.payload?.imageUrl), videoId: job.payload?.video?.id, imageJobId: !job.payload?.video && ['PINTEREST', 'INSTAGRAM'].includes(job.platform) ? job.id : undefined });
  }
  const addDirect = (c: CentralContentProject, id: string, platform: CalendarPlatform, title: string, url: unknown, status: unknown, publishedAt?: unknown, thumbnail?: unknown, videoId?: string) => {
    const publishedUrl = safeCalendarUrl(url);
    if (String(status).toUpperCase() !== 'PUBLISHED' || !publishedUrl) return;
    if (jobs.some(j => j.contentProjectId === c.id && j.contentId === id && j.platform === platform && String(j.status).toUpperCase() === 'PUBLISHED')) return;
    result.push({ id: `direct:${c.id}:${platform}:${id}`, projectId: c.projectSettings.id, projectName: names.get(c.projectSettings.id) || c.projectSettings.name,
      title, platform, status: 'published', source: 'direct', at: calendarDate(publishedAt), publishedUrl, videoId, thumbnailUrl: safeCalendarUrl(thumbnail) });
  };
  for (const c of content.filter(c => !c.deletedAt && c.projectSettings?.id)) {
    if (c.blogArticle && !c.campaignSource) addDirect(c, 'blog_main', 'BLOG', c.blogArticle.title, c.blogArticle.publishedUrl, c.blogArticle.status, c.blogArticle.publishedAt, c.blogArticle.wordpressImage?.url);
    c.pinterestPins?.forEach((pin, i) => addDirect(c, pin.id || `pin_${i}`, 'PINTEREST', pin.title, pin.publishedUrl, pin.status, pin.publishedAt, pin.imageUrl, pin.video?.id));
    c.instagramPosts?.forEach((pin, i) => addDirect(c, pin.id || `pin_${i}`, 'INSTAGRAM', pin.title, pin.publishedUrl, pin.status, pin.publishedAt, pin.imageUrl));
  }
  result.push(...manual.map(entry => ({ id: entry.id, projectId: entry.projectId, projectName: entry.projectName, title: entry.title, platform: entry.platform, at: calendarDate(entry.at), source: 'manual' as const, status: 'published' as const, publishedUrl: safeCalendarUrl(entry.publishedUrl), thumbnailUrl: safeCalendarUrl(entry.thumbnailUrl) })));
  // One confirmed public link, one entry. Prefer a manual timestamp over an undated legacy record.
  const seen = new Map<string, PublicationEntry>();
  for (const entry of result) {
    const key = entry.status === 'published' && entry.publishedUrl ? `${entry.platform}:${entry.publishedUrl.replace(/\/$/, '')}` : entry.id;
    const previous = seen.get(key);
    if (!previous || (!previous.at && entry.at) || (previous.source !== 'automation' && entry.source === 'automation' && entry.at)) seen.set(key, entry);
  }
  return [...seen.values()].sort((a, b) => (b.at || '').localeCompare(a.at || '') || a.id.localeCompare(b.id));
}
export function localDayKey(date: Date): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
export function calendarMonthDays(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const start = 1 - (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), start + i, 12));
}
