import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GoogleAuth } from 'google-auth-library';
import { readVideo, videoBuckets, objectName, publishVideo, uploadMedia, validateVideo } from '../server/pinVideo';
import { requirePublishingMember } from '../server/publishingMemberAccess';
import { preparePinterestQueuePayload } from '../src/utils/pinterestQueuePayload';
import { buildPublicationEntries } from '../src/utils/publicationCalendar';
import { videoPositions } from '../src/utils/pinMix';

assert.deepEqual(videoBuckets('app',{}), ['app.firebasestorage.app']);
assert.deepEqual(videoBuckets('app',{ LESSON_AUDIO_BUCKET:'media' }), ['media','app.firebasestorage.app']);
assert.deepEqual(videoBuckets('app',{ PIN_VIDEO_BUCKET:'private', LESSON_AUDIO_BUCKET:'media' }), ['private']);
const bytes = Buffer.from('Testdaten');
const id = createHash('sha256').update(bytes).digest('hex');
const video = { id, style: 'zoom', seconds: 6 } as const;
assert.notEqual(objectName('a',id),objectName('b',id));
assert.throws(() => objectName('a','../b'));
await assert.rejects(validateVideo(bytes));
await assert.rejects(requirePublishingMember('test','a', async () => ({
  uid:'a', email:'member@example.org', emailVerified:true, tier:'PRO', role:'member',
} as any), {}, true));
for (let total=1; total<=40; total++) for (let count=0; count<=total; count++) {
  const positions = videoPositions(total,count);
  assert.equal(positions.size,count);
  assert.ok([...positions].every(i => i>=0 && i<total));
}
const payload = await preparePinterestQueuePayload({ title:'Test', boardId:'123', video, imageUrl:'https://example.org/', imageBase64:'bad' });
assert.equal(payload.imageUrl,undefined);
assert.equal(payload.imageBase64,undefined);
const [entry] = buildPublicationEntries([],[],[{id:'test',platform:'PINTEREST',status:'SCHEDULED',payload} as any],[]);
assert.equal(entry.videoId,id);
assert.equal(entry.imageJobId,undefined);

const originalFetch = globalThis.fetch;
const originalToken = GoogleAuth.prototype.getAccessToken;
const documents = new Map<string,string>();
const media = { media_id:'456', upload_url:'https://pinterest-media-upload.s3-accelerate.amazonaws.com/', upload_parameters:{key:'test'} };
let pins = 0, uploads = 0, uncertain = false;
try {
  GoogleAuth.prototype.getAccessToken = async () => 'mock';
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'firestore.googleapis.com') {
      if (init?.method === 'PATCH') documents.set(url.pathname,String(init.body));
      return new Response(documents.get(url.pathname),{status: documents.has(url.pathname) ? 200 : 404});
    }
    if (url.hostname === 'storage.googleapis.com') {
      assert.ok(url.pathname.endsWith(objectName('a',id)));
      return new Response(bytes);
    }
    if (url.href === media.upload_url) {
      assert.equal(init?.headers,undefined);
      assert.equal(init?.redirect,'error');
      assert.ok(init?.body instanceof FormData && init.body.get('file') instanceof Blob);
      uploads++;
      return new Response();
    }
    assert.equal(url.hostname,'api.pinterest.com');
    if (url.pathname === '/v5/media') return Response.json(media);
    if (url.pathname === '/v5/media/456') return Response.json({status:'succeeded'});
    assert.equal(url.pathname,'/v5/pins');
    assert.deepEqual(JSON.parse(String(init?.body)).media_source,{ source_type:'video_id', media_id:'456', cover_image_key_frame_time:0 });
    pins++;
    if (uncertain) throw new Error();
    return Response.json({id:'789'});
  };
  await assert.rejects(uploadMedia(async () => ({...media, upload_url:'https://localhost/'}),bytes));
  assert.equal(uploads,0);
  await assert.rejects(uploadMedia(async path => path==='/media' ? media : {status:'failed'},bytes,async()=>{}), /fehlgeschlagen gemeldet/);
  let polls = 0;
  await assert.rejects(uploadMedia(async path => path==='/media' ? media : {status:'processing'},bytes,async()=>{polls++;}), /noch nicht bestätigt/);
  assert.equal(polls,27);
  const delays: number[] = [];
  const delayed = await uploadMedia(async path => path === '/media' ? media :
    { status: delays.length === 16 ? 'succeeded' : 'processing' },bytes, async ms => { delays.push(ms); });
  assert.equal(delayed,'456');
  assert.equal(delays.reduce((sum,n) => sum+n,0),65000);
  await assert.rejects(uploadMedia(async () => { throw new Error('private'); },bytes,async()=>{}), /registrieren/);
  await assert.rejects(uploadMedia(async path => path === '/media' ? media : {},bytes,async()=>{}), /Verarbeitungsstatus/);
  let savedId: string | undefined;
  const checkpoint = {
    load: async () => savedId,
    save: async (id:string) => { savedId = id; },
    clear: async () => { savedId = undefined; },
  };
  const initialUploads = uploads;
  const processing = async (path:string) => path === '/media' ? media : {status:'processing'};
  await assert.rejects(uploadMedia(processing,bytes,async()=>{},checkpoint), /noch nicht bestätigt/);
  assert.equal(savedId,'456');
  const noRead = async ():Promise<Buffer> => { throw new Error('Doppelter Abruf'); };
  await assert.rejects(uploadMedia(processing,noRead,async()=>{},checkpoint), /noch nicht bestätigt/);
  assert.equal(await uploadMedia(async path => {
    assert.equal(path,'/media/456');
    return {status:'succeeded'};
  },noRead,async()=>{},checkpoint),'456');
  assert.equal(uploads,initialUploads+1);
  await assert.rejects(uploadMedia(async()=>({status:'failed'}),noRead,async()=>{},checkpoint), /fehlgeschlagen gemeldet/);
  assert.equal(savedId,undefined);
  const before = uploads;
  const blocked = await publishVideo('test','a','mock','sandbox','pin',payload);
  assert.equal(blocked.phase,'sandboxVideo');
  assert.equal(uploads,before);
  assert.equal(documents.size,0);
  assert.equal(pins,0);
  // Only the mocked transport is used for production routing.
  const post = (key:string) => publishVideo('test','a','mock','production',key,payload);
  assert.equal((await post('pin')).externalId,'789');
  assert.equal((await post('pin')).externalId,'789');
  assert.equal(pins,1);
  uncertain = true;
  assert.equal((await post('other')).publicationUncertain,true);
  assert.equal((await post('other')).publicationUncertain,true);
  assert.equal(pins,2);
  const previous = process.env;
  try {
    process.env = { ...previous, LESSON_AUDIO_BUCKET: 'media', FIREBASE_STORAGE_BUCKET: 'previous', PIN_VIDEO_BUCKET: '' };
    const seen: string[] = [];
    globalThis.fetch = async input => {
      const url = new URL(String(input));
      seen.push(url.pathname.split('/')[4]);
      assert.ok(url.pathname.endsWith(objectName('a',id)));
      return seen.length === 1 ? new Response(null,{status:404}) : new Response(bytes);
    };
    assert.deepEqual(await readVideo('test','a',id), bytes);
    assert.deepEqual(seen,['media','previous']);
    let calls = 0;
    globalThis.fetch = async () => { calls++; return new Response(null,{status:403}); };
    await assert.rejects(readVideo('test','a',id));
    assert.equal(calls,1);
  } finally { process.env = previous; }
} finally {
  globalThis.fetch = originalFetch;
  GoogleAuth.prototype.getAccessToken = originalToken;
}
console.log('Video-Mix, Rechte, Kalender, Upload, Zeitlimit und Doppelpostschutz geprüft.');
