import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { GoogleAuth } from 'google-auth-library';
import { assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { firestoreIndex } from '../server/marketingIndex';

export async function checkMarketingFirestore(env: RulesTestEnvironment) {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  assert.equal(host, '127.0.0.1:8088');
  const project = 'demo-gommar-rules';
  const key = Buffer.from('alice').toString('base64url') + '.gomo-marketing.at';
  const original = globalThis.fetch;
  const auth = mock.method(GoogleAuth.prototype, 'getAccessToken', async () => 'owner');
  const transport = mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://firestore.googleapis.com');
    assert.ok(url.pathname.startsWith('/v1/projects/demo-gommar-rules/databases/'));
    return original('http://' + host + url.pathname + url.search, { ...init, redirect: 'error' });
  });
  try {
    const store = firestoreIndex(project);
    const initial = { syncedAt: '2026-01-01T00:00:00Z', articles: [] };
    const updated = { ...initial, syncedAt: '2026-02-01T00:00:00Z' };
    const [a, b] = await Promise.all([store(key), store(key)]);
    await a.save(initial);
    await assert.rejects(b.save(updated));
    const [c, d] = await Promise.all([store(key), store(key)]);
    assert.deepEqual(c.snapshot, initial);
    await c.save(updated);
    await assert.rejects(d.save(initial));
    assert.deepEqual((await store(key)).snapshot, updated);
    assert.equal((await store('Ym9i.gomo-marketing.at')).snapshot.syncedAt, null);
  } finally {
    transport.mock.restore();
    auth.mock.restore();
  }
  for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext('bob', { email_verified: true }),
    env.authenticatedContext('alice', { email_verified: true, academyRole: 'admin' })]) {
    const ref = doc(ctx.firestore(), 'academyMarketingIndex', key);
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { indexJson: '{}' }));
    await assertFails(deleteDoc(ref));
  }
  console.log('Marketing-Index im Emulator geprüft: konkurrierende Erst- und Folgezugriffe, Kontotrennung und direkter Clientzugriff.');
}
