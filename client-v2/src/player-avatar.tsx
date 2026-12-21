import fallback from './player-default.svg?no-inline';

import './rank-avatar.css';

export function frameClass(tier?: number) {
  return tier === 1 || tier === 10 || tier === 100 || tier === 500 ? ` rk-frame rk-frame--${tier}` : '';
}

function source(url?: string | null) {
  return url?.trim() || fallback;
}

// The lobby inserts HTML, so it captures image errors on its persistent root.
export function onAvatarError(event: Event) {
  const image = event.target;
  if (image instanceof HTMLImageElement && image.hasAttribute('data-player-photo') && image.getAttribute('src') !== fallback) {
    image.src = fallback;
  }
}

export function PlayerPhoto({ url, cls, id, size }: { url?: string | null; cls?: string; id?: string; size?: number }) {
  const src = source(url);
  return <img key={src} data-player-photo="" id={id} class={cls} width={size} height={size} src={src} alt="" loading="lazy" onError={onAvatarError} />;
}

export function avatarHtml(url: string | null | undefined, _name: string, cls: string, frameTier?: number) {
  const src = source(url).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<span class="pav ${cls}${frameClass(frameTier)}" aria-hidden="true"><img data-player-photo="" src="${src}" alt="" loading="lazy"></span>`;
}
