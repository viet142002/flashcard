import { useEffect, useSyncExternalStore } from 'react';
import { HashRouter, Link, Navigate, Route, Routes } from 'react-router';
import { Shell } from './components/Shell';
import { config } from './config';
import { createApi } from './lib/api';
import { db } from './lib/db';
import { session } from './lib/session';
import { createStore } from './lib/store';
import { createSync } from './lib/sync';
import { Cards } from './pages/Cards';
import { Login, renderGoogleButton } from './pages/Login';
import { Today } from './pages/Today';
import { ServicesContext, useServices, type Services } from './services';

const Placeholder = ({ title }: { title: string }) => <><h1>{title}</h1></>;

const CardsRoute = () => { const { store, api: a } = useServices(); return <Cards store={store} lookup={(w) => a.lookup(w)} />; };
const TodayRoute = () => { const { db: d } = useServices(); return <Today db={d} now={Date.now} />; };

export function AppRoutes() {
  const { session: s, api, renderGoogleButton: gsiButton } = useServices();
  const token = useSyncExternalStore(s.onChange, s.get);
  return (
    <Routes>
      <Route path="/login" element={token ? <Navigate to="/" replace /> : <main><Login api={api} onSignedIn={() => {}} renderGoogleButton={gsiButton} /></main>} />
      <Route element={token ? <Shell /> : <Navigate to="/login" replace />}>
        <Route path="/" element={<TodayRoute />} />
        <Route path="/cards" element={<CardsRoute />} />
        <Route path="/cards/:id" element={<Placeholder title="Chi tiết thẻ" />} />
        <Route path="/decks" element={<Placeholder title="Bộ thẻ và tag" />} />
        <Route path="/settings" element={<Placeholder title="Cài đặt" />} />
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

export default function App() {
  const token = useSyncExternalStore(session.onChange, session.get);
  useEffect(() => (token ? sync.start() : undefined), [token]);
  return <ServicesContext.Provider value={services}><HashRouter><AppRoutes /></HashRouter></ServicesContext.Provider>;
}
