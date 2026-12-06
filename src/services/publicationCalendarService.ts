import { authenticatedFetch } from './authenticatedFetch';
import type { PublicationCalendarData } from '../utils/publicationCalendar';
export async function calendarRequest<T>(path = '', init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(`/api/publication-calendar${path}`, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Der Veröffentlichungskalender konnte nicht geladen werden.');
  return data as T;
}
export const loadPublicationCalendar = (signal?: AbortSignal) => calendarRequest<PublicationCalendarData>('', { signal });
