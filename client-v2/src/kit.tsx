/**
 * kit.tsx — the v2 component kit. One typed component per UI role; each emits the markup of the shared CSS
 * (components.css / platform.css) and nothing else, so screens stop inventing classes (pbtn / mtbtn / tm4-btn …).
 * Rules: no new CSS here; a variant is a prop, not a class string; labels come from the caller (i18n stays outside).
 * Re-exported by ui.tsx. Gallery: pages/kit-gallery.tsx (on /lab).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { FlowGlass } from './flow-glass';
import { Icon, Link } from './ui-base';

const cx = (...p: Array<string | false | null | undefined>) => p.filter(Boolean).join(' ');
const ph = (name: string) => <Icon name={`ph-regular-${name}`} />;

// ── Button ──────────────────────────────────────────────────────────────────

/** default = brand tonal pill; primary = brand fill; quiet = neutral tonal; ghost = no fill; outline = 1.5px ring;
 *  danger = solid red; soft-danger = tonal red; outline-danger = ring + red text. */
export type ButtonVariant = 'default' | 'primary' | 'quiet' | 'ghost' | 'outline' | 'danger' | 'soft-danger' | 'outline-danger';
const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: '', primary: 'pbtn--primary', quiet: 'pbtn--quiet', ghost: 'pbtn--ghost', outline: 'pbtn--outline', danger: 'pbtn--danger',
  'soft-danger': 'pbtn--danger-soft', 'outline-danger': 'pbtn--outline pbtn--outline-danger',
};
type PassThrough = { id?: string; hidden?: boolean; title?: string; disabled?: boolean; onClick?: (e: MouseEvent) => void; [k: `aria-${string}`]: string | boolean | undefined; [k: `data-${string}`]: string | undefined };
interface ButtonBase extends PassThrough { variant?: ButtonVariant; magnetic?: boolean; small?: boolean; large?: boolean; iconOnly?: boolean; icon?: string; loading?: boolean; class?: string; children?: ComponentChildren }
type ButtonProps = ButtonBase & { type?: 'button' | 'submit' | 'reset'; to?: undefined };
type ButtonLinkProps = ButtonBase & { to: string };
type ButtonHrefProps = ButtonBase & { href: string; to?: undefined };

/** Button, or an in-app link that looks like one when `to` is given. `icon` is a Phosphor regular name ("sign-out") shown before the text;
 *  without it children render as they are (put your own <Icon/> in them if you need to). */
export function Button(props: ButtonProps | ButtonLinkProps | ButtonHrefProps) {
  const { variant = 'default', magnetic, small, large, iconOnly, icon, loading, class: extra, children, ...rest } = props;
  const cls = cx('pbtn', VARIANT_CLASS[variant], magnetic && 'pbtn--magnetic', small && 'pbtn--sm', large && 'pbtn--lg', iconOnly && 'pbtn--icon', loading && 'is-loading', extra);
  const body = <>{icon && ph(icon)}{icon && children !== undefined ? <span>{children}</span> : children}</>;
  if ('to' in rest && rest.to) return <Link {...(rest as ButtonLinkProps)} class={cls}>{body}</Link>;
  if ('href' in rest && rest.href) { const { href, disabled: _d, onClick, ...a } = rest as ButtonHrefProps; return <a {...a} href={href} class={cls} onClick={onClick}>{body}</a>; }
  const b = rest as ButtonProps;
  return <button type="button" {...b} class={cls} disabled={b.disabled || loading} aria-busy={loading ? true : (b['aria-busy'] as 'true' | 'false' | boolean | undefined)}>{body}</button>;
}

/** Icon-only button; `label` is required because it is the only accessible name. */
export function IconButton({ icon, label, variant = 'ghost', onClick, disabled, class: extra, ...rest }: {
  icon: string; label: string; variant?: ButtonVariant; onClick?: (e: MouseEvent) => void; disabled?: boolean; class?: string; 'data-testid'?: string;
}) {
  return (
    <button type="button" {...rest} class={cx('pbtn', VARIANT_CLASS[variant], 'pbtn--icon', extra)}
      aria-label={label} title={label} disabled={disabled} onClick={onClick}>{ph(icon)}</button>
  );
}

// ── Chip / Tag / Badge ──────────────────────────────────────────────────────

/** Toggle chip (filters). */
export function Chip({ active, onToggle, children, disabled }: { active: boolean; onToggle: (next: boolean) => void; children: ComponentChildren; disabled?: boolean }) {
  return <button type="button" class="pchip" aria-pressed={active} disabled={disabled} onClick={() => onToggle(!active)}>{children}</button>;
}

export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'error';
/** Small status pill. */
export function Tag({ tone = 'neutral', children }: { tone?: Tone; children: ComponentChildren }) {
  return <span class={cx('ui-tag', tone !== 'neutral' && `ui-tag--${tone}`)}>{children}</span>;
}
/** Compact count with an optional icon. */
export function Badge({ icon, children }: { icon?: string; children: ComponentChildren }) {
  return <span class="pbadge pbadge--count">{icon && ph(icon)}{children}</span>;
}

// ── Surfaces ────────────────────────────────────────────────────────────────

/** Number card: small caption, big value, optional note (.pcard). */
export function Stat({ label, value, note }: { label: string; value: ComponentChildren; note?: string }) {
  return <div class="pcard"><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</div>;
}

export type TileSpan = 'wide' | 'half';
/** Titled settings/dashboard group (.ptile). */
export function Tile({ icon, title, span = 'half', children }: { icon: string; title: string; span?: TileSpan; children: ComponentChildren }) {
  return <section class={`ptile ptile--${span}`}><h2 class="ptile__h">{ph(icon)}<span>{title}</span></h2>{children}</section>;
}

/** One labelled row with the control on the right (.psrow). */
export function Row({ icon, label, hint, children }: { icon: string; label: ComponentChildren; hint?: string; children?: ComponentChildren }) {
  return <div class="psrow">{ph(icon)}<div class="psrow__t"><span>{label}</span>{hint && <small>{hint}</small>}</div>{children}</div>;
}

const noticeIcons = { neutral: 'info', success: 'check-circle', warning: 'warning', error: 'x' };

/** Only errors interrupt screen readers. */
export function Notice({ tone = 'neutral', children, action }: { tone?: keyof typeof noticeIcons; children?: ComponentChildren; action?: ComponentChildren }) {
  if (children === undefined || children === null || children === '' || children === false) return null;
  return <div class={cx('pnote pnotice', `pnotice--${tone}`, tone === 'error' && 'pnote--error')} role={tone === 'error' ? 'alert' : 'status'}>
    {ph(noticeIcons[tone])}<span>{children}</span>{action}
  </div>;
}

/** Nothing-here placeholder. */
export function EmptyState({ icon = 'tray', title, hint, action }: { icon?: string; title: string; hint?: string; action?: ComponentChildren }) {
  return <div class="pnote" style={{ display: 'grid', justifyItems: 'center', gap: '8px', textAlign: 'center', padding: '24px 12px' }}>
    {ph(icon)}<b>{title}</b>{hint && <small>{hint}</small>}{action}
  </div>;
}

// ── Form controls ───────────────────────────────────────────────────────────

/** On/off switch. The label is the accessible name. */
export function Switch({ label, checked, onChange, disabled, id }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; id?: string }) {
  return <label class="pswitch"><input type="checkbox" role="switch" id={id} aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} /><span /></label>;
}

/** Switch on a `.toggle-row` (form rows in dialogs and the room panel): label left, switch right, dimmed when disabled. `id` lands on the input. */
export function ToggleRow({ label, checked, onChange, disabled, id, children }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; id?: string; children?: ComponentChildren }) {
  return (
    <div class="toggle-row" style={disabled ? { opacity: '0.45' } : undefined}>
      <span class="toggle-name">{label}{children}</span>
      <Switch label={label} checked={checked} disabled={disabled} id={id} onChange={onChange} />
    </div>
  );
}

export type FieldSkin = 'form' | 'setting';
type ControlProps = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };
interface FieldBase {
  label: string; hint?: string; error?: string;
  /** form = `.pfield` (platform pages); setting = `.setting-row` (lobby / modal forms: create room, create tournament). */
  skin?: FieldSkin;
  /** The control's id (default: generated). Set it where tests, e2e or CSS already address the control. */
  controlId?: string;
  /** setting skin: id of the row, id of the hint, a hidden hint, dimmed row, extra nodes after the hint. */
  rowId?: string; hintId?: string; hintHidden?: boolean; dim?: boolean; after?: ComponentChildren;
}

/** Label + control + hint/error wired together with ids. Pass the control as a function to get its id and aria props. */
export function Field({ label, hint, error, skin = 'form', controlId, rowId, hintId, hintHidden, dim, after, children }: FieldBase & { children: (p: ControlProps) => ComponentChildren }) {
  const gen = useId();
  const id = controlId ?? gen;
  const note = error ? `${id}-e` : hint ? (hintId ?? `${id}-h`) : undefined;
  const props: ControlProps = { id, 'aria-describedby': note, 'aria-invalid': error ? true : undefined };
  if (skin === 'setting') {
    return (
      <div class="setting-row" id={rowId} style={dim ? { opacity: '0.45' } : undefined}>
        <label class="setting-label" for={id}>{label}</label>
        {children(props)}
        {error ? <p id={note} class="pnote pnote--error" role="alert">{error}</p> : hint ? <p class="setting-hint" id={note} hidden={hintHidden}>{hint}</p> : null}
        {after}
      </div>
    );
  }
  return (
    <div class="pfield">
      <label for={id} class="pform__label">{label}</label>
      {children(props)}
      {error ? <p id={note} class="pnote pnote--error" role="alert">{error}</p> : hint ? <small id={note} class="pform__hint">{hint}</small> : null}
    </div>
  );
}

type InputAttrs = { maxLength?: number; placeholder?: string; disabled?: boolean; autoComplete?: string; name?: string; min?: number; max?: number; step?: number; 'data-testid'?: string };

/** Text-like input. In the setting skin it sits in `.timer-input`: `unit` adds the grey unit after it; without a unit it is full width. */
export function TextField({ value, onValue, onCommit, type = 'text', unit, ...rest }: FieldBase & InputAttrs & {
  value: string; onValue?: (v: string) => void; /** fires on the native `change` (blur / Enter / spinner), for fields that save each edit */ onCommit?: (v: string) => void; type?: 'text' | 'email' | 'password' | 'search' | 'url' | 'number' | 'date' | 'time'; unit?: string;
}) {
  const { label, hint, error, skin, controlId, rowId, hintId, hintHidden, dim, after, ...attrs } = rest;
  return <Field label={label} hint={hint} error={error} skin={skin} controlId={controlId} rowId={rowId} hintId={hintId} hintHidden={hintHidden} dim={dim} after={after}>{(p) => {
    const input = <input {...p} {...attrs} type={type as 'text'} value={value} onInput={onValue && ((e) => onValue(e.currentTarget.value))} onChange={onCommit && ((e) => onCommit(e.currentTarget.value))} />;
    return skin === 'setting' ? <div class={unit ? 'timer-input' : 'timer-input timer-input--block'}>{input}{unit && <span class="unit">{unit}</span>}</div> : input;
  }}</Field>;
}

/** Native select; an option is [value, text] or [value, text, disabled]. */
export function SelectField({ value, onValue, options, disabled, name, 'data-testid': testid, ...f }: FieldBase & {
  value: string; onValue: (v: string) => void; options: Array<[string, string] | [string, string, boolean]>; disabled?: boolean; name?: string; 'data-testid'?: string;
}) {
  return <Field {...f}>{(p) => (
    <select {...p} class={f.skin === 'setting' ? 'setting-select' : undefined} name={name} data-testid={testid} value={value} disabled={disabled} onChange={(e) => onValue(e.currentTarget.value)}>
      {options.map(([v, text, off]) => <option key={v} value={v} disabled={off}>{text}</option>)}
    </select>
  )}</Field>;
}

export function TextArea({ value, onValue, rows = 4, maxLength, ...f }: FieldBase & { value: string; onValue: (v: string) => void; rows?: number; maxLength?: number }) {
  return <Field {...f}>{(p) => <textarea {...p} rows={rows} maxLength={maxLength} value={value} onInput={(e) => onValue(e.currentTarget.value)} />}</Field>;
}

/** Row of `.pform` fields; wrap forms in it so inputs get the shared look. */
export function Form({ onSubmit, children }: { onSubmit?: (e: Event) => void; children: ComponentChildren }) {
  return <form class="pform" onSubmit={(e) => { e.preventDefault(); onSubmit?.(e); }}>{children}</form>;
}

// ── Tabs ────────────────────────────────────────────────────────────────────

/** Tab strip (role=tablist, arrow keys move). Panels are the caller's: give each `id` and use aria-labelledby={`tab-${id}`}. */
export function Tabs({ tabs, active, onPick, label, glass = false }: { glass?: boolean; tabs: Array<{ id: string; label: string; icon?: string }>; active: string; onPick: (id: string) => void; label: string }) {
  const liquid = glass && tabs.every(tab => tab.icon) && tabs.some(tab => tab.id === active);
  const move = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const index = (i + d + tabs.length) % tabs.length;
    onPick(tabs[index]!.id);
    row.current?.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus();
  };
  // #641 flow bar: one indicator slides under the selected tab; its box is measured into --flow-x/--flow-w.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!on) return;
      el.style.setProperty('--flow-x', `${on.offsetLeft}px`);
      el.style.setProperty('--flow-w', `${on.offsetWidth}px`);
      el.classList.add('is-placed');
    };
    place();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    ro?.observe(el);
    // A label or font change can shift the selected tab without resizing the row.
    el.querySelectorAll('[role="tab"]').forEach(tab => ro?.observe(tab, { box: 'border-box' }));
    return () => ro?.disconnect();
  }, [active, tabs]);
  return (
    <div class={cx('ptabs ptabs--flow', liquid && 'ptabs--glass')} role="tablist" aria-label={label} ref={row}>
      {liquid && <FlowGlass active={active} count={tabs.length} />}
      {tabs.map((tab, i) => (
        <button key={tab.id} id={`tab-${tab.id}`} type="button" role="tab" class="ptab" aria-selected={tab.id === active}
          tabIndex={tab.id === active ? 0 : -1} onKeyDown={(e) => move(e, i)} onClick={() => onPick(tab.id)}>
          {tab.icon && ph(tab.icon)}<span>{tab.label}</span>
        </button>
      ))}
    </div>
  );
}

// ── Modal ───────────────────────────────────────────────────────────────────

/** Dialog button on the `.modal .btn` skin: confirm = the one fill, cancel = neutral, danger = tonal error. With `to` it is an in-app link. */
export function DialogButton({ kind = 'confirm', type = 'button', id, disabled, onClick, to, children, class: extra, ...rest }: {
  class?: string; kind?: 'confirm' | 'cancel' | 'danger'; type?: 'button' | 'submit'; id?: string; disabled?: boolean; onClick?: (e: MouseEvent) => void; to?: string;
  children: ComponentChildren; 'data-testid'?: string;
}) {
  const cls = cx(`btn btn-${kind}`, extra);
  if (to) return <Link {...rest} id={id} to={to} class={cls}>{children}</Link>;
  return <button {...rest} id={id} type={type} class={cls} disabled={disabled} onClick={onClick}>{children}</button>;
}

// Keep only the top dialog in the keyboard loop, including when a second modal opens.
const modalStack: HTMLElement[] = [];

function wrapTab(box: HTMLElement, event: KeyboardEvent) {
  const stops = Array.from(box.querySelectorAll<HTMLElement>(
    'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]',
  )).filter(node => node.tabIndex >= 0 && !node.matches(':disabled, input[type=hidden]') &&
    !node.closest('[hidden],[inert]') && (node.checkVisibility?.({ visibilityProperty: true }) ?? true));
  const first = stops[0];
  const last = stops.at(-1);
  const active = document.activeElement;
  if (active === (event.shiftKey ? first : last) || !stops.includes(active as HTMLElement)) {
    event.preventDefault();
    ((event.shiftKey ? last : first) ?? box).focus();
  }
}

/**
 * Dialog on the shared `.modal-overlay` (role=dialog, aria-modal). Escape and a click on the scrim close it; focus moves
 * into the dialog on open (unless the content already took it) and returns to the opener on close.
 * `actions` sit at the end of the body (sticky footer). With `onSubmit` the box is a <form>.
 * `id`, `testid`, `class`, `overlayClass`, `bodyClass` are for markup that tests or CSS already address.
 */
export function Modal({ title, onClose, closeLabel, children, actions, onSubmit, noValidate, id, testid, class: boxClass, overlayClass, bodyClass, noAutoFocus }: {
  title: string; onClose: () => void; closeLabel: string; children: ComponentChildren; actions?: ComponentChildren;
  onSubmit?: (e: Event) => void; noValidate?: boolean; id?: string; testid?: string; class?: string; overlayClass?: string; bodyClass?: string;
  /** Focus the dialog box itself, not its first field: keeps the on-screen keyboard closed on phones. */ noAutoFocus?: boolean;
}) {
  const titleId = useId();
  const box = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    if (!el) return;
    modalStack.push(el);
    if (!el.contains(document.activeElement)) {
      (noAutoFocus ? el : el.querySelector<HTMLElement>('input:not([type=hidden]):enabled,select:enabled,textarea:enabled,[data-autofocus],button:enabled:not(.modal__close)') ?? el).focus();
    }
    const key = (e: KeyboardEvent) => {
      if (modalStack.at(-1) !== el || e.defaultPrevented) return;
      if (e.key === 'Tab') wrapTab(el, e);
      if (e.key === 'Escape') { e.stopPropagation(); onCloseRef.current(); }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      const top = modalStack.at(-1) === el;
      modalStack.splice(modalStack.indexOf(el), 1);
      if (top) opener?.focus?.();
    };
  }, []);
  const inner = (
    <>
      <div class="modal__header">
        <h2 class="modal__title" id={titleId}>{title}</h2>
        <button type="button" class="modal__close" aria-label={closeLabel} onClick={onClose}><Icon name="ph-bold-x" /></button>
      </div>
      <div class={cx('modal__body', bodyClass)}>{children}{actions && <div class="modal__actions">{actions}</div>}</div>
    </>
  );
  const cls = cx('modal', boxClass);
  return (
    <div id={id} data-testid={testid} class={cx('modal-overlay visible', overlayClass)} role="dialog" aria-modal="true" aria-labelledby={titleId}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {onSubmit
        ? <form class={cls} ref={box as preact.RefObject<HTMLFormElement>} tabIndex={-1} noValidate={noValidate} onSubmit={(e) => { e.preventDefault(); onSubmit(e); }}>{inner}</form>
        : <div class={cls} ref={box as preact.RefObject<HTMLDivElement>} tabIndex={-1}>{inner}</div>}
    </div>
  );
}
