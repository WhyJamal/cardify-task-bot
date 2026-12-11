# Cardify: ishga tushirish
1. @BotFather: `/newbot`, keyin `/newapp` (URL: HTTPS domeningiz).
2. `.env.example` ni `.env` qilib to'ldiring.
3. `npm install && npm run db && npm run build && npm start` (port 3000, oldiga Nginx yoki Caddy bilan HTTPS).
4. Webhook:
   `curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://DOMEN/api/bot&secret_token=<WEBHOOK_SECRET>"`

Eslatmalar server ichida har daqiqada tekshiriladi: doimiy ishlaydigan server (VPS) va bitta nusxa kerak.
Doimiy ishlatish: `pm2 start npm --name cardify -- start`. Xabarlardagi vaqt Asia/Tashkent bo'yicha.
