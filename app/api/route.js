import crypto from 'node:crypto';
import {db,send,verify,fmt,ids} from '../../lib/core.js';
const S=['К выполнению','В работе','Готово'];
const fail=(m,s=403)=>Response.json({error:m},{status:s});
const text=(v,n=200)=>String(v??'').trim().slice(0,n);

export async function POST(req){
  const {init,a,board,...x}=await req.json();
  const auth=verify(init||'');
  if(!auth)return fail('Откройте приложение через Telegram',401);
  const uid=String(auth.user.id),name=text([auth.user.first_name,auth.user.last_name].filter(Boolean).join(' '));
  await db.user.upsert({where:{id:uid},create:{id:uid,name},update:{name}});
  const create=n=>db.board.create({data:{name:n,members:{create:{userId:uid,role:'owner'}}}});
  const list=()=>db.member.findMany({where:{userId:uid},include:{board:true}});
  const key=(boardId,userId)=>({boardId_userId:{boardId,userId}});
  let bid=+board||0;
  if(a==='load'&&auth.start){
    const b=await db.board.findUnique({where:{code:auth.start}});
    if(b){await db.member.upsert({where:key(b.id,uid),create:{boardId:b.id,userId:uid,role:'admin'},update:{}});bid||=b.id}
  }
  let mine=await list();
  if(!mine.length){await create('Мой проект');mine=await list()}
  let me=mine.find(m=>m.boardId===bid);
  if(!me){if(a!=='load')return fail('Нет доступа');me=mine[0];bid=me.boardId}
  const owner=me.role==='owner',mgr=owner||me.role==='admin';
  const member=id=>db.member.findUnique({where:key(bid,String(id))});
  const note=async(to,msg)=>{if(to&&to!==uid)await send(to,`${msg}\nИзменил(а): ${name}`,bid)};

  const log=msg=>db.log.create({data:{boardId:bid,userId:uid,text:msg}});
  const unassign=async id=>{for(const t of await db.task.findMany({where:{boardId:bid,assignee:{contains:id}}}))await db.task.update({where:{id:t.id},data:{assignee:ids(t).filter(i=>i!==id).join(',')||null}})};
  if(a==='newBoard'){if(!text(x.name))return fail('Нет названия',400);bid=(await create(text(x.name))).id}
  else if(a==='rename'){if(!owner||!text(x.name))return fail('Только владелец');await db.board.update({where:{id:bid},data:{name:text(x.name)}})}
  else if(a==='delete'){
    if(!owner)return fail('Только владелец может удалить доску');
    const others=await db.member.findMany({where:{boardId:bid,userId:{not:uid}}});
    await db.board.delete({where:{id:bid}});
    for(const m of others)await send(m.userId,`Доска «${me.board.name}» удалена. Удалил(а): ${name}`);
    bid=(await list())[0]?.boardId??(await create('Мой проект')).id;
  }
  else if(a==='role'||a==='kick'){
    const t=await member(x.user);
    if(!mgr||!t||t.role==='owner')return fail('Нет прав');
    const where=key(bid,t.userId);
    if(a==='kick'){
      await db.member.delete({where});
      await unassign(t.userId);
      await db.board.update({where:{id:bid},data:{code:crypto.randomUUID()}});
    }else{
      if(!['admin','exec','viewer','owner'].includes(x.role)||(x.role==='owner'&&!owner))return fail('Нет прав');
      await db.member.update({where,data:{role:x.role}});
      if(x.role==='owner')await db.member.update({where:key(bid,uid),data:{role:'admin'}});
      if(x.role==='viewer')await unassign(t.userId);
      await note(t.userId,'Ваша роль на доске изменена');
    }
  }else if(a!=='load'){
    const old=x.id?await db.task.findFirst({where:{id:+x.id,boardId:bid}}):null;
    if(x.id&&!old)return fail('Задача не найдена',404);
    if(a==='step'){
      if(!old||old.archived||!(mgr||(me.role==='exec'&&ids(old).includes(uid))))return fail('Нет прав');
      const status=(old.status+1)%3;
      await db.task.update({where:{id:old.id},data:{status}});
      await log(`«${old.title}»: ${S[status]}`);
      const boss=await db.member.findMany({where:{boardId:bid,role:{in:['owner','admin']}}});
      for(const to of new Set([...ids(old),...boss.map(m=>m.userId)]))await note(to,`«${old.title}»: ${S[status]}`);
    }else if(!mgr)return fail('Нет прав');
    else if(a==='save'){
      const who=[...new Set([].concat(x.u||[]).map(String))];
      for(const id of who){const m=await member(id);if(!m||m.role==='viewer')return fail('Неверный исполнитель',400)}
      const assignee=who.join(',')||null;
      const due=x.due?new Date(x.due):null;
      if(!text(x.t)||(due&&isNaN(due)))return fail('Проверьте поля',400);
      const data={title:text(x.t),desc:text(x.d,2000),assignee,due,urgent:!!+x.pr,status:[0,1,2].includes(+x.s)?+x.s:0};
      if(old?.due?.getTime()!==due?.getTime())Object.assign(data,{r24:false,r1:false});
      if(old)await db.task.update({where:{id:old.id},data});
      else await db.task.create({data:{...data,boardId:bid}});
      await log(`${old?'Изменил(а)':'Создал(а)'} «${data.title}»`);
      for(const to of who)await note(to,`${old?'Задача изменена':'Новая задача'}: «${data.title}»${due?'\nСрок: '+fmt(due):''}`);
      for(const to of ids(old))if(!who.includes(to))await note(to,`Задача «${old.title}» снята с вас`);
    }else if(a==='del'&&old){
      await db.task.delete({where:{id:old.id}});
      await log(`Удалил(а) задачу «${old.title}»`);
      for(const to of ids(old))await note(to,`Задача «${old.title}» удалена`);
    }else if((a==='arch'||a==='restore')&&old){
      await db.task.update({where:{id:old.id},data:{archived:a==='arch'}});
      await log(`${a==='arch'?'Отправил(а) в архив':'Вернул(а) из архива'} «${old.title}»`);
      for(const to of ids(old))await note(to,`«${old.title}» ${a==='arch'?'в архиве':'возвращена из архива'}`);
    }else return fail('Неизвестное действие',400);
  }

  const b=await db.board.findUnique({where:{id:bid},include:{members:{include:{user:true}},tasks:true}});
  const role=b.members.find(m=>m.userId===uid).role;
  const logs=await db.log.findMany({where:{boardId:bid,...(role==='owner'||role==='admin'?{}:{userId:uid})},orderBy:{id:'desc'},take:300});
  return Response.json({me:uid,board:bid,boards:(await list()).map(m=>({id:m.boardId,name:m.board.name})),
    link:role==='owner'||role==='admin'?`${process.env.APP_LINK}?startapp=${b.code}`:'',
    cur:{name:b.name,log:logs.map(l=>({u:l.userId,text:l.text,at:l.at})),users:b.members.map(m=>({id:m.userId,n:m.user.name,r:m.role})),
      tasks:b.tasks.filter(t=>role!=='exec'||ids(t).includes(uid)).map(t=>({id:t.id,t:t.title,d:t.desc,u:ids(t),s:t.status,due:t.due?.toISOString()||'',at:t.createdAt.toISOString(),pr:+t.urgent,arch:t.archived}))}});
}