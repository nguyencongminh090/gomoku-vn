import { t } from './i18n';
import { engine, runEngine } from './engine';
import { OTHER_TAB } from './engine-manager';

const cell = (c: { x: number; y: number }, size: number) => String.fromCharCode(65 + c.x) + (size - c.y);

/** Engine controls for one finished game (or the lab position). Only reads EngineManager's signals. */
export function EnginePanel({ gameId, boardSize, ply }: { gameId: string; boardSize: number; ply?: number }) {
  const ours = engine.gameId.value === gameId;
  const state = ours ? engine.state.value : 'idle';
  const error = ours ? engine.error.value : null;
  const stopReason = ours ? engine.stopReason.value : null;
  const r = ours ? engine.result.value : null;
  const active = ours && engine.active;
  const busy = state === 'loading' || state === 'searching';
  const evalText = r?.best?.mateIn != null
    ? `M${r.best.mateIn > 0 ? '+' : ''}${r.best.mateIn}`
    : (r?.best?.winrateBlack != null ? `${Math.round(r.best.winrateBlack * 100)}%` : null);
  return (
    <section class="v2-engine" data-testid="engine" data-state={state}>
      <div class="v2-row">
        <button type="button" class="pbtn pbtn--primary" data-testid="engine-run" disabled={busy} onClick={() => void runEngine(gameId, false, ply)}>{t('v2.analyze')}</button>
        {active && <button type="button" class="pbtn" data-testid="engine-off" onClick={() => engine.dispose('user')}>{t('v2.engine_stop')}</button>}
      </div>
      {error === OTHER_TAB || (state === 'disposed' && stopReason === 'stolen')
        ? <p role="status">{t('v2.engine_elsewhere')} <button type="button" class="pbtn" data-testid="engine-take" onClick={() => void runEngine(gameId, true, ply)}>{t('v2.engine_take')}</button></p>
        : error && <p class="v2-error" role="alert">{t('v2.engine_error', { code: error })}</p>}
      {state === 'loading' && <p role="status">{t('v2.engine_loading')}</p>}
      {state === 'searching' && <p role="status">{t('v2.engine_searching')}</p>}
      {state === 'disposed' && stopReason === 'hidden' && <p role="status">{t('v2.engine_paused')}</p>}
      {r && (
        <dl class="v2-facts" data-testid="engine-result" data-variant={r.variant} data-threads={r.threads} data-ply={r.ply}>
          {ply !== undefined && <><dt>{t('v2.engine_ply')}</dt><dd>{r.ply}</dd></>}
          <dt>{t('v2.best')}</dt><dd>{r.best?.line[0] ? cell(r.best.line[0], boardSize) : '—'}</dd>
          {r.best && r.best.line.length > 1 && <><dt>{t('v2.engine_line')}</dt><dd>{r.best.line.map((c) => cell(c, boardSize)).join(' ')}</dd></>}
          {evalText && <><dt>{t('v2.engine_eval')}</dt><dd>{evalText}</dd></>}
          <dt>{t('v2.depth')}</dt><dd>{r.best?.depth ?? '—'}</dd>
          <dt>{t('v2.threads')}</dt><dd>{r.threads} ({r.variant})</dd>
          <dt>{t('v2.speed')}</dt><dd>{r.stats?.nps ? `${Math.round(r.stats.nps / 1000)} kn/s` : '—'}</dd>
        </dl>
      )}
    </section>
  );
}
