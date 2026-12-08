import { t } from './i18n';
import { engine, runEngine } from './engine';
import { OTHER_TAB } from './engine-manager';

const cell = (c: { x: number; y: number }, size: number) => String.fromCharCode(65 + c.x) + (size - c.y);

/** Engine controls for one finished game (or the lab position). Only reads EngineManager's signals. */
export function EnginePanel({ gameId, boardSize }: { gameId: string; boardSize: number }) {
  const ours = engine.gameId.value === gameId;
  const state = ours ? engine.state.value : 'idle';
  const error = ours ? engine.error.value : null;
  const stopReason = ours ? engine.stopReason.value : null;
  const r = ours ? engine.result.value : null;
  const active = ours && engine.active;
  const busy = state === 'loading' || state === 'searching';
  return (
    <section class="v2-engine" data-testid="engine" data-state={state}>
      <div class="v2-row">
        <button type="button" class="pbtn pbtn--primary" data-testid="engine-run" disabled={busy} onClick={() => void runEngine(gameId)}>{t('v2.analyze')}</button>
        {active && <button type="button" class="pbtn" data-testid="engine-off" onClick={() => engine.dispose('user')}>{t('v2.engine_stop')}</button>}
      </div>
      {error === OTHER_TAB || (state === 'disposed' && stopReason === 'stolen')
        ? <p role="status">{t('v2.engine_elsewhere')} <button type="button" class="pbtn" data-testid="engine-take" onClick={() => void runEngine(gameId, true)}>{t('v2.engine_take')}</button></p>
        : error && <p class="v2-error" role="alert">{t('v2.engine_error', { code: error })}</p>}
      {state === 'loading' && <p role="status">{t('v2.engine_loading')}</p>}
      {state === 'searching' && <p role="status">{t('v2.engine_searching')}</p>}
      {state === 'disposed' && stopReason === 'hidden' && <p role="status">{t('v2.engine_paused')}</p>}
      {r && (
        <dl class="v2-facts" data-testid="engine-result" data-variant={r.variant} data-threads={r.threads}>
          <dt>{t('v2.best')}</dt><dd>{r.best?.line[0] ? cell(r.best.line[0], boardSize) : '—'}</dd>
          <dt>{t('v2.depth')}</dt><dd>{r.best?.depth ?? '—'}</dd>
          <dt>{t('v2.threads')}</dt><dd>{r.threads} ({r.variant})</dd>
          <dt>{t('v2.speed')}</dt><dd>{r.stats?.nps ? `${Math.round(r.stats.nps / 1000)} kn/s` : '—'}</dd>
        </dl>
      )}
    </section>
  );
}
