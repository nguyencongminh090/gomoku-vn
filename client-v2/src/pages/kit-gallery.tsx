/** kit-gallery.tsx — every kit component in every state, on /lab. Plain English on purpose: a dev page, not shipped copy. */
import { useEffect, useState } from 'preact/hooks';
import { Badge, Button, Chip, DialogButton, EmptyState, IconButton, Modal, Notice, Row, SelectField, Seg, Stat, Switch, Tabs, Tag, TextArea, TextField, Tile } from '../ui';

const demoTabs = [
  { id: 'home', label: 'Home', icon: 'grid-four' },
  { id: 'search', label: 'Search', icon: 'magnifying-glass' },
  { id: 'insights', label: 'Insights', icon: 'ranking' },
  { id: 'activity', label: 'Activity', icon: 'clock-counter-clockwise' },
  { id: 'profile', label: 'Profile', icon: 'user-circle' },
];

const sequence = ['home', 'search', 'activity', 'insights', 'profile'];
const holds = [2000, 1500, 1600, 1400, 1500];

function FlowDemo() {
  const [step, setStep] = useState(0);
  const [first, setFirst] = useState(true);
  const [manual, setManual] = useState<string>();
  const active = manual ?? sequence[step]!;
  useEffect(() => {
    if (manual || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const timer = setTimeout(() => {
      setFirst(false);
      setStep((step + 1) % sequence.length);
    }, first ? 800 : holds[step]);
    return () => clearTimeout(timer);
  }, [manual, step, first]);
  return <div onFocusIn={() => setManual(current => current ?? active)}>
    <Tabs glass label="Demo" active={active} onPick={setManual} tabs={demoTabs} />
  </div>;
}

export function KitGallery() {
  const [on, setOn] = useState(true);
  const [chip, setChip] = useState(false);
  const [seg, setSeg] = useState('x');
  const [name, setName] = useState('');
  const [fmt, setFmt] = useState('swiss');
  const [bio, setBio] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <section data-testid="kit-gallery" style={{ display: 'grid', gap: '16px' }}>
      <h2>Component kit</h2>
      <Tile icon="cursor-click" title="Buttons" span="wide">
        <div class="v2-row">
          <Button>Default</Button><Button variant="primary" icon="check">Primary</Button><Button variant="ghost">Ghost</Button>
          <Button variant="danger" icon="trash">Danger</Button><Button small>Small</Button><Button loading={busy} onClick={() => { setBusy(true); setTimeout(() => setBusy(false), 1200); }}>Click: loading</Button><Button disabled>Disabled</Button>
          <Button to="/lab" variant="ghost" icon="link">As link</Button><IconButton icon="gear-six" label="Settings" />
        </div>
      </Tile>
      <Tile icon="swatches" title="Chips, tags, badges, stats" span="wide">
        <div class="v2-row">
          <Chip active={chip} onToggle={setChip}>Filter</Chip>
          <Tag>Neutral</Tag><Tag tone="brand">Brand</Tag><Tag tone="success">Success</Tag><Tag tone="warning">Warning</Tag><Tag tone="error">Error</Tag>
          <Badge icon="users-three">12</Badge>
        </div>
        <div class="v2-row"><Stat label="Rating" value={1520} note="+12 this week" /><Stat label="Games" value={84} /></div>
      </Tile>
      <Tile icon="sliders-horizontal" title="Rows and controls" span="wide">
        <Row icon="speaker-high" label="Sound" hint="Move and timer sounds"><Switch label="Sound" checked={on} onChange={setOn} /></Row>
        <Row icon="circle-half" label="Mode"><Seg options={[['x', 'One'], ['y', 'Two']]} active={seg} onPick={setSeg} /></Row>
      </Tile>
      <Tile icon="pencil-simple" title="Form fields" span="wide">
        <form class="pform" onSubmit={(e) => e.preventDefault()}>
          <TextField label="Name" hint="Shown to other players" value={name} onValue={setName} />
          <TextField label="Email" error="Not a valid email" value="x" onValue={() => {}} />
          <SelectField label="Format" value={fmt} onValue={setFmt} options={[['swiss', 'Swiss'], ['rr', 'Round robin']]} />
          <TextArea label="Bio" value={bio} onValue={setBio} maxLength={200} />
        </form>
      </Tile>
      <Tile icon="grid-four" title="Tabs, notices, empty state, modal" span="wide">
        <FlowDemo />
        <Notice>A neutral note.</Notice><Notice tone="error">Something went wrong.</Notice>
        <EmptyState title="Nothing here yet" hint="Create the first one" action={<Button variant="primary" onClick={() => setOpen(true)}>Open modal</Button>} />
      </Tile>
      {open && <Modal title="Example" closeLabel="Close" onClose={() => setOpen(false)} actions={<><DialogButton kind="cancel" onClick={() => setOpen(false)}>Cancel</DialogButton><DialogButton onClick={() => setOpen(false)}>OK</DialogButton></>}><p>Escape, the scrim and the X all close this.</p></Modal>}
    </section>
  );
}
