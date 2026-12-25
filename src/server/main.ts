import { buildApp } from './app.ts';
import { openDb } from './db.ts';
import { resendMailer } from './mail.ts';
import { loadOptions } from './options.ts';
import { webPush } from './push.ts';

const { OPTIONS_FILE = '/data/options.json', DB_FILE = '/data/homegames.db', PORT = '8080' } = process.env;
const { emails, resendKey, mailFrom } = loadOptions(OPTIONS_FILE);
const mail = Boolean(resendKey && mailFrom);
const db = openDb(DB_FILE, emails);
const app = await buildApp({ db, emails, sendCode: mail ? resendMailer(resendKey, mailFrom) : null, push: webPush(db), logger: { level: 'warn' } });
if (!mail) app.log.warn('resend_api_key or mail_from is empty: nobody can make a new passkey until both are filled in');
if (!emails.length) app.log.warn('emails is empty: nobody can sign in');
await app.listen({ port: Number(PORT), host: '0.0.0.0' });
console.log(`HomeGames listens on port ${PORT} for ${emails.length} listed addresses`);
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
