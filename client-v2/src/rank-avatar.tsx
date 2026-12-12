import { Avatar } from './ui';
import './rank-avatar.css';

export function RankAvatar({ player: p, small = true, cls = '' }: {
  player: { avatarUrl: string | null; displayName: string; rank: number | null; provisional: boolean };
  small?: boolean;
  cls?: string;
}) {
  const tier = !p.rank || p.provisional ? null : p.rank <= 3 ? p.rank : p.rank <= 10 ? 10 : p.rank <= 100 ? 100 : null;
  return <Avatar url={p.avatarUrl} name={p.displayName} small={small} cls={[cls, tier ? `rank-frame rank-frame--${tier}` : ''].filter(Boolean).join(' ')} />;
}
