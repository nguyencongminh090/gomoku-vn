/** The component kit: one markup per role (class contract with the shared CSS) + the behaviours screens rely on. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Badge, Button, Chip, DialogButton, EmptyState, Field, IconButton, Modal, Notice, Row, SelectField, Stat, Switch, Tabs, Tag, TextField, Tile, ToggleRow } from '../src/kit';
import { KitGallery } from '../src/pages/kit-gallery';

const host = () => document.getElementById('app')!;
const show = (v: preact.VNode) => render(v, host());
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; });
afterEach(() => render(null, host()));

test('Button: variant/size/icon/loading map to the shared classes; loading disables and sets aria-busy', () => {
  show(<Button variant="primary" small icon="check" loading data-testid="b">Save</Button>);
  const b = host().querySelector('button')!;
  expect(b.className).toBe('pbtn pbtn--primary pbtn--sm is-loading');
  expect(b.disabled).toBe(true);
  expect(b.getAttribute('aria-busy')).toBe('true');
  expect(b.type).toBe('button');
  expect(b.textContent).toBe('Save');
  expect(b.querySelector('use')!.getAttribute('href')).toContain('#ph-regular-check');
});

test('Button: default variant adds no modifier; `to` renders a link; submit type passes through; click fires', () => {
  const onClick = vi.fn();
  show(<><Button onClick={onClick}>A</Button><Button to="/login" variant="ghost">B</Button><Button type="submit">C</Button></>);
  const [a, link, c] = [...host().querySelectorAll('.pbtn')] as HTMLElement[];
  expect(a!.className).toBe('pbtn');
  (a as HTMLButtonElement).click();
  expect(onClick).toHaveBeenCalledOnce();
  expect(link!.tagName).toBe('A');
  expect(link!.className).toBe('pbtn pbtn--ghost');
  expect((c as HTMLButtonElement).type).toBe('submit');
});

test('IconButton: label is the accessible name and the tooltip', () => {
  show(<IconButton icon="trash" label="Delete" />);
  const b = host().querySelector('button')!;
  expect(b.getAttribute('aria-label')).toBe('Delete');
  expect(b.title).toBe('Delete');
  expect(b.className).toBe('pbtn pbtn--ghost pbtn--icon');
});

test('Chip toggles with aria-pressed; Tag tones; Badge; Stat; Notice hides when empty and alerts on error', () => {
  const on = vi.fn();
  show(<><Chip active={false} onToggle={on}>All</Chip><Tag>n</Tag><Tag tone="error">e</Tag><Badge icon="user">3</Badge><Stat label="Wins" value={7} note="n" /><Notice /><Notice tone="error">bad</Notice></>);
  const chip = host().querySelector<HTMLButtonElement>('.pchip')!;
  expect(chip.getAttribute('aria-pressed')).toBe('false');
  chip.click();
  expect(on).toHaveBeenCalledWith(true);
  expect([...host().querySelectorAll('.ui-tag')].map((x) => x.className)).toEqual(['ui-tag', 'ui-tag ui-tag--error']);
  expect(host().querySelector('.pbadge svg')).not.toBeNull();
  expect(host().querySelector('.pcard b')!.textContent).toBe('7');
  expect(host().querySelectorAll('.pnote')).toHaveLength(1);
  expect(host().querySelector('.pnote--error')!.getAttribute('role')).toBe('alert');
});

test('Tile + Row + EmptyState markup', () => {
  show(<Tile icon="gear" title="T" span="wide"><Row icon="user" label="L" hint="H"><b>x</b></Row><EmptyState title="Nothing" hint="Try" /></Tile>);
  expect(host().querySelector('section.ptile.ptile--wide .ptile__h')!.textContent).toBe('T');
  expect(host().querySelector('.psrow .psrow__t span')!.textContent).toBe('L');
  expect(host().querySelector('.psrow small')!.textContent).toBe('H');
  expect(host().textContent).toContain('Nothing');
});

test('Switch reports the new value and is named by its label', () => {
  const on = vi.fn();
  show(<Switch label="Sound" checked={false} onChange={on} />);
  const i = host().querySelector('input')!;
  expect(i.getAttribute('aria-label')).toBe('Sound');
  i.click();
  expect(on).toHaveBeenCalledWith(true);
});

test('Field wires label, hint and error to the control; the error wins over the hint', () => {
  const v = vi.fn();
  show(<><TextField label="Name" hint="Public" value="a" onValue={v} /><TextField label="Mail" hint="h" error="Invalid" value="" onValue={v} /></>);
  const [n, m] = [...host().querySelectorAll('input')] as HTMLInputElement[];
  expect(host().querySelector<HTMLLabelElement>(`label[for="${n!.id}"]`)!.textContent).toBe('Name');
  expect(document.getElementById(n!.getAttribute('aria-describedby')!)!.textContent).toBe('Public');
  expect(n!.hasAttribute('aria-invalid')).toBe(false);
  expect(m!.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(m!.getAttribute('aria-describedby')!)!.textContent).toBe('Invalid');
  expect(n!.id).not.toBe(m!.id);
  n!.value = 'ab';
  n!.dispatchEvent(new Event('input', { bubbles: true }));
  expect(v).toHaveBeenCalledWith('ab');
});

test('SelectField lists options and reports the pick; Field works with any control', () => {
  const v = vi.fn();
  show(<><SelectField label="Fmt" value="a" onValue={v} options={[['a', 'A'], ['b', 'B']]} /><Field label="X">{(p) => <output {...p} />}</Field></>);
  const s = host().querySelector('select')!;
  expect(s.options).toHaveLength(2);
  s.value = 'b';
  s.dispatchEvent(new Event('change', { bubbles: true }));
  expect(v).toHaveBeenCalledWith('b');
});

test('Tabs: tablist roles, selection, roving tabindex, arrow keys wrap', () => {
  const pick = vi.fn();
  const tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }];
  show(<Tabs tabs={tabs} active="a" onPick={pick} label="Sections" />);
  const t = [...host().querySelectorAll<HTMLElement>('[role=tab]')];
  expect(host().querySelector('[role=tablist]')!.getAttribute('aria-label')).toBe('Sections');
  expect(t.map((x) => x.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
  expect(t.map((x) => x.tabIndex)).toEqual([0, -1, -1]);
  t[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  expect(pick).toHaveBeenLastCalledWith('c');
  t[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(pick).toHaveBeenLastCalledWith('b');
  t[1]!.click();
  expect(pick).toHaveBeenLastCalledWith('b');
});

test('Modal: dialog roles, focus goes in then back, Escape / scrim / X close, clicks inside do not', async () => {
  const opener = document.createElement('button');
  document.body.append(opener);
  opener.focus();
  const onClose = vi.fn();
  show(<Modal title="Hello" closeLabel="Close" onClose={onClose} actions={<Button variant="primary">OK</Button>}><input id="in" /></Modal>);
  const ov = host().querySelector<HTMLElement>('.modal-overlay')!;
  expect(ov.getAttribute('role')).toBe('dialog');
  expect(ov.getAttribute('aria-modal')).toBe('true');
  expect(document.getElementById(ov.getAttribute('aria-labelledby')!)!.textContent).toBe('Hello');
  await vi.waitFor(() => expect(document.activeElement!.id).toBe('in'));
  host().querySelector<HTMLElement>('.modal__body')!.click();
  expect(onClose).not.toHaveBeenCalled();
  ov.click();
  expect(onClose).toHaveBeenCalledTimes(1);
  host().querySelector<HTMLElement>('.modal__close')!.click();
  expect(onClose).toHaveBeenCalledTimes(2);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(onClose).toHaveBeenCalledTimes(3);
  render(null, host());
  await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(onClose).toHaveBeenCalledTimes(3); // listener removed on unmount
});

test('DialogButton keeps the modal skin: kind picks the class, submit type passes through', () => {
  show(<><DialogButton kind="cancel">A</DialogButton><DialogButton type="submit">B</DialogButton><DialogButton kind="danger" disabled>C</DialogButton></>);
  const b = [...host().querySelectorAll('button')];
  expect(b.map((x) => x.className)).toEqual(['btn btn-cancel', 'btn btn-confirm', 'btn btn-danger']);
  expect([b[0]!.type, b[1]!.type, b[2]!.disabled]).toEqual(['button', 'submit', true]);
});

test('Modal with onSubmit is a form: submit calls back once, ids/classes land where CSS and tests look', () => {
  const onSubmit = vi.fn();
  show(<Modal id="m" testid="t" class="x" overlayClass="o" bodyClass="b" title="T" closeLabel="C" onClose={() => {}} onSubmit={onSubmit}>body</Modal>);
  const ov = host().querySelector('.modal-overlay')!;
  expect([ov.id, ov.getAttribute('data-testid'), ov.classList.contains('o')]).toEqual(['m', 't', true]);
  const f = ov.querySelector('form.modal.x')!;
  expect(host().querySelector('.modal__body.b')!.textContent).toBe('body');
  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(onSubmit).toHaveBeenCalledOnce();
});

test('Modal leaves focus alone when the content already took it', async () => {
  const Inner = () => <><input id="a" /><button id="b" ref={(el) => el?.focus()}>b</button></>;
  show(<Modal title="T" closeLabel="C" onClose={() => {}}><Inner /></Modal>);
  await new Promise((r) => setTimeout(r, 30));
  expect(document.activeElement!.id).toBe('b');
});

test('Button variants map to the shared classes (mtbtn / tm4-btn parity); children render unwrapped without `icon`', () => {
  show(<>
    <Button variant="quiet" small>q</Button><Button variant="soft-danger">d</Button><Button variant="outline" large>o</Button>
    <Button variant="outline-danger">od</Button><Button iconOnly aria-label="x"><span id="kid" /></Button><Button aria-busy="true" aria-disabled="true">b</Button>
  </>);
  const cls = [...host().querySelectorAll('button')].map((x) => x.className);
  expect(cls).toEqual(['pbtn pbtn--quiet pbtn--sm', 'pbtn pbtn--danger-soft', 'pbtn pbtn--outline pbtn--lg', 'pbtn pbtn--outline pbtn--outline-danger', 'pbtn pbtn--icon', 'pbtn']);
  expect(document.getElementById('kid')!.parentElement!.tagName).toBe('BUTTON');
  const last = host().querySelectorAll('button')[5]!;
  expect([last.getAttribute('aria-busy'), last.getAttribute('aria-disabled')]).toEqual(['true', 'true']);
});

test('Field skin="setting" keeps the lobby markup: row, label, .timer-input / .setting-select, hint ids, dim', () => {
  const v = vi.fn();
  show(<>
    <TextField skin="setting" label="Name" controlId="nm" rowId="nm-row" value="a" onValue={v} />
    <TextField skin="setting" label="Time" controlId="tm" type="number" unit="s" min={5} value="60" onValue={v} dim />
    <SelectField skin="setting" label="Mode" controlId="md" name="mode" value="a" onValue={v} hintId="md-hint" hint="Explained" hintHidden
      after={<p id="aft">x</p>} options={[['a', 'A'], ['b', 'B', true]]} />
  </>);
  const rows = [...host().querySelectorAll('.setting-row')] as HTMLElement[];
  expect(rows).toHaveLength(3);
  expect(rows[0]!.id).toBe('nm-row');
  expect(rows[0]!.querySelector('label.setting-label')!.getAttribute('for')).toBe('nm');
  expect(rows[0]!.querySelector('.timer-input.timer-input--block > input#nm')).not.toBeNull();
  expect(rows[1]!.style.opacity).toBe('0.45');
  expect(rows[1]!.querySelector('.timer-input:not(.timer-input--block) .unit')!.textContent).toBe('s');
  expect(rows[1]!.querySelector<HTMLInputElement>('input#tm')!.min).toBe('5');
  const sel = rows[2]!.querySelector<HTMLSelectElement>('select.setting-select#md')!;
  expect(sel.name).toBe('mode');
  expect(sel.getAttribute('aria-describedby')).toBe('md-hint');
  expect(sel.options[1]!.disabled).toBe(true);
  expect(rows[2]!.querySelector<HTMLElement>('p.setting-hint#md-hint')!.hidden).toBe(true);
  expect(rows[2]!.querySelector('#aft')).not.toBeNull();
  sel.value = 'b';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  expect(v).toHaveBeenCalledWith('b');
});

test('DialogButton with `to` is an in-app link on the same skin', () => {
  show(<DialogButton to="/tournaments" data-testid="go">Back</DialogButton>);
  const a = host().querySelector('a')!;
  expect(a.className).toBe('btn btn-confirm');
  expect(a.getAttribute('href')).toContain('/tournaments');
  expect(a.getAttribute('data-testid')).toBe('go');
});

test('TextField onCommit fires on the native change only; SelectField passes data-testid', () => {
  const onCommit = vi.fn(); const onValue = vi.fn();
  show(<><TextField skin="setting" type="number" label="T" value="30" onCommit={onCommit} data-testid="n" />
    <SelectField skin="setting" label="S" value="a" onValue={onValue} options={[['a', 'A'], ['b', 'B']]} data-testid="s" /></>);
  const n = host().querySelector<HTMLInputElement>('[data-testid=n]')!;
  n.value = '45'; n.dispatchEvent(new Event('input', { bubbles: true }));
  expect(onCommit).not.toHaveBeenCalled();
  n.dispatchEvent(new Event('change', { bubbles: true }));
  expect(onCommit).toHaveBeenCalledWith('45');
  const s = host().querySelector<HTMLSelectElement>('select[data-testid=s]')!;
  s.value = 'b'; s.dispatchEvent(new Event('change', { bubbles: true }));
  expect(onValue).toHaveBeenCalledWith('b');
});

test('ToggleRow: label + switch on .toggle-row, id lands on the input, disabled dims and blocks, change reports the boolean', () => {
  const onChange = vi.fn();
  show(<><ToggleRow id="w" label="Wall" checked={false} onChange={onChange} /><ToggleRow id="p" label="Portal" checked disabled onChange={onChange} /></>);
  const rows = [...host().querySelectorAll<HTMLElement>('.toggle-row')];
  expect(rows[0]!.querySelector('.toggle-name')!.textContent).toBe('Wall');
  const w = host().querySelector<HTMLInputElement>('input#w[role=switch]')!;
  w.checked = true; w.dispatchEvent(new Event('change', { bubbles: true }));
  expect(onChange).toHaveBeenCalledWith(true);
  expect(rows[1]!.style.opacity).toBe('0.45');
  expect(host().querySelector<HTMLInputElement>('input#p')!.disabled).toBe(true);
});

test('Glass tabs keep names and settle on the selected icon with reduced motion, falling back for text-only tabs', () => {
  const tabs = [{ id: 'a', label: 'First', icon: 'ranking' }, { id: 'b', label: 'Next', icon: 'bell' }];
  const pick = vi.fn();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  try {
    show(<Tabs glass tabs={tabs} active="b" onPick={pick} label="Sections" />);
    expect(host().querySelector('.flow-glass')?.getAttribute('aria-hidden')).toBe('true');
    const selected = host().querySelector<HTMLElement>('[aria-selected=true]')!;
    expect(selected.textContent).toBe('Next');
    expect(selected.style.getPropertyValue('--lift')).toBe('1');
    selected.click();
    expect(pick).toHaveBeenCalledWith('b');
    show(<Tabs glass tabs={[...tabs, { id: 'c', label: 'More' }]} active="c" onPick={pick} label="Sections" />);
    expect(host().querySelector('.flow-glass')).toBeNull();
    expect(host().querySelector('[aria-selected=true]')?.textContent).toBe('More');
  } finally {
    vi.unstubAllGlobals();
  }
});

test('Button magnetic adds the full-width class; href renders a plain external <a> with the same classes', () => {
  show(<><Button magnetic variant="primary" id="m1">Go</Button><Button magnetic variant="outline" href="/api/auth/google" id="m2" data-testid="g">G</Button></>);
  const m1 = document.getElementById('m1')!;
  expect(m1.className).toBe('pbtn pbtn--primary pbtn--magnetic');
  const m2 = document.getElementById('m2') as HTMLAnchorElement;
  expect(m2.tagName).toBe('A');
  expect(m2.getAttribute('href')).toBe('/api/auth/google');
  expect(m2.className).toBe('pbtn pbtn--outline pbtn--magnetic');
  expect(m2.getAttribute('data-testid')).toBe('g');
});

test('Modal wraps Tab in both directions, excluding hidden and disabled actions', async () => {
  show(<Modal title="Test" closeLabel="Close" onClose={() => {}} actions={<>
    <Button id="last">Last</Button><Button disabled>Disabled</Button><Button hidden>Hidden</Button>
  </>}><input /></Modal>);
  const close = host().querySelector<HTMLButtonElement>('.modal__close')!;
  const last = document.getElementById('last')!;
  await vi.waitFor(() => expect(document.activeElement).toBe(host().querySelector('input')));
  const tab = (shiftKey: boolean) => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true }));
  expect(tab(false)).toBe(true);
  last.focus();
  expect(tab(false)).toBe(false);
  expect(document.activeElement).toBe(close);
  expect(tab(true)).toBe(false);
  expect(document.activeElement).toBe(last);
});

test('Lab uses separate outlined choices for placement and piece style', async () => {
  show(<KitGallery />);
  const buttons = host().querySelectorAll<HTMLButtonElement>('.seg-outlined[aria-label="Đặt quân"] button');
  expect(buttons).toHaveLength(2);
  const styles = host().querySelectorAll<HTMLButtonElement>('.seg-outlined[aria-label="Kiểu quân"] button');
  expect(styles).toHaveLength(3);
  styles.item(2).click();
  await vi.waitFor(() => expect(styles.item(2).getAttribute('aria-pressed')).toBe('true'));
  expect(buttons.item(0).getAttribute('aria-pressed')).toBe('true');
  buttons.item(1).click();
  await vi.waitFor(() => expect(buttons.item(1).getAttribute('aria-pressed')).toBe('true'));
  expect(buttons.item(0).getAttribute('aria-pressed')).toBe('false');
});

test('Lab shows both tab styles, grouped stats, distinct notices and a recoverable email field', async () => {
  show(<KitGallery />);
  const root = host();
  expect(root.querySelectorAll('.ptabs')).toHaveLength(2);
  expect(root.querySelectorAll('.ptabs--glass .ptab span')).toHaveLength(5);
  expect(root.querySelectorAll('.pcards .pcard')).toHaveLength(2);
  expect(root.querySelector('.pbadge--count')?.textContent).toBe('12');
  expect(root.querySelectorAll('.pnotice > svg')).toHaveLength(4);
  const input = root.querySelector<HTMLInputElement>('input[type=email]')!;
  expect(input.autocomplete).toBe('email');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  input.value = 'player@example.com';
  input.dispatchEvent(new Event('input'));
  await vi.waitFor(() => expect(input.hasAttribute('aria-invalid')).toBe(false));
  expect(input.hasAttribute('aria-describedby')).toBe(false);
  root.querySelector<HTMLButtonElement>('.pnotice[role=alert] button')!.click();
  await vi.waitFor(() => expect(root.querySelector('.pnotice[role=alert]')).toBeNull());
  expect(root.querySelectorAll('.pnotice--success')).toHaveLength(2);
});
