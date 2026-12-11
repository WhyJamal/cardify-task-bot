import {send} from '../../../lib/core.js';
export async function POST(req){
  if(req.headers.get('x-telegram-bot-api-secret-token')!==process.env.WEBHOOK_SECRET)return new Response('',{status:401});
  const m=(await req.json()).message;
  if(m?.text?.startsWith('/start'))await send(m.chat.id,'Cardify: доски и задачи для вашей команды.');
  return new Response('ok');
}
