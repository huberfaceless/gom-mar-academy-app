import { pinterestApiBase, type PinterestEnvironment } from '../src/utils/pinterestEnvironment.js';

// Sandbox can filter every board from a page while still returning a bookmark.
export class BoardRequestError extends Error {
  constructor(readonly status: number) { super('Pinterest HTTP ' + status); }
}

export async function listPinterestBoards(accessToken: string, environment: PinterestEnvironment, refresh?: () => Promise<string>) {
  const boards: Array<{ id: string; name: string; privacy?: string }> = [];
  const seen = new Set<string>();
  let bookmark = '';
  for (let page = 0; page < 50; page++) {
    const query = new URLSearchParams({ page_size: environment === 'sandbox' ? '25' : '250', ...(bookmark ? { bookmark } : {}) });
    const response = await fetch(`${pinterestApiBase(environment)}/boards?${query}`, {
      headers: { Authorization: `Bearer ${accessToken.trim()}`, 'Content-Type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 401 && refresh) {
      return listPinterestBoards(await refresh(), environment);
    }
    if (!response.ok) throw new BoardRequestError(response.status);
    const data = await response.json();
    if (!Array.isArray(data?.items)) throw new BoardRequestError(502);
    boards.push(...data.items);
    if (!data.bookmark) return boards;
    if (typeof data.bookmark !== 'string' || seen.has(data.bookmark)) break;
    bookmark = data.bookmark;
    seen.add(bookmark);
  }
  throw new BoardPaginationError('Die Pinnwand-Liste konnte nicht vollständig geladen werden. Bitte erneut versuchen.');
}

export class BoardPaginationError extends Error {}
