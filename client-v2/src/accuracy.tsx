import { useEffect, useRef, useState } from 'preact/hooks';
import { lang } from './i18n';
import { engine } from './engine';
import { me } from './socket';
import type { Reading, Selection } from './engine-manager';
import { scoreAccuracy, version, budgets, type Gap } from './accuracy-score';
import { Button } from './ui';

type Result = Selection & { readings: Reading[]; seconds: number; version?: string };
const presets = ['fast', 'medium', 'high'] as const;
const percent = (v: number | null) => v == null ? '—' : v.toFixed(1) + '%';

function Graph({ title, values }: { title: string; values: (number | null)[] }) {
  const step = 292 / Math.max(1, values.length - 1);
  return <>
    <strong>{title}</strong>
    <svg viewBox="0 0 300 88" role="img" aria-label={title}>
      <path d="M0 44H300" stroke="currentColor" stroke-dasharray="3 4" opacity=".4" />
      {values.map((v, i) => {
        const x = 4 + i * step;
        const prev = values[i - 1];
        if (v === null) return <path key={i} d={`M${x} 80v6`} stroke="currentColor"><title>#{i + 1} · —</title></path>;
        return <g key={i}>
          {prev != null && <line x1={x - step} y1={84 - prev * .8} x2={x} y2={84 - v * .8} stroke="currentColor" stroke-width="2" />}
          <circle cx={x} cy={84 - v * .8} r="3" fill="currentColor"><title>#{i + 1} · {percent(v)}</title></circle>
        </g>;
      })}
    </svg>
  </>;
}

function restore(key: string, count: number, replayId: string): Result | null {
  try {
    const r = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!replayId || r?.version !== version || !presets.includes(r.preset) || !['nodes', 'time'].includes(r.mode)
        || !Array.isArray(r.readings) || r.readings.length !== count
        || !r.readings.every((v: Reading, i: number) => v?.replayId === replayId && v.ply === i && v.total === count
          && (v.winrateBlack === null || (Number.isFinite(v.winrateBlack) && v.winrateBlack >= 0 && v.winrateBlack <= 1)))) return null;
    return r;
  } catch { return null; }
}

export function Accuracy({ account, gameId, source, count, black, white, replayId, provisional }: { replayId: string; provisional?: boolean; black: string; white: string; account: string; gameId: string; source?: string; count: number }) {
  const key = 'gvn_accuracy_v2:' + JSON.stringify([account, source, gameId]);
  const [result, save] = useState(() => restore(key, count, replayId));
  const [mode, setMode] = useState<Selection['mode']>(result?.mode ?? 'time');
  const [preset, setPreset] = useState<Selection['preset']>(result?.preset ?? 'fast');
  const [progress, update] = useState<number | null>(null);
  const [message, notify] = useState('');
  const generation = useRef(0);
  const vi = lang.value === 'vi';
  const busy = progress !== null && engine.active;
  const stopped = vi ? 'Đã dừng' : 'Stopped';
  const title = vi ? 'Kiểm tra độ chính xác' : 'Accuracy Check';
  const names = vi ? ['Nhanh', 'Vừa', 'Cao'] : ['Fast', 'Medium', 'High'];
  const label = (m: Selection['mode'], p: Selection['preset']) => {
    const i = presets.indexOf(p);
    const cap = m === 'time' ? budgets[p].time / 1000 + ' s' : budgets[p].nodes / 1000000 + (vi ? 'M nút' : 'M nodes');
    return names[i] + ' · ' + cap;
  };
  const stop = () => {
    generation.current++;
    if (engine.targetGameId === gameId) engine.dispose('user');
  };
  useEffect(() => stop, []);
  async function run() {
    const id = ++generation.current;
    notify('');
    update(0);
    const started = performance.now();
    const readings = await engine.checkGame(gameId, { mode, preset, source }, update);
    if (id !== generation.current || me.value?.userId !== account || me.value.isGuest) return;
    update(null);
    if (!readings || readings.length !== count || !replayId || readings.some(r => r.replayId !== replayId)) {
      notify(engine.error.value ?? stopped);
      return;
    }
    const completed = { version, readings, mode, preset, seconds: Math.round((performance.now() - started) / 1000) };
    save(completed);
    try { localStorage.setItem(key, JSON.stringify(completed)); }
    catch { notify(vi ? 'Không lưu được trên thiết bị' : 'Could not save on this device'); }
  }
  const graph = vi ? 'Tỉ lệ thắng của Đen trước mỗi nước' : 'Black win rate before each move';
  const scored = result?.version === version && result.readings.every(r => r.evidence) ? scoreAccuracy(result) : null;
  const rates = scored ? scored.roots.map(r => r.value) : result?.readings.map(r => r.winrateBlack) ?? [];
  const missing = rates.filter(v => v === null).length;
  const early = scored?.roots.filter(r => r.early).length
    ?? result?.readings.filter(r => ['mate', 'singular', 'trivial'].includes(r.stats?.reason ?? '')).length;
  const unknown = result?.readings.filter(r => !r.evidence?.skipped && (!r.stats?.reason || r.stats.reason === 'other')).length;
  const colors = { BLACK: vi ? 'Đen' : 'Black', WHITE: vi ? 'Trắng' : 'White' };
  const accuracy = vi ? 'Độ chính xác' : 'Accuracy';
  const reasons: Record<Gap, string> = vi ? {
    evidence: 'Thiếu dữ liệu ván', wall: 'Bỏ qua khai cuộc tường', forced: 'Chỉ có một lựa chọn',
    successor: 'Chưa phân tích sau nước cuối', stop: 'Lý do dừng không hợp lệ', watchdog: 'Quá thời gian',
    counters: 'Thiếu hoặc sai bộ đếm', pv: 'Thiếu đánh giá', external: 'Dừng từ bên ngoài',
  } : {
    evidence: 'Unverified replay', wall: 'Wall opening skipped', forced: 'Only legal choice',
    successor: 'Final position unsearched', stop: 'Unknown or mismatched stop', watchdog: 'Node watchdog',
    counters: 'Missing or inconsistent counters', pv: 'Missing evaluation', external: 'External stop',
  };
  return <details class="rp-accuracy" data-testid="accuracy">
    <summary>{title}</summary>
    <div class="accuracy-controls">
      <select aria-label={vi ? 'Giới hạn' : 'Budget'} disabled={busy} value={mode}
        onChange={e => setMode(e.currentTarget.value as Selection['mode'])}>
        <option value="time">{vi ? 'Thời gian' : 'Time'}</option>
        <option value="nodes">{vi ? 'Số nút' : 'Nodes'}</option>
      </select>
      <select aria-label={vi ? 'Mỗi nước' : 'Per move'} disabled={busy} value={preset}
        onChange={e => setPreset(e.currentTarget.value as Selection['preset'])}>
        {presets.map(p => <option key={p} value={p}>{label(mode, p)}</option>)}
      </select>
      {busy ? <Button onClick={() => { stop(); update(null); notify(stopped); }}>{vi ? 'Hủy' : 'Cancel'}</Button>
        : <Button variant="primary" onClick={() => void run()}>{vi ? 'Chạy' : 'Run'}</Button>}
    </div>
    <small role="status">{busy ? progress + ' / ' + count : message || (progress !== null ? stopped : (vi ? 'Giới hạn cho mỗi nước' : 'Budget per move'))}</small>
    {result && <div class="accuracy-result">
      {scored ? <>
        <strong>{accuracy} · {version}</strong>
        {(['BLACK', 'WHITE'] as const).map(seat => {
          const p = scored.players[seat];
          return <div key={seat} class="accuracy-player">
            <b>{colors[seat]} · {seat === 'BLACK' ? black : white}</b>
            <span>{p.mean == null ? (vi ? 'Không có điểm' : 'Unavailable') : percent(p.mean)}
              {p.assessed > 0 && p.assessed < p.eligible && (vi ? ' trên các nước đã đánh giá' : ' on assessed moves')}
              {' · '}{p.assessed}/{p.eligible}</span>
            {p.eligible > p.assessed && <small>{vi ? 'Khoảng' : 'Range'} {percent(p.low)}–{percent(p.high)}</small>}
          </div>;
        })}
        {!!scored.ambiguous && <small>{vi ? 'Không rõ người đi' : 'Unknown player'} · {scored.ambiguous}</small>}
      </> : <small>{vi ? 'Kết quả cũ chưa tính điểm' : 'Legacy result · unscored'}</small>}
      <Graph title={graph} values={rates.map(v => v === null ? null : 100 * v)} />
      {scored && <Graph title={accuracy} values={scored.moves.map(m => m.score)} />}
      <small>{label(result.mode, result.preset)} · {vi ? 'Tổng' : 'Total'} {result.seconds} s · Rapfi {result.readings[0]?.build} ({result.readings[0]?.variant})</small>
      {!!missing && <small>{vi ? 'Không có ước tính' : 'No estimate'} · {missing}/{count}</small>}
      {!!early && <small>{vi ? 'Dừng sớm' : 'Stopped early'} · {early}/{count}</small>}
      {!!unknown && <small>{vi ? 'Chưa xác nhận đủ giới hạn' : 'Budget unconfirmed'} · {unknown}/{count}</small>}
      {scored && <table>
        <thead><tr><th>#</th><th>{vi ? 'Quân' : 'Stone'}</th><th>{vi ? 'Người đặt' : 'Placed by'}</th><th>{accuracy}</th></tr></thead>
        <tbody>{scored.moves.map((m, i) => <tr key={i}>
          <td>{i + 1}</td><td>{m.color ? colors[m.color] : '—'}</td>
          <td>{m.actor ? <>{colors[m.actor]} · {m.actor === 'BLACK' ? black : white}
            {provisional && (vi ? ' (tạm thời)' : ' (provisional)')}</> : (vi ? 'Không rõ người đi' : 'Unknown player')}
            {m.beforeAssignment && <small> · {vi ? 'Trước khi chia màu, không tính điểm cá nhân' : 'Before assignment, excluded from player score'}</small>}
          </td>
          <td>{m.gaps.length ? m.gaps.map(g => reasons[g]).join(' · ') : percent(m.score)}
            {m.score !== null && m.early && <small> · {vi ? 'Dừng sớm' : 'Early stop'}</small>}
          </td>
        </tr>)}</tbody>
      </table>}
    </div>}
    <small class="accuracy-legal">
      <span>{vi ? 'Bản quyền © các tác giả Rapfi và Play3CR' : 'Copyright © Rapfi developers and Play3CR'}</span>
      <span>{vi ? 'Phần mềm tự do, không kèm bảo hành. Bạn được phân phối lại theo ' : 'Free software with no warranty. You may redistribute it under the '}
        <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noopener">GNU GPL v3</a></span>
      <a href="/source/accuracy/" target="_blank" rel="noopener">{vi ? 'Tải mã nguồn' : 'Get the source code'}</a>
    </small>
  </details>;
}
