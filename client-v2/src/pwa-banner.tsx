/** pwa-banner.tsx — #674: sticky "install the app" banner, home only. */
import './pwa-banner.css';
import { useState } from 'preact/hooks';
import { t } from './i18n';
import { installPrompt, isIosBrowser, isStandalone, rememberDismissed, wasDismissed } from './pwa';

export function InstallBanner() {
  const [hidden, setHidden] = useState(() => isStandalone() || wasDismissed());
  const [steps, setSteps] = useState(false);
  const prompt = installPrompt.value;
  const ios = isIosBrowser();
  if (hidden || (!prompt && !ios)) return null;

  const dismiss = () => { rememberDismissed(); setHidden(true); };
  const install = async () => {
    if (ios) { setSteps(true); return; }
    if (!prompt) return;
    void prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    if (choice?.outcome !== 'accepted') dismiss();
    installPrompt.value = null; // the browser allows one prompt() per event
  };

  return (
    <aside class="pwa-banner" role="region" aria-label={t('pwa.title')}>
      <img class="pwa-banner__icon" src="/assets/pwa/icon-192.png?v=2523c3cc" alt="" width="40" height="40" />
      <div class="pwa-banner__text">
        <strong class="pwa-banner__title">{t('pwa.title')}</strong>
        <span class="pwa-banner__sub">{t(steps ? 'pwa.steps_ios' : ios ? 'pwa.sub_ios' : 'pwa.sub')}</span>
      </div>
      {!steps && <button type="button" class="pwa-banner__cta" onClick={() => void install()}>{t(ios ? 'pwa.how' : 'pwa.install')}</button>}
      <button type="button" class="pwa-banner__close" aria-label={t('pwa.close')} onClick={dismiss}>×</button>
    </aside>
  );
}
