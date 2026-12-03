import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import originalWorker from '../postype-worker/index.mjs';
import testWorker from '../postype-test-worker/index.mjs';
import * as originalStore from '../functions/_utils/postype-store.mjs';
import * as testStore from '../functions/_utils/postype-test-store.mjs';

const sqlite=new DatabaseSync(':memory:');
for(const file of ['migration-v0.3.47-postype.sql','migration-v0.3.53-postype-test.sql']) sqlite.exec(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'));
sqlite.exec(fs.readFileSync(new URL('../migration-postype-snapshot-archive.sql',import.meta.url),'utf8'));
const db={prepare(sql){const stmt=sqlite.prepare(sql);const make=(args=[])=>({bind(...a){return make(a)},async first(){return stmt.get(...args)},async run(){return stmt.run(...args)},exec(){return /^SELECT/i.test(sql)?{results:stmt.all(...args)}:stmt.run(...args)}});return make()},async batch(stmts){sqlite.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const day='2026-11-30', previous='2026-11-29', next='2026-12-01';
const scheduledTime=Date.parse(`${day}T14:59:00Z`), cutoff=new Date(scheduledTime).toISOString();
const early=scheduledTime-3600000, after=scheduledTime+60000;
const event={scheduledTime,cron:'59 14 * * *'};
assert.equal(originalStore.kstDay(scheduledTime),day);
assert.equal(testStore.kstDay(scheduledTime),day);
assert.equal(originalStore.kstDay(after),next);
const rows=(handle,views)=>[{url:`https://www.postype.com/@${handle}/post/123`,title:'Synthetic test',views,approximate:false}];
const config=[['postype-worker',originalWorker,originalStore,'sophia','POSTYPE',1293795],['postype-test-worker',testWorker,testStore,'junjinfan','POSTYPE_TEST',987654321]];
const realFetch=globalThis.fetch;
try{
 for(const [folder,worker,store,handle,prefix,id] of config){
  assert.match(fs.readFileSync(new URL(`../${folder}/wrangler.example.toml`,import.meta.url),'utf8'),/crons = \["59 14 \* \* \*"\]/);
  const write=(d,views,now)=>store.saveSnapshot(db,{day:d,rows:rows(handle,views),complete:true,replace:true},'manual',now);
  const value=async d=>(await store.readSnapshot(db,d)).rows.find(r=>r.day===d)?.views;
  await write(previous,20,early-86400000);await write(day,30,early);
  const env={DB:db,[`${prefix}_SOURCE_APPROVED`]:'yes',[`${prefix}_APPROVED_FEED_URL`]:'https://approved.example/feed',[`${prefix}_CHANNEL_ID`]:String(id)};
  // Failed collection must not erase an earlier observation.
  globalThis.fetch=async()=>new Response('unavailable',{status:503});
  await assert.rejects(worker.scheduled(event,env));assert.equal(await value(day),30);
  // A complete activity collection after midnight still belongs to the scheduled day.
  let fetches=0;
  globalThis.fetch=async url=>{fetches++;assert.equal(new URL(url).pathname,`/api/v2/channel/${id}/activity/all`);return {ok:true,json:async()=>({number:0,totalPages:1,totalElements:1,content:[{type:'POST',feedItem:{private:false,channel:{channelId:id},postId:123,title:'Synthetic test',viewCount:50}}]})}};
  await worker.scheduled(event,{...env,[`${prefix}_SOURCE_MODE`]:'activity'});
  assert.equal(await value(day),50);assert.equal(await value(previous),20);assert.equal(await value(next),undefined);
  const saved=(await store.readSnapshot(db,day)).days.find(d=>d.day===day);
  assert.ok(saved.captured_at>=cutoff);assert.equal(saved.source,'approved-activity');
  await worker.scheduled(event,env);assert.equal(fetches,1);assert.equal(await value(day),50);
  // A later manual save during the fetch cannot be overwritten by a stale scheduled refresh.
  await write(day,60,early);
  globalThis.fetch=async()=>{await write(day,80,after);return new Response(JSON.stringify({day,complete:true,rows:rows(handle,70)}))};
  await assert.rejects(worker.scheduled(event,env));assert.equal(await value(day),80);
  // Successful approved feed and repeat protection.
  await write(day,90,early);
  globalThis.fetch=async()=>new Response(JSON.stringify({day,complete:true,rows:rows(handle,100)}));
  await worker.scheduled(event,env);assert.equal(await value(day),100);
  assert.equal(await value(previous),20);
 }
 assert.equal((await originalStore.readSnapshot(db,day)).history.at(-1).total,100);
 assert.equal((await testStore.readSnapshot(db,day)).history.at(-1).total,100);
}finally{globalThis.fetch=realFetch;sqlite.close()}
console.log('PASS: 23:59 KST both crons, scheduled-day attribution, activity and feed refresh, failure rollback, concurrent write protection, duplicate prevention and channel isolation.');
