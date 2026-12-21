/** dm-open.ts — open the shell's DM drawer for someone known by username (profile page): the history route returns their id. */
import { openDm } from './shell-store';

export async function openDmByUsername(username: string, info: { displayName?: string; frameTier?: number; avatarUrl?: string | null } = {}): Promise<boolean> {
  try {
    const res = await fetch(`/api/dm/${encodeURIComponent(username)}`, { credentials: 'same-origin' });
    if (!res.ok) return false;
    const d = await res.json() as { with?: { userId?: string; username?: string; displayName?: string; frameTier?: number; avatarUrl?: string | null } };
    if (!d.with?.userId) return false;
    await openDm(d.with.userId, { displayName: d.with.displayName ?? info.displayName, username, frameTier: d.with.frameTier, avatarUrl: d.with.avatarUrl ?? info.avatarUrl });
    return true;
  } catch { return false; }
}
