import { Avatar } from './ui';
import './rank-avatar.css';

const leaderboardTiers = [1, 10, 100, 500];
const ringTiers = [1, 2, 3, 10, 100];

export function RankAvatar({ player: p, small = true, cls = '', leaderboard = false }: {
  player: { avatarUrl: string | null; displayName: string; rank: number | null; provisional: boolean };
  leaderboard?: boolean;
  small?: boolean;
  cls?: string;
}) {
  const rank = p.rank;
  const tiers = leaderboard ? leaderboardTiers : ringTiers;
  const tier = !p.provisional && rank !== null && Number.isInteger(rank) && rank > 0
    ? tiers.find(limit => rank <= limit) : undefined;
  const style = leaderboard ? 'rk-frame' : 'rank-frame';
  const frame = tier ? `${style} ${style}--${tier}` : '';
  return <Avatar url={p.avatarUrl} name={p.displayName} small={small} cls={[cls, frame].filter(Boolean).join(' ')} />;
}
