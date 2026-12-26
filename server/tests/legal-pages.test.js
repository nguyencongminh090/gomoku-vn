/**
 * #725: /terms, /privacy, /fair-play render in both languages without the guide extras.
 */
const { renderGuideHtml } = require('../seo/guides');
const { LEGAL_PATHS } = require('../seo/guides-content');
const { DM_TTL_MS } = require('../managers/DmService');

describe('#725 legal pages', () => {
  test.each(LEGAL_PATHS.flatMap((p) => [[p, 'vi'], [p, 'en']]))('%s (%s)', (p, lang) => {
    const html = renderGuideHtml(p, lang);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('nguyenminhfptu@gmail.com');
    expect(html).not.toMatch(/gd-hero-acts|gd-cta|gd-related|aria-current="page">Luật|aria-current="page">Rules/);
  });

  test('the stated private-message retention matches DmService', () => {
    expect(renderGuideHtml('/privacy', 'vi')).toContain(`Tin nhắn riêng: ${DM_TTL_MS / 86400000} ngày.`);
  });

  test('unknown language-less path is not a legal page', () => {
    expect(renderGuideHtml('/cookies')).toBeNull();
  });
});
