export function testChannelId(value){
 const n=Number(value);if(!/^\d+$/.test(String(value??''))||!Number.isSafeInteger(n)||n<=0||n===1293795)throw Error('비교 채널 숫자 ID(POSTYPE_TEST_CHANNEL_ID)를 확인하세요.');return n;
}
export function parseActivityPages(input,channelId){
 const CHANNEL=testChannelId(channelId);
 const pages=Array.isArray(input)?input:[input];
 if(!pages.length)throw Error('JSON 페이지가 없습니다.');
 const seen=new Map(),nums=new Set();let totalPages=null,totalElements=null,activityCount=0;
 for(const p of pages){
  if(!p||!Array.isArray(p.content)||!Number.isSafeInteger(p.number)||p.number<0||!Number.isSafeInteger(p.totalPages)||p.totalPages<1||p.number>=p.totalPages||!Number.isSafeInteger(p.totalElements)||p.totalElements<0)throw Error('활동 목록 JSON 형식을 확인하세요.');
  if(totalPages===null){totalPages=p.totalPages;totalElements=p.totalElements;}
  if(totalPages!==p.totalPages||totalElements!==p.totalElements||nums.has(p.number))throw Error('페이지 중복 또는 전체 목록 변경: 같은 시점의 목록을 다시 확인하세요.');
  nums.add(p.number);activityCount+=p.content.length;
  for(const item of p.content){
   const f=item.feedItem;if(item.type!=='POST'||!f||f.private!==false)continue;
   if(Number(f.channel?.channelId??f.channel?.id)!==CHANNEL)throw Error('다른 채널의 게시물이 포함되어 있습니다.');
   if(!Number.isSafeInteger(f.postId)||f.postId<=0||!Number.isSafeInteger(f.viewCount)||f.viewCount<0||typeof f.title!=='string'||!f.title.trim())throw Error('게시물 ID, 제목 또는 조회수 누락');
   if(seen.has(f.postId))throw Error('게시물 중복: 페이지 사이 목록이 변경되었을 수 있습니다.');
   seen.set(f.postId,{url:`https://www.postype.com/@junjinfan/post/${f.postId}`,title:f.title,views:f.viewCount,series:f.series?.title||'',approximate:false});
  }
 }
 return {rows:[...seen.values()],complete:nums.size===totalPages&&activityCount===totalElements,pages:nums.size,totalPages,activityCount,totalElements};
}
export async function loadApprovedActivity(channelId,fetcher=fetch){
 const CHANNEL=testChannelId(channelId);
 const pages=[];let count=1;
 for(let i=0;i<count;i++){
  const u=`https://api.postype.com/api/v2/channel/${CHANNEL}/activity/all?page=${i}&size=12`;
  const r=await fetcher(u,{headers:{accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(`활동 목록 HTTP ${r.status} (page ${i})`);
  const p=await r.json();if(p.number!==i||!Number.isSafeInteger(p.totalPages)||p.totalPages<1||p.totalPages>45)throw Error('페이지 수/번호 오류 또는 실행당 요청 한도 초과');
  if(i===0)count=p.totalPages;else if(p.totalPages!==count)throw Error('집계 중 페이지 수 변경');
  pages.push(p);
 }
 const result=parseActivityPages(pages,CHANNEL);if(!result.complete||!result.rows.length)throw Error('완전한 게시물 목록을 확보하지 못했습니다.');return result.rows;
}
