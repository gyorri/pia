import {kstDay,validDay,saveSnapshot,readSnapshot} from './postype-test-store.mjs';
import {testChannelId,loadApprovedActivity} from './postype-test-feed.mjs';
const BUILD='R53-TEST';
const json=(data,status=200)=>new Response(JSON.stringify({...data,build:BUILD}),{status,headers:{'x-pia-postype-build':BUILD,'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export async function handlePostypeTest(request,env,role,loadActivity=loadApprovedActivity){
 if(role!=='owner')return json({error:'자료실 입장 권한이 필요합니다.'},401);
 if(!env.DB)return json({error:'DB 바인딩이 필요합니다.'},503);
 let channelId=null;try{channelId=testChannelId(env.POSTYPE_TEST_CHANNEL_ID)}catch{}
 try{
  if(request.method==='GET'){
   const day=new URL(request.url).searchParams.get('day')||kstDay();if(!validDay(day)||day>kstDay())return json({error:'날짜를 확인하세요.'},400);
   return json({...await readSnapshot(env.DB,day),channelId,channelHandle:"junjinfan"});
  }
  if(request.method!=='POST')return json({error:'허용되지 않는 요청'},405);
  if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'요청 출처를 확인하세요.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON 형식이 필요합니다.'},415);
  const text=await request.text();if(text.length>2000000)return json({error:'등록 파일이 너무 큽니다.'},413);
  const body=JSON.parse(text);if(!body||typeof body!=='object')return json({error:'등록 데이터를 확인하세요.'},400);
  if(body.action==='collect-now'){
   if(body.permissionConfirmed!==true)return json({error:'허용된 조회 범위를 확인한 후 실행하세요.'},403);
   if(!channelId)return json({error:'비교 채널 숫자 ID를 Pages 환경변수 POSTYPE_TEST_CHANNEL_ID에 먼저 설정하세요.'},503);
   const started=Date.now(),day=kstDay(started);
   try{
    const rows=await loadActivity(channelId);
    if(kstDay()!==day)throw Error('집계 중 날짜가 변경되었습니다. 다시 실행하세요.');
    const r=await saveSnapshot(env.DB,{day,rows,complete:true,replace:true,note:'수동 전체 집계'},'manual-activity');
    return json({...r,total:rows.reduce((n,r)=>n+r.views,0)});
   }catch(e){
    const message=String(e.message||e).slice(0,180).replace(/https?:\/\/\S+/g,'[주소 숨김]');
    try{await env.DB.prepare('INSERT INTO postype_test_runs(at,status,message) VALUES(?,?,?)').bind(new Date().toISOString(),'failed','수동 집계 실패: '+message).run()}catch{}
    return json({error:'전체 집계 실패: '+message+' / 기존 기록은 유지됩니다.'},502);
   }
  }
  if(body.replace!==true&&validDay(body.day)&&await env.DB.prepare('SELECT day FROM postype_test_days WHERE day=?').bind(body.day).first())return json({error:'이미 기록이 있습니다. 덮어쓰기를 명시적으로 선택하세요.'},409);
  return json(await saveSnapshot(env.DB,{...body,replace:body.replace===true},'manual'));
 }catch(e){const msg=String(e.message||e);if(/no such table/i.test(msg))return json({error:'D1에서 migration-v0.3.53-postype-test.sql을 먼저 실행하세요.'},503);if(/UNIQUE constraint failed: postype_test_days/i.test(msg))return json({error:'같은 날짜 기록이 이미 있습니다.'},409);if(/D1_|SQLITE|constraint failed/i.test(msg))return json({error:'DB 저장 또는 조회에 실패했습니다.'},500);return json({error:msg},400)}
}
