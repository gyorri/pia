import {kstDay,validDay,saveSnapshot,readSnapshot} from './postype-store.mjs';
// R51: server-side collector is embedded to eliminate stale public-module dependency.
const BUILD='R51';
const CHANNEL=1293795;
function parseActivityPages(input){
 const pages=Array.isArray(input)?input:[input];
 if(!pages.length)throw Error('JSON 페이지가 없습니다.');
 const seen=new Map(),nums=new Set();let totalPages=null,totalElements=null,activityCount=0;
 for(const p of pages){
  if(!p||!Array.isArray(p.content)||!Number.isSafeInteger(p.number)||p.number<0||!Number.isSafeInteger(p.totalPages)||p.totalPages<1||p.number>=p.totalPages||!Number.isSafeInteger(p.totalElements)||p.totalElements<0)throw Error('활동 목록 JSON 형식을 확인하세요.');
  if(totalPages===null){totalPages=p.totalPages;totalElements=p.totalElements;}
  if(totalPages!==p.totalPages||totalElements!==p.totalElements||nums.has(p.number))throw Error('페이지 중복 또는 전체 목록 변경: 같은 시점의 목록을 다시 확인하세요.');
  nums.add(p.number);activityCount+=p.content.length;
  for(const item of p.content){
   const f=item.feedItem;if(item.type!=='POST'||!f||f.private!==false||Number(f.channel?.channelId??f.channel?.id)!==CHANNEL)continue;
   if(!Number.isSafeInteger(f.postId)||f.postId<=0||!Number.isSafeInteger(f.viewCount)||f.viewCount<0||typeof f.title!=='string'||!f.title.trim())throw Error('게시물 ID, 제목 또는 조회수 누락');
   if(seen.has(f.postId))throw Error('게시물 중복: 페이지 사이 목록이 변경되었을 수 있습니다.');
   seen.set(f.postId,{url:`https://www.postype.com/@sophia/post/${f.postId}`,title:f.title,views:f.viewCount,series:f.series?.title||'',approximate:false});
  }
 }
 return {rows:[...seen.values()],complete:nums.size===totalPages&&activityCount===totalElements,pages:nums.size,totalPages,activityCount,totalElements};
}
async function loadApprovedActivity(fetcher=fetch){
 const pages=[];let count=1;
 for(let i=0;i<count;i++){
  const u=`https://api.postype.com/api/v2/channel/${CHANNEL}/activity/all?page=${i}&size=12`;
  let r;try{r=await fetcher(u,{headers:{accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(20000)});}catch(e){throw Error(`목록 요청 page ${i}: ${String(e.message||e)}`);}
  if(!r.ok)throw Error(`활동 목록 HTTP ${r.status} (page ${i})`);
  const p=await r.json();if(p.number!==i||!Number.isSafeInteger(p.totalPages)||p.totalPages<1||p.totalPages>45)throw Error('페이지 수/번호 오류 또는 실행당 요청 한도 초과');
  if(i===0)count=p.totalPages;else if(p.totalPages!==count)throw Error('집계 중 페이지 수 변경');
  pages.push(p);
 }
 const result=parseActivityPages(pages);if(!result.complete||!result.rows.length)throw Error('완전한 게시물 목록을 확보하지 못했습니다.');return result.rows;
}

const json=(data,status=200)=>new Response(JSON.stringify({...data,build:BUILD}),{status,headers:{'x-pia-postype-build':BUILD,'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export async function handlePostype(request,env,role,loadActivity=loadApprovedActivity){
 if(role!=='owner')return json({error:'자료실 입장 권한이 필요합니다.'},401);
 if(!env.DB)return json({error:'DB 바인딩이 필요합니다.'},503);
 try{
  if(request.method==='GET'){
   const day=new URL(request.url).searchParams.get('day')||kstDay();if(!validDay(day)||day>kstDay())return json({error:'날짜를 확인하세요.'},400);
   return json(await readSnapshot(env.DB,day));
  }
  if(request.method!=='POST')return json({error:'허용되지 않는 요청'},405);
  if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'요청 출처를 확인하세요.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON 형식이 필요합니다.'},415);
  const text=await request.text();if(text.length>2000000)return json({error:'등록 파일이 너무 큽니다.'},413);
  const body=JSON.parse(text);if(!body||typeof body!=='object')return json({error:'등록 데이터를 확인하세요.'},400);
  if(body.action==='collect-now'){
   if(body.permissionConfirmed!==true)return json({error:'허용된 조회 범위를 확인한 후 실행하세요.'},403);
   const started=Date.now(),day=kstDay(started);
   try{
    const rows=await loadActivity();
    if(kstDay()!==day)throw Error('집계 중 날짜가 변경되었습니다. 다시 실행하세요.');
    const r=await saveSnapshot(env.DB,{day,rows,complete:true,replace:true,note:'수동 전체 집계'},'manual-activity');
    return json({...r,total:rows.reduce((n,r)=>n+r.views,0)});
   }catch(e){
    const message=String(e.message||e).slice(0,180).replace(/https?:\/\/\S+/g,'[주소 숨김]');
    try{await env.DB.prepare('INSERT INTO postype_runs(at,status,message) VALUES(?,?,?)').bind(new Date().toISOString(),'failed','수동 집계 실패: '+message).run()}catch{}
    return json({error:'전체 집계 실패: '+message+' / 기존 기록은 유지됩니다.'},502);
   }
  }
  if(body.replace!==true&&validDay(body.day)&&await env.DB.prepare('SELECT day FROM postype_days WHERE day=?').bind(body.day).first())return json({error:'이미 기록이 있습니다. 덮어쓰기를 명시적으로 선택하세요.'},409);
  return json(await saveSnapshot(env.DB,{...body,replace:body.replace===true},'manual'));
 }catch(e){const msg=String(e.message||e);if(/no such table/i.test(msg))return json({error:'D1에서 migration-v0.3.47-postype.sql을 먼저 실행하세요.'},503);if(/UNIQUE constraint failed: postype_days/i.test(msg))return json({error:'같은 날짜 기록이 이미 있습니다.'},409);if(/D1_|SQLITE|constraint failed/i.test(msg))return json({error:'DB 저장 또는 조회에 실패했습니다.'},500);return json({error:msg},400)}
}
