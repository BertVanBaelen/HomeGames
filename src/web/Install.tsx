import { useState, type ReactNode } from 'react';
import { install, useInApp, useReady } from './device.ts';
import { Modal } from './ui.tsx';

/** An iPad says it is a Mac, but a Mac has no touch screen. */
export const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

const STEPS: [ReactNode, ReactNode][] = [
  [<path d="M12 15V3m0 0L8 7m4-4 4 4M7 11H5v10h14V11h-2" />, <>Open deze site in Safari en tik op <strong>Deel</strong>. Zie je dat niet? Tik dan eerst op de menuknop bij het adres.</>],
  [<><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8m-4-4h8" /></>, <>Scroll naar beneden en kies <strong>Zet op beginscherm</strong>.</>],
  [<><rect x="1" y="6" width="22" height="12" rx="6" /><circle cx="17" cy="12" r="3" /></>, <>Laat <strong>Open als webapp</strong> aanstaan en tik op <strong>Voeg toe</strong>.</>],
  [<><rect x="6" y="2" width="12" height="20" rx="3" /><path d="m9.5 12 2 2 3.5-4" /></>, <>Open de app één keer met internet en log in. Daarna werkt ze ook offline.</>],
];

/** The button to get the app; inside the app it tells whether you can go offline. */
export function Install() {
  const [open, setOpen] = useState(false);
  const ready = useReady(), inApp = useInApp();
  if (inApp) return <p role="status" className="font-extrabold">{ready ? '✓ Klaar om offline te spelen' : 'De spelletjes worden nog gedownload…'}</p>;
  return (
    <>
      <button type="button" className="btn btn-lg w-full max-w-md border-0 bg-base-100" onClick={() => install() || setOpen(true)}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" /></svg>
        Download de app
      </button>
      <Modal open={open} label="Download de app" onClose={() => setOpen(false)}>
        <h2 className="text-3xl font-semibold">Download de app</h2>
        <p>Met de app speel je ook zonder internet, alleen of tegen de computer.</p>
        {APPLE ? (
          <ol className="flex flex-col gap-2">
            {STEPS.map(([icon, text], i) => (
              <li key={i} className="flex items-center gap-4 rounded-3xl bg-base-200 px-3 py-2">
                <svg aria-hidden="true" className="shrink-0" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#2457d6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        ) : (
          <>
            <p>Open het menu van je browser en kies <strong>App installeren</strong> of <strong>Toevoegen aan startscherm</strong>.</p>
            <p>Staat dat er niet? Open HomeGames dan in Chrome of Edge. Heb je de app al, dan vind je ze tussen je andere apps.</p>
          </>
        )}
        <button type="button" className="btn btn-primary push btn-xl border-0" onClick={() => setOpen(false)}>Begrepen</button>
      </Modal>
    </>
  );
}
