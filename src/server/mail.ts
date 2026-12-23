export type SendCode = (to: string, code: string) => Promise<void>;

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
    }),
    signal: AbortSignal.timeout(10_000),
  });
  // The full message can hold the address, so only the short name goes to the log.
  if (!res.ok) throw new Error(`Resend answered ${res.status} (${((await res.json().catch(() => null)) as { name?: string } | null)?.name ?? 'unknown'})`);
};
