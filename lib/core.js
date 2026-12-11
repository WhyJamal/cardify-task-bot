import {PrismaClient} from '@prisma/client';
import crypto from 'node:crypto';
export const db=globalThis.db??=new PrismaClient();
export const send=(chat_id,text,board)=>fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id,text,reply_markup:{inline_keyboard:[[{text:'Открыть Cardify',web_app:{url:process.env.APP_URL+(board?'?board='+board:'')}}]]}})}).catch(console.error);
export const fmt=d=>d.toLocaleString('ru-RU',{timeZone:'Asia/Tashkent',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
export function verify(initData){
  const p=new URLSearchParams(initData),hash=p.get('hash')||'';p.delete('hash');
  const str=[...p].map(([k,v])=>k+'='+v).sort().join('\n');
  const key=crypto.createHmac('sha256','WebAppData').update(process.env.BOT_TOKEN).digest();
  const good=crypto.createHmac('sha256',key).update(str).digest('hex');
  if(hash.length!==good.length||!crypto.timingSafeEqual(Buffer.from(hash),Buffer.from(good)))return null;
  if(Date.now()/1000-p.get('auth_date')>86400)return null;
  return {user:JSON.parse(p.get('user')),start:p.get('start_param')};
}
export const ids=t=>t?.assignee?t.assignee.split(','):[];
export async function remind(){
  const now=Date.now();
  const list=await db.task.findMany({where:{archived:false,status:{lt:2},assignee:{not:null},r1:false,due:{gt:new Date(now),lte:new Date(now+864e5)}}});
  for(const t of list){
    const hour=t.due-now<=36e5;
    if(!hour&&t.r24)continue;
    await db.task.update({where:{id:t.id},data:{r24:true,r1:hour}});
    for(const to of ids(t))await send(to,`⏰ ${hour?'Меньше часа до срока':'Скоро срок'}: «${t.title}»\n${fmt(t.due)}`,t.boardId);
  }
}
