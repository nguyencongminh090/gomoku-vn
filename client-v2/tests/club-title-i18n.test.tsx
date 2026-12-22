/** The club page's tab title is the one seo.* text it needs from the built dictionary. */
import { describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';

describe('club tab title', () => {
  it.each(['vi', 'en'] as const)('is shipped in %s', async (l) => {
    await setLang(l);
    expect(t('seo.title_club', { name: 'Alpha' })).toContain('Alpha');
  });
});
