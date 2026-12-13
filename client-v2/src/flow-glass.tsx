import { useId, useLayoutEffect, useRef } from 'preact/hooks';

/** One continuous outline. The shoulders flatten and widen while the crest travels. */
function outline(width: number, x: number, lift: number, navigation: boolean) {
  const h = navigation ? 2 + 19 * lift : 5 + 24 * lift;
  const r = navigation ? 35 - 13 * lift : (43 - 20 * lift) * Math.min(1.32, Math.max(1, width / 580));
  const start = Math.max(18, x - r * 1.6);
  const end = Math.min(width - 18, x + r * 1.6);
  return `M18 34 H${start}
    C${x - r * .65} 34 ${x - r} ${34 - h} ${x} ${34 - h}
    S${x + r * .65} 34 ${end} 34
    H${width - 18} q17 0 17 18 v24 q0 18 -17 18
    H18 Q1 94 1 76 V52 Q1 34 18 34Z`;
}

/** Decorative sibling of the real tabs. Only animate selection changes, never layout changes. */
export function FlowGlass({ active, count, navigation = false }: { active: string; count: number; navigation?: boolean }) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const previous = useRef(-1);
  useLayoutEffect(() => {
    const surface = svg.current!;
    const row = surface.parentElement!;
    const tabs = Array.from(row.querySelectorAll<HTMLElement>(navigation ? 'a' : '[role=tab]'));
    const target = tabs.findIndex(tab => navigation ? tab.hasAttribute('aria-current') : tab.getAttribute('aria-selected') === 'true');
    const from = previous.current;
    previous.current = target;
    if (target < 0) return;

    const path = surface.querySelector('path')!;
    const light = surface.querySelector('radialGradient')!;
    const ring = surface.querySelector('circle')!;
    const sweep = surface.querySelector('rect')!;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    let frame = 0;
    let geometry = '';
    const layout = () => {
      const centers = tabs.map(tab => tab.offsetLeft + tab.offsetWidth / 2);
      const last = tabs.at(-1)!;
      const width = navigation ? row.clientWidth : Math.max(row.clientWidth, last.offsetLeft + last.offsetWidth + 10);
      if (navigation && !width) return; // hidden on desktop
      const key = [width, ...centers].join();
      if (key === geometry) return;
      cancelAnimationFrame(frame);
      const animate = !geometry && !reduced && from >= 0 && from < tabs.length && from !== target;
      geometry = key;
      surface.setAttribute('width', String(width));
      const destination = centers[target]!;
      const origin = animate ? Number(light.getAttribute('cx') ?? centers[from]) : destination;
      const distance = Math.abs(target - from);
      const duration = navigation ? 360 + Math.abs(destination - origin) * .75 : distance === 1 ? 700 : distance < 4 ? 900 : 1000;
      const start = performance.now();
      if (animate && !navigation) {
        tabs[target]!.querySelector('.icon')?.animate?.([
          { clipPath: 'inset(0)', offset: 0.25 },
          { clipPath: 'inset(0 100% 0 0)', offset: 0.5 },
          { clipPath: 'inset(0)' },
        ], { duration, easing: 'ease-in-out' });
      }
      const draw = (now: number) => {
        const elapsed = animate ? now - start : duration + 900;
        const t = Math.min(1, elapsed / duration);
        const u = t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
        const x = origin + (destination - origin) * u;
        const age = Math.max(0, elapsed - duration);
        const lift = (navigation && t === 1) || age >= 900 ? 1 : 1 - .94 * Math.sin(Math.PI * t) + .06 * Math.sin(age / 45) * Math.exp(-age / 100);
        path.setAttribute('d', outline(width, x, lift, navigation));
        light.setAttribute('cx', String(x));
        light.setAttribute('cy', String(63 - lift * 29));
        ring.setAttribute('cx', String(destination));
        ring.setAttribute('r', String(9 + elapsed / 22));
        ring.style.opacity = navigation ? '0' : String(Math.max(0, .45 - elapsed / 1000));
        const progress = navigation ? 1 : Math.min(1, age / 900);
        sweep.setAttribute('x', String((width + 120) * progress - 90));
        sweep.style.opacity = String(.12 * Math.sin(progress * Math.PI));
        tabs.forEach((tab, i) => {
          const a = Math.max(0, 1 - Math.abs(centers[i]! - x) / 54) ** 1.5 * lift;
          tab.style.setProperty('--lift', String(a));
        });
        if (t < 1 || progress < 1) frame = requestAnimationFrame(draw);
      };
      draw(start);
    };
    layout();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(layout);
    observer?.observe(row);
    tabs.forEach(tab => observer?.observe(tab, { box: 'border-box' }));
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      // The glass unmounts on routes with no lit tab; a left-over --lift would keep that tab's icon raised with no crest.
      tabs.forEach(tab => tab.style.removeProperty('--lift'));
    };
  }, [active, count, navigation]);

  return <svg class="flow-glass" ref={svg} height="96" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={id} gradientUnits="userSpaceOnUse" r={navigation ? 72 : 190}>
        <stop stop-color="currentColor" stop-opacity={navigation ? .28 : 1} />
        <stop offset=".24" stop-color="currentColor" stop-opacity={navigation ? .18 : .48} />
        <stop offset="1" stop-color="currentColor" stop-opacity="0" />
      </radialGradient>
      <linearGradient id={id + '-shade'} x2="0" y2="1">
        <stop stop-color="var(--flow-shade)" stop-opacity="0" />
        <stop offset=".35" stop-color="var(--flow-shade)" stop-opacity=".15" />
        <stop offset=".7" stop-color="var(--flow-shade)" stop-opacity=".48" />
        <stop offset="1" stop-color="var(--flow-shade)" stop-opacity=".15" />
      </linearGradient>
      <linearGradient id={id + '-rim'} x2="0" y2="1">
        <stop stop-color="var(--flow-highlight)" /><stop offset=".36" stop-color="var(--flow-rim-top)" stop-opacity=".67" />
        <stop offset=".73" stop-color="var(--flow-rim-middle)" stop-opacity=".18" /><stop offset="1" stop-color="var(--flow-rim-bottom)" stop-opacity=".37" />
      </linearGradient>
      <linearGradient id={id + '-shine'}>
        <stop stop-color="var(--flow-highlight)" stop-opacity="0" /><stop offset=".5" stop-color="var(--flow-highlight)" />
        <stop offset="1" stop-color="var(--flow-highlight)" stop-opacity="0" />
      </linearGradient>
      <path id={id + '-bar'} />
      <clipPath id={id + '-clip'}><use href={'#' + id + '-bar'} /></clipPath>
    </defs>
    <use class="flow-base" href={'#' + id + '-bar'} fill={navigation ? 'var(--flow-nav-surface)' : 'var(--flow-tab-surface)'} />
    <use class="flow-glow" href={'#' + id + '-bar'} fill={`url(#${id})`} />
    <use class="flow-edge" href={'#' + id + '-bar'} fill={`url(#${id}-shade)`} stroke={`url(#${id}-rim)`} />
    <g clip-path={`url(#${id}-clip)`}>
      <circle cy="64" fill="none" stroke="var(--flow-highlight)" />
      <rect width="82" height="96" transform="skewX(-25)" fill={`url(#${id}-shine)`} />
    </g>
  </svg>;
}
