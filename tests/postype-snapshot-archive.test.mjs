import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import * as original from '../functions/_utils/postype-store.mjs';
import * as comparison from '../functions/_utils/postype-test-store.mjs';
import {handlePostype} from '../functions/_utils/postype.js';
import {handlePostypeTest} from '../functions/_utils/postype-test.js';
import originalWorker from '../postype-worker/index.mjs';
import testWorker from '../postype-test-worker/index.mjs';
const sqlite=new DatabaseSync(':memory:');
const migration=name=>sqlite.exec(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'));
migration('migration-v0.3.47-postype.sql');migration('migration-v0.3.53-postype-test.sql');
const db={prepare(sql){const stmt=sqlite.prepare(sql);const make=(args=[])=>({bind(...a){return make(a)},async first(){return stmt.get(...args)},async run(){return stmt.run(...args)},exec(){return /^SELECT/i.test(sql)?{results:stmt.all(...args)}:stmt.run(...args)}});return make()},async batch(stmts){sqlite.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const config=[['sophia','postype',original,handlePostype,originalWorker,'POSTYPE'],['junjinfan','postype_test',comparison,handlePostypeTest,testWorker,'POSTYPE_TEST']];
const now=Date.now(),day=original.kstDay(now),old=original.priorDay(day),timestamp=new Date(now-86400000).toISOString();
const rows=(channel,v)=>[1,2].map(i=>({url:`https://www.postype.com/@${channel}/post/${i}`,title:`Synthetic ${i}`,series:'series',views:v+i,approximate:false}));
for(const [channel,prefix] of config){
 sqlite.prepare(`INSERT INTO ${prefix}_days VALUES(?,?,?,?,?)`).run(old,timestamp,'manual',1,'preexisting');
 for(const r of rows(channel,10))sqlite.prepare(`INSERT INTO ${prefix}_observations VALUES(?,?,?,?,?,?,?)`).run(old,r.url.split('/').at(-1),r.title,r.url,r.series,r.views,0);
}
migration('migration-postype-snapshot-archive.sql');migration('migration-postype-snapshot-archive.sql');
const archives=(channel,d)=>sqlite.prepare('SELECT snapshot_id,source,COUNT(*) AS count,SUM(views) AS total FROM postype_snapshot_archive WHERE channel=? AND day=? GROUP BY snapshot_id,source ORDER BY total').all(channel,d).map(r=>({...r}));
const realFetch=globalThis.fetch;
try{
 for(const [channel,prefix,store,handler,worker,envPrefix] of config){
  assert.equal(archives(channel,old).length,1);assert.equal(archives(channel,old)[0].count,2);assert.equal(archives(channel,old)[0].total,23);
  const env={DB:db,POSTYPE_TEST_CHANNEL_ID:'987654321',[`${envPrefix}_SOURCE_APPROVED`]:'yes',[`${envPrefix}_APPROVED_FEED_URL`]:'https://approved.example/feed'};
  const req=body=>new Request(`https://pia.example/api/${prefix}`,{method:'POST',headers:{origin:'https://pia.example','content-type':'application/json'},body:JSON.stringify(body)});
  const collect=async v=>handler(req({action:'collect-now',permissionConfirmed:true}),env,'owner',async()=>rows(channel,v));
  assert.equal((await collect(20)).status,200);assert.equal((await collect(30)).status,200);
  assert.deepEqual(archives(channel,day).map(r=>r.total),[43,63]);
  const duplicate=await handler(req({day,rows:rows(channel,99),complete:true}),env,'owner');assert.equal(duplicate.status,409);assert.equal(archives(channel,day).length,2);
  // A scheduled refresh uses a synthetic scheduled date with real current capture time.
  const scheduledTime=Date.parse(`${day}T14:59:00Z`);
  // Set a pre-cutoff capture without relying on actual clock or test execution time.
  await store.saveSnapshot(db,{day,rows:rows(channel,35),complete:true,replace:true},'manual',scheduledTime-3600000);
  globalThis.fetch=async()=>new Response('mock unavailable',{status:503});
  await assert.rejects(worker.scheduled({scheduledTime},env));assert.deepEqual(archives(channel,day).map(r=>r.total),[43,63,73]);
  assert.equal((await store.readSnapshot(db,day)).history.at(-1).total,73);
  globalThis.fetch=async()=>new Response(JSON.stringify({day,complete:true,rows:rows(channel,40)}));
  await worker.scheduled({scheduledTime},env);assert.deepEqual(archives(channel,day).map(r=>r.total),[43,63,73,83]);
  // Original daily statistics use the last capture, not the sum of intraday records.
  assert.equal((await store.readSnapshot(db,day)).history.at(-1).total,83);
  // Old writer after migration: preserve its current rows before replacement.
  const legacyTime=new Date(now-1000).toISOString();
  sqlite.prepare(`UPDATE ${prefix}_days SET captured_at=?,source='old-writer' WHERE day=?`).run(legacyTime,day);
  sqlite.prepare(`UPDATE ${prefix}_observations SET views=99 WHERE day=?`).run(day);
  assert.equal((await collect(50)).status,200);
  assert.deepEqual(archives(channel,day).map(r=>r.total),[43,63,73,83,103,198]);
  // Even equal timestamps use different snapshot IDs.
  await store.saveSnapshot(db,{day,rows:rows(channel,60),complete:true,replace:true},'manual',now);
  await store.saveSnapshot(db,{day,rows:rows(channel,61),complete:true,replace:true},'manual',now);
  assert.deepEqual(archives(channel,day).map(r=>r.total),[43,63,73,83,103,123,125,198]);
  // Force archive insertion failure: daily and archive changes must both roll back.
  sqlite.exec(`CREATE TRIGGER archive_test_fail BEFORE INSERT ON postype_snapshot_archive WHEN NEW.views=778 BEGIN SELECT RAISE(ABORT,'mock archive failure'); END;`);
  await assert.rejects(store.saveSnapshot(db,{day,rows:rows(channel,777),complete:true,replace:true},'manual',now));
  sqlite.exec('DROP TRIGGER archive_test_fail');
  assert.equal((await store.readSnapshot(db,day)).history.at(-1).total,125);assert.equal(archives(channel,day).length,8);
 }
 migration('migration-postype-snapshot-archive.sql');
 for(const [channel] of config){assert.equal(archives(channel,day).length,8);assert.equal(archives(channel,old).length,1);}
}finally{globalThis.fetch=realFetch;sqlite.close()}
console.log('PASS: both channel migration/backfill, repeated manual and scheduled captures, partial failure/rollback, equal timestamp isolation, legacy transition, latest daily projection, archive immutability.');
