export type SendCode = (to: string, code: string) => Promise<void>;

/** A game of 4 op een rij that yellow just won. */
const BOARD = ['...r...', '.r.yr..', 'ryyyyr.'];
const DISCS: Record<string, string> = { '.': '#163a96', r: '#ff6b5e', y: '#ffc831' };

/** Mail programs only understand tables with styles on every element. There are no pictures or links, so nothing is blocked. */
const html = (code: string) => `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light">
<meta name="format-detection" content="telephone=no">
<title>Je code voor HomeGames</title>
</head>
<body style="margin:0;padding:0;background:#e9f0ff">
<div style="display:none;max-height:0;overflow:hidden">${code} is je code voor HomeGames.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#e9f0ff"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="440" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:440px;border-radius:28px;border-bottom:8px solid #d5dcee;font-family:Nunito,'Trebuchet MS',Verdana,sans-serif;color:#1b1f3b;text-align:center">
<tr><td align="center" bgcolor="#2457d6" style="padding:16px 0;border-radius:28px 28px 0 0">
<table role="presentation" aria-hidden="true" cellpadding="0" cellspacing="7">${BOARD.map((row) => `<tr>${[...row].map((disc) => `<td width="28" height="28" bgcolor="${DISCS[disc]}" style="border-radius:14px;font-size:0;line-height:0">&nbsp;</td>`).join('')}</tr>`).join('')}</table>
</td></tr>
<tr><td style="padding:30px 24px 0"><h1 style="margin:0;font-size:30px;line-height:36px">Klaar om te spelen?</h1></td></tr>
<tr><td style="padding:10px 24px 22px;font-size:18px;line-height:26px">Vul deze code in op HomeGames:</td></tr>
<tr><td align="center" style="padding:0 24px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#ffc831" style="padding:14px 18px 14px 26px;border-radius:20px;border-bottom:7px solid #b98500;font-size:40px;line-height:48px;font-weight:bold;letter-spacing:8px">${code}</td></tr></table>
</td></tr>
<tr><td style="padding:22px 24px 0;font-size:18px;line-height:26px">De code is 10 minuten geldig.</td></tr>
<tr><td style="padding:22px 24px 28px;font-size:15px;line-height:22px;color:#59648c">Heb je geen code gevraagd? Dan hoef je niets te doen.</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

export const resendMailer = (key: string, from: string, send: typeof fetch = fetch): SendCode => async (to, code) => {
  const res = await send('https://api.resend.com/emails', {
    method: 'POST',
    // Resend refuses requests without a user agent.
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'user-agent': 'HomeGames' },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Je code voor HomeGames',
      text: `${code} is je code voor HomeGames.\n\nDe code is 10 minuten geldig. Heb je geen code gevraagd? Dan hoef je niets te doen.`,
      html: html(code),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  // The full message can hold the address, so only the short name goes to the log.
  if (!res.ok) throw new Error(`Resend answered ${res.status} (${((await res.json().catch(() => null)) as { name?: string } | null)?.name ?? 'unknown'})`);
};
