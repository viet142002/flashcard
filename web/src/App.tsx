import { useEffect, useSyncExternalStore } from 'react';
import { createHashRouter, Link, Navigate, Route, RouterProvider, Routes, useLocation, useParams } from 'react-router';
import { Crash } from './components/Crash';
import { Shell } from './components/Shell';
import { config } from './config';
import { createApi } from './lib/api';
import { adoptAccount } from './lib/account';
import { db } from './lib/db';
import { refreshReminder } from './lib/reminder';
import { session } from './lib/session';
import { speak } from './lib/speech';
import { createStore } from './lib/store';
import { createSync } from './lib/sync';
import { Admin } from './pages/Admin';
import { ArticlePage } from './pages/Article';
import { ReadPage } from './pages/Read';
import { CardDetail } from './pages/CardDetail';
import { Cards } from './pages/Cards';
import { Decks } from './pages/Decks';
import { SharePage } from './pages/Share';
import { TypeGame } from './pages/Game';
import { Guide } from './pages/Guide';
import { ImportPage } from './pages/Import';
import { Login, renderGoogleButton } from './pages/Login';
import { Privacy } from './pages/Privacy';
import { Review } from './pages/Review';
import { Settings } from './pages/Settings';
import { Today } from './pages/Today';
import { ServicesContext, useServices, type Services } from './services';

const CardsRoute = () => { const { store, api: a } = useServices(); return <Cards store={store} lookup={(w) => a.lookup(w)} speak={(t) => speak(t)} />; };
const DetailRoute = () => { const { store } = useServices(); return <CardDetail store={store} speak={(t) => speak(t)} openUrl={(u) => { window.open(u, '_blank', 'noopener,noreferrer'); }} />; };
const DecksRoute = () => { const { db: d, store, api: a, sync: sy } = useServices(); return <Decks db={d} store={store} api={a} sync={sy} />; };
const ShareRoute = () => { const { store, api: a } = useServices(); return <SharePage store={store} api={a} />; };
// Someone opening a link while signed out comes back to it after signing in.
const SignedOut = () => { const at = useLocation(); return <Navigate to="/login" replace state={{ from: at.pathname }} />; };
const SignedIn = () => { const from = (useLocation().state as { from?: string } | null)?.from; return <Navigate to={from ?? '/'} replace />; };
const ImportRoute = () => { const { store } = useServices(); return <ImportPage store={store} />; };
const SettingsRoute = () => { const { api: a, db: d, sync: sy, session: se } = useServices(); return <Settings api={a} db={d} sync={sy} session={se} onSignOut={() => {}} />; };
const AdminRoute = () => { const { api: a } = useServices(); return <Admin api={a} />; };
const say = (text: string, rate?: number) => speak(text, { rate });
const ReviewRoute = () => { const { db: d, store } = useServices(); return <Review db={d} store={store} speak={say} now={Date.now} />; };
const ModeRoute = () => {
  const { db: d, store } = useServices();
  const { mode } = useParams();
  if (mode !== 'type' && mode !== 'choice' && mode !== 'listen') return <Navigate to="/" replace />;
  return <Review key={mode} mode={mode} db={d} store={store} speak={say} now={Date.now} />;
};
const ReadRoute = () => { const { api: a } = useServices(); return <ReadPage api={a} />; };
const ArticleRoute = () => { const { api: a, db: d, store } = useServices(); return <ArticlePage api={a} db={d} store={store} speak={(t) => speak(t)} />; };
const GameRoute = () => { const { db: d } = useServices(); return <TypeGame db={d} speak={(t) => speak(t)} />; };
const TodayRoute = () => { const { db: d } = useServices(); return <Today db={d} now={Date.now} />; };

export function AppRoutes() {
  const { session: s, api, db: localDb, renderGoogleButton: gsiButton } = useServices();
  const token = useSyncExternalStore(s.onChange, s.get);
  return (
    <Routes>
      <Route path="/login" element={token ? <SignedIn /> : <main><Login api={api} session={s} adopt={(email, discard, userId) => adoptAccount(localDb, email, discard, userId)} onSignedIn={() => {}} renderGoogleButton={gsiButton} /></main>} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/guide/:section?" element={<Guide />} />
      <Route element={token ? <Shell /> : <SignedOut />}>
        <Route path="/" element={<TodayRoute />} />
        <Route path="/review" element={<ReviewRoute />} />
        <Route path="/review/:mode" element={<ModeRoute />} />
        <Route path="/read" element={<ReadRoute />} />
        <Route path="/read/:id" element={<ArticleRoute />} />
        <Route path="/game" element={<GameRoute />} />
        <Route path="/cards" element={<CardsRoute />} />
        <Route path="/cards/:id" element={<DetailRoute />} />
        <Route path="/import" element={<ImportRoute />} />
        <Route path="/decks" element={<DecksRoute />} />
        <Route path="/share/:id" element={<ShareRoute />} />
        <Route path="/settings" element={<SettingsRoute />} />
        <Route path="/admin" element={<AdminRoute />} />
        <Route path="*" element={<><h1>Không tìm thấy</h1><Link to="/">Hôm nay</Link></>} />
      </Route>
    </Routes>
  );
}

const api = createApi({ baseUrl: config.apiBase, getToken: session.get });
const sync = createSync({ db, api, now: Date.now, onAuthLost: () => session.clear() });
const services: Services = {
  api, db, sync, session,
  store: createStore(db, { now: Date.now, uuid: () => crypto.randomUUID() }),
  renderGoogleButton: renderGoogleButton(config.googleClientId),
};

const router = createHashRouter([{ path: '*', element: <AppRoutes />, errorElement: <Crash /> }]);

export default function App() {
  const token = useSyncExternalStore(session.onChange, session.get);
  useEffect(() => (token ? sync.start() : undefined), [token]);
  useEffect(() => { if (token) void refreshReminder(api, db); }, [token]);
  return <ServicesContext.Provider value={services}><RouterProvider router={router} /></ServicesContext.Provider>;
}
