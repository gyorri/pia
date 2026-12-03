export const kstDay=(now=Date.now())=>new Date(now+9*3600000).toISOString().slice(0,10);
export function validDay(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s}
export const priorDay=s=>new Date(Date.parse(s)-86400000).toISOString().slice(0,10);
export function normalizeRows(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>2000)throw Error('게시물은 1~2,000개를 등록하세요.');
 const ids=new Set();return rows.map((r,i)=>{
  const err=()=>Error(`${i+1}번째 행: 포스타입 게시물 URL, 제목, 조회수를 확인하세요.`);
  if(!r||typeof r.title!=='string'||!r.title.trim()||r.title.length>500||typeof r.url!=='string'||r.url.length>1000||!Number.isSafeInteger(r.views)||r.views<0||r.views>1000000000||typeof r.approximate!=='boolean'||(r.series!=null&&(typeof r.series!=='string'||r.series.length>300)))throw err();
  let u;try{u=new URL(r.url)}catch{throw err()}
  const m=u.pathname.match(/(?:^|\/)post\/(\d+)\/?$/);
  if(u.protocol!=='https:'||!(u.hostname==='postype.com'||u.hostname.endsWith('.postype.com'))||u.username||u.password||u.port||!m)throw err();
  if(u.hostname!=='www.postype.com'&&u.hostname!=='postype.com'||!/^\/@junjinfan\/post\/\d+\/?$/.test(u.pathname))throw Error(`${i+1}번째 행: @junjinfan 채널의 게시물 주소만 등록할 수 있습니다.`);
  const id=m[1];if(ids.has(id))throw Error(`${i+1}번째 행: 중복 게시물 ID ${id}`);ids.add(id);
  return {id,title:r.title.trim(),url:u.origin+u.pathname,series:(r.series||'').trim(),views:r.views,approximate:r.approximate?1:0};
 });
}
export async function saveSnapshot(db,{day,rows,complete,note='',replace=false},source,now=Date.now(),{replaceBefore}={}){
 if(!validDay(day)||day>kstDay(now)||typeof complete!=='boolean'||typeof note!=='string'||note.length>500)throw Error('날짜, 전체 목록 여부 또는 메모를 확인하세요.');
 const clean=normalizeRows(rows), captured=new Date(now).toISOString();
 // D1 batch is transactional. A duplicate day without explicit replace fails before any observations change.
 const first=replace?`INSERT INTO postype_test_days VALUES(?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET captured_at=excluded.captured_at,source=excluded.source,complete=excluded.complete,note=excluded.note`:`INSERT INTO postype_test_days VALUES(?,?,?,?,?)`;
 // A scheduled refresh may replace only a snapshot saved before its scheduled time.
 // A concurrent later write causes a NOT NULL violation and rolls the entire batch back.
 const guarded=replace&&typeof replaceBefore==='string';
 const sql=guarded?first.replace('captured_at=excluded.captured_at', 'captured_at=CASE WHEN postype_test_days.captured_at<? THEN excluded.captured_at ELSE NULL END'):first;
 const args=[day,captured,source,complete?1:0,note];if(guarded)args.push(replaceBefore);
 // Preserve a pre-deployment daily snapshot if an old writer saved it after migration.
 const statements=[];
 if(replace)statements.push(db.prepare(`INSERT OR IGNORE INTO postype_snapshot_archive(channel,snapshot_id,day,captured_at,source,complete,note,post_id,title,url,series,views,approximate)
SELECT 'junjinfan','legacy:'||d.day||':'||d.captured_at,d.day,d.captured_at,d.source,d.complete,d.note,o.post_id,o.title,o.url,o.series,o.views,o.approximate
FROM postype_test_days d JOIN postype_test_observations o ON o.day=d.day
WHERE d.day=? AND NOT EXISTS (SELECT 1 FROM postype_snapshot_archive a WHERE a.channel='junjinfan' AND a.day=d.day AND a.captured_at=d.captured_at)`).bind(day));
 statements.push(db.prepare(sql).bind(...args));
 if(replace)statements.push(db.prepare('DELETE FROM postype_test_observations WHERE day=?').bind(day));
 // Chunk to stay under D1's SQL value limit even with long titles.
 for(let i=0;i<clean.length;i+=200)statements.push(db.prepare(`INSERT INTO postype_test_observations(day,post_id,title,url,series,views,approximate) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.title'),json_extract(value,'$.url'),json_extract(value,'$.series'),json_extract(value,'$.views'),json_extract(value,'$.approximate') FROM json_each(?)`).bind(day,JSON.stringify(clean.slice(i,i+200))));
 // Append a new immutable snapshot; keep the existing daily tables as the latest display projection.
 const snapshotId=crypto.randomUUID();
 statements.push(db.prepare(`INSERT INTO postype_snapshot_archive(channel,snapshot_id,day,captured_at,source,complete,note,post_id,title,url,series,views,approximate) SELECT ?,?,d.day,d.captured_at,d.source,d.complete,d.note,o.post_id,o.title,o.url,o.series,o.views,o.approximate FROM postype_test_days d JOIN postype_test_observations o ON o.day=d.day WHERE d.day=?`).bind('junjinfan',snapshotId,day));
 statements.push(db.prepare('INSERT INTO postype_test_runs(at,status,message) VALUES(?,?,?)').bind(captured,'success',`${source}: ${day} / ${clean.length}개${complete?' (전체 표시)':' (부분)'}`));
 await db.batch(statements);return {day,count:clean.length,captured_at:captured};
}
export async function readSnapshot(db,day){
 const previous=priorDay(day);
 const results=await db.batch([
 db.prepare('SELECT * FROM postype_test_days WHERE day IN (?,?) ORDER BY day DESC').bind(day,previous),
 db.prepare('SELECT * FROM postype_test_observations WHERE day IN (?,?) ORDER BY day DESC,post_id').bind(day,previous),
 db.prepare('SELECT d.*,COUNT(o.post_id) AS count,COALESCE(SUM(o.views),0) AS total,COALESCE(SUM(o.approximate),0) AS approx_count FROM postype_test_days d LEFT JOIN postype_test_observations o ON d.day=o.day WHERE d.day>=? AND d.day<=? GROUP BY d.day ORDER BY d.day').bind(new Date(Date.parse(day)-89*86400000).toISOString().slice(0,10),day),
 db.prepare('SELECT * FROM postype_test_runs ORDER BY id DESC LIMIT 15'),
 db.prepare('SELECT day FROM postype_test_days ORDER BY day DESC LIMIT 366')]);
 return {day,previous,days:results[0].results,rows:results[1].results,history:results[2].results,runs:results[3].results,available:results[4].results.map(r=>r.day)};
}
