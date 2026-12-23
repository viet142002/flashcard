import { useEffect, useRef, useState } from 'react';
import { Confirm } from '../components/Confirm';
import type { Api } from '../lib/api';
import type { Session } from '../lib/session';

export interface LoginProps {
  api: Api;
  session: Session;
  adopt(email: string, discard?: boolean, userId?: string): Promise<number>;
  onSignedIn(): void;
  renderGoogleButton(el: HTMLElement, onCredential: (idToken: string) => void): void;
}

const MESSAGES = {
  auth: 'Email này chưa được mời hoặc đăng nhập thất bại.',
  offline: 'Mất mạng, thử lại khi có kết nối.',
  limit: 'Lỗi máy chủ, thử lại sau.',
  server: 'Lỗi máy chủ, thử lại sau.',
} as const;

export function Login({ api, session, adopt, onSignedIn, renderGoogleButton }: LoginProps) {
  const buttonBox = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  const [blocked, setBlocked] = useState<{ pending: number; token: string; email: string; userId: string } | null>(null);

  const finish = (token: string, email: string) => { session.set(token, email); onSignedIn(); };
  async function discardAndSignIn() {
    const { token, email, userId } = blocked!;
    setBlocked(null);
    await adopt(email, true, userId);
    finish(token, email);
  }

  useEffect(() => {
    if (!buttonBox.current) return;
    renderGoogleButton(buttonBox.current, async (idToken) => {
      setState({ busy: true, error: null });
      const reply = await api.login(idToken);
      if (reply.ok) {
        const { email, id: userId } = reply.data.user;
        const pending = await adopt(email, false, userId); // before the token is stored: storing it starts the sync
        if (pending) { setState({ busy: false, error: null }); setBlocked({ pending, token: reply.data.token, email, userId }); return; }
        finish(reply.data.token, email);
        return;
      }
      setState({ busy: false, error: MESSAGES[reply.error] });
    });
    // render the Google button once; the callbacks it captures do not change meaning between renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, renderGoogleButton]);

  return (
    <main style={{ maxWidth: 420, margin: '12vh auto', padding: '0 1rem', textAlign: 'center' }}>
      <h1>Flashcard từ vựng</h1>
      <p className="muted">Lưu từ khi đang đọc web, ôn lại mỗi ngày bằng thẻ ghi nhớ.</p>
      <figure className="login-demo" aria-label="Ví dụ một thẻ">
        <p className="en">The local economy proved <mark>resilient</mark>.</p>
        <figcaption><span className="en">resilient</span> <strong>kiên cường, mau phục hồi</strong></figcaption>
      </figure>
      <div ref={buttonBox} style={{ display: 'flex', justifyContent: 'center', margin: '1.5rem 0', opacity: state.busy ? 0.5 : 1, pointerEvents: state.busy ? 'none' : 'auto' }} />
      {state.busy && <p role="status">Đang đăng nhập…</p>}
      {state.error && <p role="alert" className="error">{state.error}</p>}
      <p><a href="#/privacy">Quyền riêng tư</a></p>
      <Confirm open={!!blocked} danger title="Đổi tài khoản?" confirmLabel="Xoá và đăng nhập"
        body={`Trình duyệt này còn ${blocked?.pending ?? 0} thay đổi chưa đồng bộ của tài khoản khác. Đăng nhập bằng ${blocked?.email ?? ''} sẽ xoá chúng.`}
        onConfirm={() => void discardAndSignIn()} onCancel={() => setBlocked(null)} />
    </main>
  );
}

// Real Google Identity Services button; loaded once on demand.
let gsi: Promise<void> | null = null;
export function renderGoogleButton(clientId: string) {
  return (el: HTMLElement, onCredential: (idToken: string) => void) => {
    gsi ??= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('gsi'));
      document.head.append(s);
    });
    void gsi.then(() => {
      const g = (window as unknown as { google: { accounts: { id: { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void } } } }).google;
      g.accounts.id.initialize({ client_id: clientId, callback: (r: { credential: string }) => onCredential(r.credential) });
      g.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'vi' });
    });
  };
}
