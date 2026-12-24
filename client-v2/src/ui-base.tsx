/** ui.tsx — small shared pieces. Classes come from v1's platform CSS. */
import { frameClass, PlayerPhoto } from './player-avatar';
import type { ComponentChildren } from 'preact';
import { href, navigate } from './router';
import { SPRITE } from './sprite';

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

/** Segmented choice (components.css .pseg); an icon name shows in place of the text. */
export function Seg({ options, active, onPick, label, variant }: {
  variant?: 'track' | 'outlined';
  options: Array<[string, string, string?]>;
  active: string;
  onPick: (v: string) => void;
  label?: string;
}) {
  return (
    <div class={variant ? `pseg seg-${variant}` : 'pseg'} role="group" aria-label={label}>
      {options.map(([value, text, icon]) => (
        <button key={value} type="button" class={`pseg__opt${value === active ? ' is-active' : ''}`} aria-pressed={value === active}
          aria-label={text} title={text} data-value={value} onClick={() => onPick(value)}>{icon ? <Icon name={`ph-regular-${icon}`} /> : text}</button>
      ))}
    </div>
  );
}

export function Avatar({ url, name, small, cls: extra, club, frameTier }: { frameTier?: number; club?: boolean; url: string | null; name: string; small?: boolean; cls?: string }) {
  const cls = `pav${small ? ' pav--sm' : ''}${extra ? ` ${extra}` : ''}`;
  if (club) {
    return <span class={cls} aria-hidden="true">{url ? <img src={url} alt="" loading="lazy" /> : name.trim().slice(0, 2).toUpperCase()}</span>;
  }
  return <span class={cls + frameClass(frameTier)} aria-hidden="true"><PlayerPhoto url={url} /></span>;
}
