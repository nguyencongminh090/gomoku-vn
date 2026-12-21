import { Avatar } from './ui';

export function RankAvatar({ player, small = true, cls }: {
  player: { avatarUrl: string | null; displayName: string; frameTier?: number };
  small?: boolean;
  cls?: string;
}) {
  return <Avatar url={player.avatarUrl} name={player.displayName} frameTier={player.frameTier} small={small} cls={cls} />;
}
