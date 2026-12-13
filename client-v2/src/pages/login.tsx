/**
 * login.tsx — Login + Register + Google OAuth + Guest parity with client/login.html & client/js/login.js: same DOM and
 * class names, v1's login.css (#604).
 * Preserves /oauth-complete.html full-page OAuth callback, #415 direct-route cookie refresh, and GvnSession parity.
 */
import css from '@shared/css/login.css?inline';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { lang, setLang, t } from '../i18n';
import { navigate, roomPath, route, switchPrefix } from '../router';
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

/**
 * v1's login.css styles bare names (.btn, .panel, html, body), so it is on the page only while Login is: it must not
 * restyle the pages visited afterwards. app.css hides .page-split until then. The page is always light, as in v1.
 */
function useLoginLook() {
  useLayoutEffect(() => {
    const style = document.createElement('style');
    style.dataset.v1 = 'login';
    style.textContent = `${css}\n.page-split{visibility:visible}`;
    document.head.appendChild(style);
    const root = document.documentElement;
    const mode = root.getAttribute('data-mode');
    root.setAttribute('data-mode', 'light');
    const parallax = (e: MouseEvent) => {
      root.style.setProperty('--mx', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      root.style.setProperty('--my', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    };
    document.addEventListener('mousemove', parallax);
    return () => {
      style.remove();
      if (mode === null) root.removeAttribute('data-mode'); else root.setAttribute('data-mode', mode);
      document.removeEventListener('mousemove', parallax);
      root.style.removeProperty('--mx');
      root.style.removeProperty('--my');
    };
  }, []);
}

/** v1 login.js: a signed-in member has nothing to do here. Guests, a kicked tab and a failed OAuth stay. */
function bouncesToLobby(): boolean {
  if (route.value.name !== 'login' || route.value.query.has('error')) return false;
  try { if (sessionStorage.getItem('gvn_kicked_notice')) return false; } catch { /* storage blocked */ }
  return !!GvnSession.hasBelievedSession() && !GvnSession.getUser()?.isGuest;
}

const Eye = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={off ? 'icon-eye-off' : 'icon-eye'}>
    {off ? (
      <>
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </>
    ) : (
      <>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </>
    )}
  </svg>
);

function Field({
  id, name, label, value, onInput, onBlur, error, autoComplete, placeholder, password, maxLength,
}: {
  id: string; name: string; label: string; value: string; onInput: (v: string) => void; onBlur?: () => void;
  error?: string; autoComplete: string; placeholder: string; password?: boolean; maxLength?: number;
}) {
  const [show, setShow] = useState(false);
  const input = (
    <input id={id} type={(password && !show ? 'password' : 'text') as 'text'} name={name} placeholder={placeholder}
      autocomplete={autoComplete} autocapitalize="none" spellcheck={false} maxLength={maxLength} required
      aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `err-${id}` : undefined}
      class={error ? 'error' : undefined} value={value} onInput={(e) => onInput(e.currentTarget.value)} onBlur={onBlur} />
  );
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {password ? (
        <div class="input-wrapper">
          {input}
          <button type="button" class="password-toggle" tabindex={-1}
            aria-label={t(show ? 'login.hide_password' : 'login.show_password')} onClick={() => setShow((v) => !v)}>
            <Eye off={show} />
          </button>
        </div>
      ) : input}
      <span class={`field-error${error ? ' visible' : ''}`} id={`err-${id}`}>{error}</span>
    </div>
  );
}

const Arrow = () => (
  <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 12h14M12 5l7 7-7 7" />
  </svg>
);

/** v1's button-in-button; while its request runs it shows the spinner (login.js setLoading). */
function Face({ label, loading, children }: { label: string; loading: boolean; children: preact.ComponentChildren }) {
  return loading
    ? <><span class="spinner" aria-hidden="true" />{label}...</>
    : <><span class="btn-text">{label}</span><span class="btn-icon-wrapper">{children}</span></>;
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
  const [busy, setBusy] = useState<'' | 'login' | 'register' | 'guest'>('');
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const busyRef = useRef(false);

  useLoginLook();
  useLayoutEffect(() => { if (bouncesToLobby()) navigate('/', { replace: true }); }, []);

  useEffect(() => {
    mounted.current = true;
    setError(initialNotice());
    return () => { mounted.current = false; };
  }, []);

  function switchTab(next: 'login' | 'register') {
    setTab(next);
    setError('');
  }

  const setErr = (field: string, message: string) => setFieldErrs((cur) => ({ ...cur, [field]: message }));

  async function auth(path: 'login' | 'register' | 'guest', body: object, fallback: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(path);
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
      if (mounted.current) setBusy('');
    }
  }

  function showErrors(errs: Record<string, string>) {
    setFieldErrs(errs);
    const messages = Object.values(errs);
    if (!messages.length) return false;
    setError(messages.join(' '));
    queueMicrotask(() => document.querySelector<HTMLInputElement>('.panel.active input[aria-invalid="true"]')?.focus());
    return true;
  }

  function submitLogin(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!username.trim()) errs.username = t('login.err_username');
    if (!password) errs.password = t('login.err_password');
    if (showErrors(errs)) return;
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
    if (showErrors(errs)) return;
    void auth('register', { username: regUser.trim(), displayName: disp, password: regPass }, 'login.err_register_fail');
  }

  return (
    <div class="page-split">
      <aside class="split-left">
        <div class="brand-content">
          <img src="/assets/brand/logo-mark.svg?v=fbb8e8f7" alt="" width="48" height="48" class="brand-logo anim-entry delay-100" />
          <div class="brand-eyebrow anim-entry delay-100">Phiên bản Web</div>
          <h1 class="brand-title anim-entry delay-200">Play3CR</h1>
          <p class="brand-subtitle anim-entry delay-300">{t('login.subtitle')}</p>
        </div>
        <div class="abstract-board-wrapper anim-entry delay-500" aria-hidden="true">
          <div class="abstract-board">
            <svg viewBox="0 0 100 100" class="abstract-svg">
              <defs>
                <linearGradient id="boardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="rgba(0,0,0,0.03)" />
                  <stop offset="100%" stop-color="rgba(0,0,0,0.08)" />
                </linearGradient>
              </defs>
              <path d="M 50 15 L 90 35 L 50 55 L 10 35 Z" fill="url(#boardGrad)" stroke="rgba(0,0,0,0.12)" stroke-width="0.5" />
              <path d="M 10 35 L 50 55 L 50 65 L 10 45 Z" fill="rgba(0,0,0,0.02)" />
              <path d="M 90 35 L 50 55 L 50 65 L 90 45 Z" fill="rgba(0,0,0,0.06)" />
              <path d="M 30 25 L 70 45 M 20 30 L 60 50 M 40 20 L 80 40 M 70 25 L 30 45 M 80 30 L 40 50 M 60 20 L 20 40" stroke="rgba(0,0,0,0.08)" stroke-width="0.5" />
              <g class="parallax-white">
                <g class="anim-piece-white" transform="translate(0, 0)">
                  <circle cx="50" cy="30" r="4.5" fill="#FFFFFF" filter="drop-shadow(0 4px 6px rgba(0,0,0,0.2))" />
                </g>
              </g>
              <g class="parallax-black">
                <g class="anim-piece-black" transform="translate(0, 0)">
                  <circle cx="30" cy="40" r="4.5" fill="#1A1A1A" stroke="rgba(255,255,255,0.2)" stroke-width="0.5" filter="drop-shadow(0 4px 6px rgba(0,0,0,0.3))" />
                </g>
              </g>
            </svg>
          </div>
        </div>
      </aside>

      <main class="split-right" role="main">
        <div class="login-lang-switch-row">
          <button type="button" class="lang-switch" id="btn-lang" title={lang.value === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
            onClick={() => { const next = lang.value === 'vi' ? 'en' : 'vi'; switchPrefix(next); void setLang(next); }}>
            {lang.value === 'vi' ? 'EN' : 'VI'}
          </button>
        </div>
        <div class="login-shell anim-entry delay-400">
          <div class="login-core">
            <nav class="tabs ui-tabs--folder" role="tablist">
              {(['login', 'register'] as const).map((id) => (
                <button key={id} type="button" id={`tab-${id}`} class={`tab-btn${tab === id ? ' active' : ''}`} role="tab"
                  aria-selected={tab === id} aria-controls={`panel-${id}`} data-testid={`tab-${id}`} onClick={() => switchTab(id)}>
                  {t(`login.tab_${id}`)}
                </button>
              ))}
            </nav>

            <div id="alert-banner" class={`alert alert-error${error ? ' visible' : ''}`} role="alert" aria-live="polite">{error}</div>

            <section id="panel-login" class={`panel${tab === 'login' ? ' active' : ''}`} role="tabpanel" aria-labelledby="tab-login">
              <form id="form-login" onSubmit={submitLogin} novalidate>
                <Field id="login-username" name="username" label={t('login.username')} placeholder={t('login.ph_username')}
                  autoComplete="username" value={username} onInput={setUsername} error={fieldErrs.username}
                  onBlur={() => setErr('username', username.trim() ? '' : t('login.err_username'))} />
                <Field id="login-password" name="password" password label={t('login.password')} placeholder={t('login.ph_password')}
                  autoComplete="current-password" value={password} onInput={setPassword} error={fieldErrs.password} />
                <button id="btn-login" type="submit" class="btn btn-primary magnetic-btn group" disabled={!!busy}>
                  <Face label={t('login.btn_login')} loading={busy === 'login'}><Arrow /></Face>
                </button>
              </form>
            </section>

            <section id="panel-register" class={`panel${tab === 'register' ? ' active' : ''}`} role="tabpanel" aria-labelledby="tab-register">
              <form id="form-register" data-testid="form-register" onSubmit={submitRegister} novalidate>
                <Field id="reg-username" name="username" label={t('login.username')} placeholder={t('login.ph_reg_user')}
                  autoComplete="username" value={regUser} onInput={setRegUser} error={fieldErrs.regUser}
                  onBlur={() => setErr('regUser', RE_USERNAME.test(regUser) ? '' : t('login.err_reg_username'))} />
                <Field id="reg-display" name="displayName" label={t('login.display_name')} placeholder={t('login.ph_display')}
                  autoComplete="nickname" maxLength={24} value={regDisplay} onInput={setRegDisplay} error={fieldErrs.regDisplay} />
                <Field id="reg-password" name="password" password label={t('login.password')} placeholder={t('login.ph_reg_pass')}
                  autoComplete="new-password" value={regPass} onInput={setRegPass} error={fieldErrs.regPass} />
                <Field id="reg-confirm" name="confirmPassword" password label={t('login.confirm_pass')} placeholder={t('login.ph_confirm')}
                  autoComplete="new-password" value={regConfirm} error={fieldErrs.regConfirm}
                  onInput={(v) => { setRegConfirm(v); setErr('regConfirm', regPass && v && regPass !== v ? t('login.err_confirm') : ''); }} />
                <button id="btn-register" type="submit" class="btn btn-primary magnetic-btn group" data-testid="btn-register" disabled={!!busy}>
                  <Face label={t('login.btn_register')} loading={busy === 'register'}><Arrow /></Face>
                </button>
              </form>
            </section>

            <div class="divider"><span>{t('login.divider')}</span></div>
            <div class="guest-section">
              <a href="/api/auth/google" id="btn-google" class="btn btn-guest magnetic-btn group" data-testid="google-login">
                <span class="btn-text">{t('login.btn_google')}</span>
                <span class="btn-icon-wrapper">
                  <svg class="btn-icon" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
                    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.5 15.9 18.9 13 24 13c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4c-7.7 0-14.3 4.4-17.7 10.7z" />
                    <path fill="#4CAF50" d="M24 44c5.5 0 10.5-2.1 14.3-5.5l-6.6-5.6C29.6 34.6 26.9 35.5 24 35.5c-5.3 0-9.7-3.3-11.3-8l-6.6 5.1C9.6 39.6 16.2 44 24 44z" />
                    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1 2.7-2.7 4.9-4.9 6.4l6.6 5.6C40.9 37.4 44 31.9 44 24c0-1.3-.1-2.7-.4-3.5z" />
                  </svg>
                </span>
              </a>
              <button id="btn-guest" class="btn btn-guest magnetic-btn group" type="button" data-testid="guest" disabled={!!busy}
                onClick={() => void auth('guest', {}, 'login.err_guest_fail')}>
                <Face label={t('login.btn_guest')} loading={busy === 'guest'}>
                  <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </Face>
              </button>
            </div>
          </div>
        </div>
        <footer class="page-footer">{t('login.footer')}</footer>
      </main>
    </div>
  );
}

export default Login;
