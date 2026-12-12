/**
 * gset.ts — v1's global settings panel (client/js/settings-panel.js: display, click mode, sound, language, account)
 * for pages with their own top bar, where v1 put the ⚙ (#604 mimic (a)). Loaded on the first click.
 * The v1 file mounts its own trigger on DOMContentLoaded, which has passed in the SPA: the page renders the button.
 */
import { lang, setLang, type Lang } from './i18n';
import { switchPrefix } from './router';

let loading: Promise<unknown> | null = null;

export async function openGlobalSettings(): Promise<void> {
  const w = window as any;
  // settings-panel.js reads the language through these v1 globals.
  w.getLanguage ??= (): Lang => lang.value;
  w.setLanguage ??= (l: Lang) => { switchPrefix(l); void setLang(l); };
  loading ??= import('@shared/js/settings-panel.js');
  await loading;
  w.openSettingsPanel?.();
}
