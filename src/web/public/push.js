// The notifications of HomeGames. The generated service worker loads this file, so it keeps its names to itself.
(() => {
  const hour = (at) => new Date(at).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
  const left = (at) => {
    const n = Math.max(1, Math.round((at - Date.now()) / 60_000));
    return `${n} ${n === 1 ? 'minuut' : 'minuten'}`;
  };
  // Written here and not on the server, so the hour is the one of this device.
  const TEXT = {
    invite: (m) => `${m.name} wil om ${hour(m.at)} ${m.title} spelen`,
    accepted: (m) => `${m.name} doet mee: ${m.title} om ${hour(m.at)}`,
    declined: (m) => `${m.name} doet niet mee om ${hour(m.at)}`,
    unanswered: (m) => `${m.name} heeft niet geantwoord`,
    reminder: (m) => `Over ${left(m.at)} ${m.title} met ${m.name}`,
    cancelled: (m) => `${m.name} heeft ${m.title} om ${hour(m.at)} geannuleerd`,
  };
  const BUTTONS = [{ action: 'yes', title: 'Accepteren' }, { action: 'no', title: 'Afwijzen' }];

  /** A later notification about the same plan takes the place of the one before. */
  const show = (m, text, extra) => self.registration.showNotification(text, { tag: m.plan, data: m, icon: '/icon-192.png', ...extra });

  const openApp = async () => {
    const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return page ? page.focus() : self.clients.openWindow('/');
  };

  const answer = async (m, yes) => {
    const res = await fetch('/api/plan/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan: m.plan, yes }) }).catch(() => null);
    if (res?.status === 204) return show(m, yes ? `Je doet mee om ${hour(m.at)}` : 'Je hebt afgewezen');
    if (res?.status === 409) return show(m, 'Deze uitnodiging geldt niet meer');
    // Signed out or no connection: the app can tell what to do.
    return openApp();
  };

  // Every push shows something, otherwise iOS takes the permission away.
  self.addEventListener('push', (event) => {
    const m = event.data.json();
    event.waitUntil(show(m, TEXT[m.kind](m), { renotify: true, actions: m.kind === 'invite' ? BUTTONS : [] }));
  });
  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(event.action ? answer(event.notification.data, event.action === 'yes') : openApp());
  });
})();
