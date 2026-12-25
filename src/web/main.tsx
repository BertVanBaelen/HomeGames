import '@fontsource-variable/fredoka';
import '@fontsource-variable/nunito';
import './styles.css';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Choice } from '../shared/protocol.ts';
import { dropSolo, forget, keepOffline, recall, remember, useSolo, useUpdates } from './device.ts';
import { GameRoom } from './GameRoom.tsx';
import { Visit } from './Guests.tsx';
import { Lobby } from './Lobby.tsx';
import { Login } from './Login.tsx';
import { Incoming } from './Plans.tsx';
import { subscription } from './push.ts';
import { getSession, post, useServer, type Session } from './server.ts';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    getSession().then((s) => {
      if (!s.player) forget();
      setSession(s);
    }, () => setFailed(true));
  };
  useEffect(load, []);
  const signedOut = () => {
    forget();
    // Stops a game alone right away, so it cannot save itself again before the page is gone.
    setSession(null);
    // The server knows whether the visit of a guest ended, and a guest gets a newer version only this way.
    location.reload();
  };
  if (failed && !recall())
    return (
      <Wait>
        <p>HomeGames is even niet bereikbaar.</p>
        <button type="button" className="btn btn-primary" onClick={load}>Probeer opnieuw</button>
      </Wait>
    );
  if (!session && !failed) return <Wait />;
  if (session && !session.player) return <Login signup={session.signup} ended={session.ended} onDone={(player) => setSession({ ...session, player })} />;
  return <Online offline={failed} onSignedOut={signedOut} />;
}

function Online({ offline, onSignedOut }: { offline: boolean; onSignedOut: () => void }) {
  const server = useServer(onSignedOut, offline), { connected, notice, send } = server;
  const solo = useSolo(), alone = solo.room !== null;
  useUpdates();
  const player = server.state !== null && server.state.host === null;
  useEffect(() => {
    if (!connected || !player) return;
    remember(server.state!.me);
    keepOffline();
  }, [connected, player]);
  useEffect(() => {
    if (connected) send({ t: 'busy', busy: alone });
  }, [connected, alone]);
  const me = server.state?.me ?? recall();
  if (connected === null || !me) return <Wait />;
  const state = server.state ?? { me, players: [], plans: [], code: null, host: null, invite: null, room: null };
  const screen = state.room?.id ?? solo.room?.id ?? 'lobby';
  // Nothing may arrive here after logging out, so the server hears which device this is.
  const logout = () =>
    void subscription()
      .catch(() => null)
      .then(async (mine) => {
        await post('/api/logout', { device: mine?.endpoint });
        await mine?.unsubscribe().catch(() => {});
        onSignedOut();
      })
      .catch(() => {});
  const start = (choice: Choice) => (state.invite?.dir === 'in' ? server.say(`${state.invite.name} daagde jou net uit`) : solo.start(choice));
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={screen} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {state.room ? (
            <GameRoom room={state.room} me={state.me} guest={state.host !== null} lost={!connected} send={send} />
          ) : state.host ? (
            <Visit state={state} host={state.host} send={send} onStop={logout} />
          ) : solo.room ? (
            <GameRoom room={solo.room} me={me} send={solo.play} />
          ) : (
            <Lobby state={state} online={connected} notice={notice} send={send} onAlone={start} onLogout={logout} />
          )}
        </motion.div>
      </AnimatePresence>
      {/* A question for right now goes first: both stick to the bottom. */}
      {connected && state.invite?.dir !== 'in' && <Incoming plans={state.plans} send={send} />}
      <div className="toast toast-top toast-center z-50 w-full max-w-md" role="status">
        <AnimatePresence>
          {!connected && state.host && !state.room && <Toast key="lost" text="Verbinding kwijt, ik probeer opnieuw" />}
          {notice && <Toast key={notice.key} text={notice.text} />}
        </AnimatePresence>
      </div>
    </>
  );
}

const Toast = ({ text }: { text: string }) => (
  <motion.div initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -80, opacity: 0 }} className="mx-auto rounded-3xl bg-neutral px-5 py-3 text-center text-base whitespace-normal text-neutral-content shadow-xl">
    {text}
  </motion.div>
);

const Wait = ({ children }: { children?: React.ReactNode }) => (
  <div className="flex min-h-dvh flex-col items-center justify-center gap-4 text-lg">{children ?? <span className="loading loading-dots loading-xl" role="status" aria-label="Laden" />}</div>
);

createRoot(document.getElementById('root')!, { onUncaughtError: (error) => (dropSolo() ? location.reload() : reportError(error)) }).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);
