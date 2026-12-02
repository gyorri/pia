import {loadApprovedActivity,testChannelId} from '../functions/_utils/postype-test-feed.mjs';
import {kstDay,saveSnapshot} from '../functions/_utils/postype-test-store.mjs';
export default {async scheduled(event,env){
 const at=new Date().toISOString(),day=kstDay(event.scheduledTime);
 const log=(status,message)=>env.DB.prepare('INSERT INTO postype_test_runs(at,status,message) VALUES(?,?,?)').bind(at,status,message).run();
 try{
  if(env.POSTYPE_TEST_SOURCE_APPROVED!=='yes'||(!env.POSTYPE_TEST_APPROVED_FEED_URL&&env.POSTYPE_TEST_SOURCE_MODE!=='activity')){await log('skipped','자동 집계 미연결: 승인된 데이터 제공처 필요');return}
  if(await env.DB.prepare('SELECT day FROM postype_test_days WHERE day=?').bind(day).first()){await log('skipped',`${day} 기존 기록 보존`);return}
  if(env.POSTYPE_TEST_SOURCE_MODE==='activity'){const rows=await loadApprovedActivity(testChannelId(env.POSTYPE_TEST_CHANNEL_ID));await saveSnapshot(env.DB,{day,rows,complete:true,note:'승인된 활동 목록에서 자동 기록'},'approved-activity');return;}
  const u=new URL(env.POSTYPE_TEST_APPROVED_FEED_URL);if(u.protocol!=='https:'||u.username||u.password)throw Error('승인된 HTTPS 피드 주소 필요');
  const headers={accept:'application/json'};if(env.POSTYPE_TEST_FEED_TOKEN)headers.authorization=`Bearer ${env.POSTYPE_TEST_FEED_TOKEN}`;
  const res=await fetch(u,{headers,redirect:'error',signal:AbortSignal.timeout(30000)});if(!res.ok)throw Error(`데이터 제공처 HTTP ${res.status}`);
  const raw=await res.text();if(raw.length>2000000)throw Error('피드 용량 초과');const payload=JSON.parse(raw);
  if(payload.day!==day||payload.complete!==true)throw Error('오늘 날짜의 전체 목록 피드 필요');
  await saveSnapshot(env.DB,{day,rows:payload.rows,complete:true,note:'승인된 제공처에서 자동 기록'},'approved-feed');
 }catch(e){await log('failed',`자동 집계 실패: ${String(e.message||e).slice(0,200).replace(/https?:\/\/\S+/g,'[주소 숨김]')}`);throw Error('자동 집계 실패: 실행 기록 확인');}
}};
