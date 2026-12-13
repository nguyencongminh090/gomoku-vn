/**
 * countdown.tsx — a 1 s countdown text written imperatively (0 Preact renders per second).
 * F642: the auto-queue waiting card, the "join your match" banner and the next-match auto-move.
 */
import { useEffect, useRef } from 'preact/hooks';

export const mmss = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

interface Props {
  until: number | null;
  /** Text for the time left (ms > 0). */
  text: (leftMs: number) => string;
  onEnd?: () => void;
  class?: string;
  testid?: string;
  /** A paragraph (cards) instead of inline text (banners). */
  block?: boolean;
}

export function Countdown({ until, text, onEnd, class: cls, testid, block }: Props) {
  const el = useRef<HTMLElement>(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  const fmt = useRef(text);
  fmt.current = text;
  useEffect(() => {
    const node = el.current;
    if (!node || !until) return undefined;
    const render = () => {
      const left = until - Date.now();
      if (left <= 0) { node.hidden = true; end.current?.(); return false; }
      node.textContent = fmt.current(left);
      node.hidden = false;
      return true;
    };
    if (!render()) return undefined;
    const id = setInterval(() => { if (!render()) clearInterval(id); }, 1000);
    return () => clearInterval(id);
  }, [until]);
  return block
    ? <p ref={el as any} class={cls} hidden data-testid={testid} />
    : <span ref={el as any} class={cls} hidden data-testid={testid} />;
}
