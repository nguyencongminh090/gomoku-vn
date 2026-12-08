import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { navigate, roomPath, route } from '../router';
import { connect, disconnect, getClient, me, refreshDirectRoute } from '../socket';
import type { User } from '../types';
import { GvnSession } from '../v1';

const CODES: Record<string, string> = {
  MISSING_CREDENTIALS: 'login.err_missing_credentials', INVALID_CREDENTIALS: 'login.err_invalid_credentials', ACCOUNT_LOCKED: 'login.err_account_locked',
};

/** Why this tab was sent here (SocketClient leaves it in sessionStorage); read once. */
function kickedNotice(): string {
  try {
    const why = sessionStorage.getItem('gvn_kicked_notice');
    sessionStorage.removeItem('gvn_kicked_notice');
    return why ? t(why === 'locked' ? 'login.err_account_locked' : 'login.session_kicked') : '';
  } catch {
    return '';
  }
}

/** Also shown in place of /room?id= for a signed-out visitor: signing in then opens that room. */
export function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const busyRef = useRef(false);
  useEffect(() => {
    mounted.current = true;
    setError(kickedNotice());
    return () => { mounted.current = false; };
  }, []);

  async function auth(path: string, body: object, fallback: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    const startRoute = route.value;
    const returnRoomId = startRoute.name === 'room' ? startRoute.query.get('id') : null;
    try {
      const res = await fetch(`/api/auth/${path}`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json() as { user?: User; code?: string };
      if (!res.ok || !data.user) {
        if (mounted.current) setError(t(CODES[data.code ?? ''] ?? fallback));
        return;
      }
      if (getClient()) disconnect();
      if (me.value || GvnSession.getUser()) {
        GvnSession.clearUser();
        me.value = null;
      }
      await refreshDirectRoute();
      GvnSession.setUser(data.user);
      me.value = data.user;
      connect();
      const sameRoute = route.value.name === startRoute.name
        && (startRoute.name !== 'room' || route.value.query.get('id') === returnRoomId);
      if (mounted.current && sameRoute) navigate(returnRoomId ? roomPath(returnRoomId) : '/', { replace: true });
    } catch {
      if (mounted.current) setError(t('login.err_network'));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <main class="papp v2-login">
      <h1>{t('login.btn_login')}</h1>
      {error && <p class="v2-error" role="alert">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void auth('login', { username: username.trim(), password }, 'login.err_login_fail'); }}>
        <label>{t('login.username')}<input name="username" autocomplete="username" value={username} onInput={(e) => setUsername(e.currentTarget.value)} /></label>
        <label>{t('login.password')}<input name="password" type="password" autocomplete="current-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} /></label>
        <button type="submit" class="pbtn pbtn--primary" disabled={busy}>{t('login.btn_login')}</button>
      </form>
      <button type="button" class="pbtn" data-testid="guest" disabled={busy} onClick={() => void auth('guest', {}, 'login.err_guest_fail')}>{t('login.btn_guest')}</button>
    </main>
  );
}
