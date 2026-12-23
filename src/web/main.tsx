import '@fontsource-variable/fredoka';
import '@fontsource-variable/nunito';
import './styles.css';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GameRoom } from './GameRoom.tsx';
import { Visit } from './Guests.tsx';
import { Lobby } from './Lobby.tsx';
import { Login } from './Login.tsx';
import { getSession, post, useServer, type Session } from './server.ts';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    getSession().then(setSession, () => setFailed(true));
  };
  useEffect(load, []);
  if (failed)
    return (
      <Wait>
        <p>HomeGames is even niet bereikbaar.</p>
        <button type="button" className="btn btn-primary" onClick={load}>Probeer opnieuw</button>
      </Wait>
    );
  if (!session) return <Wait />;
  if (!session.player) return <Login signup={session.signup} ended={session.ended} onDone={(player) => setSession({ ...session, player })} />;
  // Asked again, because the server knows whether the visit of a guest ended.
  return <Online onSignedOut={load} />;
}

function Online({ onSignedOut }: { onSignedOut: () => void }) {
  const { state, connected, notice, send } = useServer(onSignedOut);
  if (!state) return <Wait />;
  const screen = state.room?.id ?? 'lobby';
  const logout = () => void post('/api/logout').then(onSignedOut, () => {});
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={screen} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {state.room ? (
            <GameRoom room={state.room} me={state.me.name} guest={state.host !== null} send={send} />
          ) : state.host ? (
            <Visit state={state} host={state.host} send={send} onStop={logout} />
          ) : (
            <Lobby state={state} notice={notice} send={send} onLogout={logout} />
          )}
        </motion.div>
      </AnimatePresence>
      <div className="toast toast-top toast-center z-50 w-full max-w-md" role="status">
        <AnimatePresence>
          {!connected && <Toast key="lost" text="Verbinding kwijt, ik probeer opnieuw" />}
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

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);
