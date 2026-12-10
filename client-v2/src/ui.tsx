/** ui.tsx — small shared pieces. Classes come from v1's platform CSS. */
import type { ComponentChildren } from 'preact';
import { href, navigate } from './router';

const SPRITE = '/assets/icons/phosphor-sprite.svg';

export function Icon({ name, class: cls }: { name: string; class?: string }) {
  return <svg class={cls ? `icon ${cls}` : 'icon'} width="18" height="18" aria-hidden="true"><use href={`${SPRITE}#${name}`} /></svg>;
}

/** In-app link: a normal <a> (middle click, copy link), routed without a page load on a plain click. */
export function Link({ to, children, ...rest }: {
  to: string; children: ComponentChildren; id?: string; class?: string; hidden?: boolean; title?: string;
  'aria-current'?: 'page'; 'aria-label'?: string; 'data-testid'?: string; style?: Record<string, string>;
}) {
  return (
    <a {...rest} href={href(to)} onClick={(e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(to);
    }}>{children}</a>
  );
}

export function Avatar({ url, name, small, cls: extra }: { url: string | null; name: string; small?: boolean; cls?: string }) {
  const cls = `pav${small ? ' pav--sm' : ''}${extra ? ` ${extra}` : ''}`;
  return url
    ? <span class={cls} aria-hidden="true"><img src={url} alt="" loading="lazy" /></span>
    : <span class={cls} aria-hidden="true">{name.trim().slice(0, 2).toUpperCase()}</span>;
}
