import { GoogleAuth } from 'google-auth-library';
import type { RequestHandler } from 'express';
import { fetchFirestoreRead } from './firestoreReadRetry.js';
import { collect, sites, type Article } from './marketingWordPress.js';

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/datastore'] });
type Snapshot = { syncedAt: string | null; articles: Article[] };
type Store = (key: string) => Promise<{ snapshot: Snapshot; save: (snapshot: Snapshot) => Promise<void> }>;

export const firestoreIndex = (project: string): Store => async key => {
  const database = process.env.FIREBASE_DATABASE_ID || '(default)';
  const root = `projects/${encodeURIComponent(project)}/databases/${encodeURIComponent(database)}/documents`;
  const name = root + '/academyMarketingIndex/' + key;
  const api = 'https://firestore.googleapis.com/v1/';
  const url = api + name;
  const token = await auth.getAccessToken();
  if (!token) throw new Error('Firestore');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const response = await fetchFirestoreRead(url, { headers });
  if (!response.ok && response.status !== 404) throw new Error('Firestore');
  const doc = response.ok ? await response.json() : null;
  if (response.ok && !doc?.updateTime) throw new Error('Firestore');
  const snapshot = doc ? JSON.parse(doc.fields.indexJson.stringValue) : { syncedAt: null, articles: [] };
  return { snapshot, async save(next) {
    const stringValue = JSON.stringify(next);
    if (Buffer.byteLength(stringValue) > 900_000) throw new Error('Indexlimit');
    // One conditional write prevents a slower run from replacing a newer snapshot.
    const currentDocument = doc ? { updateTime: doc.updateTime } : { exists: false };
    const update = { name, fields: { indexJson: { stringValue } } };
    const result = await fetch(api + root + ':commit', {
      method: 'POST', headers, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ writes: [{ update, currentDocument }] }),
    });
    if (!result.ok) throw new Error('Firestore');
    await result.body?.cancel();
  } };
};

export function marketingHandler(member: (req: Parameters<RequestHandler>[0]) => string | undefined,
  store: Store, load = collect): RequestHandler {
  const cooldown = new Map<string, number>();
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const uid = member(req);
    const host = req.params.host;
    if (!uid || process.env.MARKETING_INTELLIGENCE_PILOT !== 'true' || !sites.includes(host)) {
      res.sendStatus(404);
      return;
    }
    const key = Buffer.from(uid).toString('base64url') + '.' + host;
    try {
      if (req.method === 'POST') {
        const now = Date.now();
        for (const [k, until] of cooldown) if (until <= now) cooldown.delete(k);
        if (cooldown.has(key)) { res.sendStatus(429); return; }
        cooldown.set(key, now + 60_000);
      }
      const { snapshot, save } = await store(key);
      if (req.method !== 'POST') { res.json(snapshot); return; }
      const articles = await load(host);
      const ids = new Set(articles.map(a => a.id));
      for (const previous of snapshot.articles) {
        if (!ids.has(previous.id)) articles.push({ ...previous, missing: true });
      }
      const next = { syncedAt: new Date().toISOString(), articles };
      await save(next);
      res.json(next);
    } catch { res.status(502).json({ error: 'INDEX_UNAVAILABLE' }); }
  };
}
