/**
 * login.tsx — Login + Register + Google OAuth + Guest parity with client/login.html & client/js/login.js.
 * Preserves /oauth-complete.html full-page OAuth callback, #415 direct-route cookie refresh, and GvnSession parity.
 */
import './login.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { navigate, roomPath, route } from '../router';
import { connect, disconnect, getClient, me, refreshDirectRoute } from '../socket';
import type { User } from '../types';
import { GvnSession } from '../v1';

const RE_USERNAME = /^[a-zA-Z0-9_]{3,20}$/;

const CODES: Record<string, string> = {
  USERNAME_INVALID: 'login.err_reg_username',
  DISPLAY_NAME_INVALID: 'login.err_display',
  PASSWORD_TOO_SHORT: 'login.err_pass_short', // secret-scan:allow
  USERNAME_TAKEN: 'login.err_username_taken',
  MISSING_CREDENTIALS: 'login.err_missing_credentials',
  INVALID_CREDENTIALS: 'login.err_invalid_credentials',
  ACCOUNT_LOCKED: 'login.err_account_locked',
};

const OAUTH_ERRORS: Record<string, string> = {
  oauth_failed: 'login.err_oauth_fail',
  oauth_state: 'login.err_oauth_fail',
  account_locked: 'login.err_account_locked',
  oauth_not_configured: 'login.err_oauth_not_configured',
};

/** Why this tab was sent here (SocketClient leaves it in sessionStorage, or OAuth callback sets ?error=); read once. */
function initialNotice(): string {
  try {
    const why = sessionStorage.getItem('gvn_kicked_notice');
    if (why) {
      sessionStorage.removeItem('gvn_kicked_notice');
      return t(why === 'locked' ? 'login.err_account_locked' : 'login.session_kicked');
    }
  } catch { /* storage blocked */ }
  const oauthErr = route.value.query.get('error');
  if (oauthErr && OAUTH_ERRORS[oauthErr]) {
    try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ }
    return t(OAUTH_ERRORS[oauthErr]!);
  }
  return '';
}

function PasswordInput({
  name, value, onInput, autoComplete, placeholder,
}: {
  name: string; value: string; onInput: (v: string) => void; autoComplete: string; placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <span class="v2-login__pw">
      <input name={name} type={(show ? 'text' : 'password') as 'text'} autocomplete={autoComplete} placeholder={placeholder}
        value={value} onInput={(e) => onInput(e.currentTarget.value)} />
      <button type="button" class="v2-login__eye" tabindex={-1}
        aria-label={t(show ? 'login.hide_password' : 'login.show_password')}
        onClick={() => setShow((v) => !v)}>
        {show ? '🙈' : '👁'}
      </button>
    </span>
  );
}

/** Also shown in place of /room?id= for a signed-out visitor: signing in then opens that room. */
export function Login() {
  const [tab, setTab] = useState<'login' | 'register'>(() => (route.value.query.get('tab') === 'register' ? 'register' : 'login'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [regUser, setRegUser] = useState('');
  const [regDisplay, setRegDisplay] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [fieldErrs, setFieldErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const busyRef = useRef(false);

  useEffect(() => {
    mounted.current = true;
    setError(initialNotice());
    return () => { mounted.current = false; };
  }, []);

  function switchTab(next: 'login' | 'register') {
    setTab(next);
    setError('');
    setFieldErrs({});
  }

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

  function submitLogin(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!username.trim()) errs.username = t('login.err_username');
    if (!password) errs.password = t('login.err_password');
    setFieldErrs(errs);
    if (Object.keys(errs).length) return;
    void auth('login', { username: username.trim(), password }, 'login.err_login_fail');
  }

  function submitRegister(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!RE_USERNAME.test(regUser)) errs.regUser = t('login.err_reg_username');
    const disp = regDisplay.trim();
    if (disp.length < 2 || disp.length > 24) errs.regDisplay = t('login.err_display');
    if (regPass.length < 6) errs.regPass = t('login.err_pass_short');
    if (regPass !== regConfirm) errs.regConfirm = t('login.err_confirm');
    setFieldErrs(errs);
    if (Object.keys(errs).length) return;
    void auth('register', { username: regUser.trim(), displayName: disp, password: regPass }, 'login.err_register_fail');
  }

  return (
    <main class="papp v2-login">
      <h1>{t('login.btn_login')}</h1>
      <div class="v2-login__tabs" role="tablist">
        <button type="button" role="tab" class="v2-login__tab" data-testid="tab-login" aria-selected={tab === 'login'}
          onClick={() => switchTab('login')}>{t('login.tab_login')}</button>
        <button type="button" role="tab" class="v2-login__tab" data-testid="tab-register" aria-selected={tab === 'register'}
          onClick={() => switchTab('register')}>{t('login.tab_register')}</button>
      </div>
      {error && <p class="v2-error" role="alert">{error}</p>}
      {tab === 'login' ? (
        <form onSubmit={submitLogin} novalidate>
          <label>{t('login.username')}
            <input name="username" autocomplete="username" autocapitalize="none" spellcheck={false}
              placeholder={t('login.ph_username')} value={username} onInput={(e) => setUsername(e.currentTarget.value)} />
            {fieldErrs.username && <span class="v2-login__ferr">{fieldErrs.username}</span>}
          </label>
          <label>{t('login.password')}
            <PasswordInput name="password" autoComplete="current-password" placeholder={t('login.ph_password')}
              value={password} onInput={setPassword} />
            {fieldErrs.password && <span class="v2-login__ferr">{fieldErrs.password}</span>}
          </label>
          <button type="submit" class="pbtn pbtn--primary" disabled={busy}>{t('login.btn_login')}</button>
        </form>
      ) : (
        <form onSubmit={submitRegister} data-testid="form-register" novalidate>
          <label>{t('login.username')}
            <input name="username" autocomplete="username" autocapitalize="none" spellcheck={false}
              placeholder={t('login.ph_reg_user')} value={regUser} onInput={(e) => setRegUser(e.currentTarget.value)} />
            {fieldErrs.regUser && <span class="v2-login__ferr">{fieldErrs.regUser}</span>}
          </label>
          <label>{t('login.display_name')}
            <input name="displayName" autocomplete="nickname" maxLength={24}
              placeholder={t('login.ph_display')} value={regDisplay} onInput={(e) => setRegDisplay(e.currentTarget.value)} />
            {fieldErrs.regDisplay && <span class="v2-login__ferr">{fieldErrs.regDisplay}</span>}
          </label>
          <label>{t('login.password')}
            <PasswordInput name="password" autoComplete="new-password" placeholder={t('login.ph_reg_pass')}
              value={regPass} onInput={setRegPass} />
            {fieldErrs.regPass && <span class="v2-login__ferr">{fieldErrs.regPass}</span>}
          </label>
          <label>{t('login.confirm_pass')}
            <PasswordInput name="confirmPassword" autoComplete="new-password" placeholder={t('login.ph_confirm')}
              value={regConfirm} onInput={setRegConfirm} />
            {fieldErrs.regConfirm && <span class="v2-login__ferr">{fieldErrs.regConfirm}</span>}
          </label>
          <button type="submit" class="pbtn pbtn--primary" data-testid="btn-register" disabled={busy}>{t('login.btn_register')}</button>
        </form>
      )}
      <div class="v2-login__div"><span>{t('login.divider')}</span></div>
      <div class="v2-login__alt">
        <a href="/api/auth/google" class="pbtn v2-google" data-testid="google-login">
          <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.5 15.9 18.9 13 24 13c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4c-7.7 0-14.3 4.4-17.7 10.7z" />
            <path fill="#4CAF50" d="M24 44c5.5 0 10.5-2.1 14.3-5.5l-6.6-5.6C29.6 34.6 26.9 35.5 24 35.5c-5.3 0-9.7-3.3-11.3-8l-6.6 5.1C9.6 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1 2.7-2.7 4.9-4.9 6.4l6.6 5.6C40.9 37.4 44 31.9 44 24c0-1.3-.1-2.7-.4-3.5z" />
          </svg>
          <span>{t('login.btn_google')}</span>
        </a>
        <button type="button" class="pbtn" data-testid="guest" disabled={busy}
          onClick={() => void auth('guest', {}, 'login.err_guest_fail')}>{t('login.btn_guest')}</button>
      </div>
    </main>
  );
}

export default Login;
