/** club-crest.tsx — one club's mark: its picture, else its tag on its colour. No stylesheet of its own: the club pages load club.css, Home sizes it itself. */
export interface ClubRef { slug: string; name: string; color?: string | null; tag?: string | null; avatarUrl?: string | null }

/** Same markup as PlatformShell.avatar(url, name, 'pav cl-crest', {color, tag}): the club's own consistency rule (consistency.md). */
export function Crest({ c, cls }: { c: ClubRef; cls?: string }) {
  const url = c.avatarUrl || null;
  const text = url ? '' : (c.tag || c.name.trim().slice(0, 2).toUpperCase());
  return (
    <span class={`pav cl-crest${cls ? ` ${cls}` : ''}${!url && c.color ? ` pav--c-${c.color}` : ''}`} aria-hidden="true" style={url ? { backgroundImage: `url("${url}")` } : undefined}>{text}</span>
  );
}
