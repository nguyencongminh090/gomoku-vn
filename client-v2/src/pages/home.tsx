import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { navigate, roomPath } from '../router';
import { createRoom } from '../room-store';

/** Plain 10-minute game: openings and special boards are not in the prototype. */
const SETTINGS = { ruleWall: false, rulePortal: false, timerMode: 'per_game', timerSeconds: 600 };

export function Home() {
  const [code, setCode] = useState('');
  return (
    <main class="papp v2-home">
      <h1>Play3CR v2</h1>
      <div class="v2-row">
        <button type="button" class="pbtn pbtn--primary" data-testid="create" onClick={() => createRoom({ ...SETTINGS, ranked: false })}>{t('v2.create')}</button>
        <button type="button" class="pbtn" data-testid="create-rated" onClick={() => createRoom({ ...SETTINGS, ranked: true })}>{t('v2.create_rated')}</button>
      </div>
      <form class="v2-row" onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate(roomPath(code.trim())); }}>
        <label class="psearch"><input value={code} onInput={(e) => setCode(e.currentTarget.value)} placeholder={t('v2.room_code')} aria-label={t('v2.room_code')} /></label>
        <button type="submit" class="pbtn">{t('v2.join')}</button>
      </form>
    </main>
  );
}
