/** kit-gallery.tsx — every kit component in every state, on /lab. Developer examples, including Vietnamese game UI. */
import { useEffect, useState } from 'preact/hooks';
import { Icon, Badge, Button, Chip, DialogButton, EmptyState, IconButton, Modal, Notice, Row, SelectField, Seg, Stat, Switch, Tabs, Tag, TextArea, TextField, Tile } from '../ui';

const demoTabs = [
  { id: 'home', label: 'Sảnh', icon: 'grid-four' },
  { id: 'search', label: 'Tìm', icon: 'magnifying-glass' },
  { id: 'insights', label: 'Hạng', icon: 'ranking' },
  { id: 'activity', label: 'Ván', icon: 'clock-counter-clockwise' },
  { id: 'profile', label: 'Tôi', icon: 'user-circle' },
];

const sections = [{ id: 'rooms', label: 'Phòng' }, { id: 'games', label: 'Ván đấu' }];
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
  const [section, setSection] = useState('rooms');
  const [email, setEmail] = useState('x');
  const [retry, setRetry] = useState(false);
  const [on, setOn] = useState(true);
  const [chip, setChip] = useState(false);
  const [style, setStyle] = useState('classic');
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
          <Chip active={chip} onToggle={setChip}>Còn chỗ</Chip>
          <Tag>Tự do</Tag><Tag tone="brand"><Icon name="ph-regular-trophy" />Xếp hạng</Tag><Tag tone="success">Đang chơi</Tag><Tag tone="warning">Sắp bắt đầu</Tag><Tag tone="error">Đã hủy</Tag>
          <Badge icon="users-three">12</Badge>
        </div>
        <div class="pcards"><Stat label="Điểm Elo" value={1520} note="+12 tuần này" /><Stat label="Số ván" value={84} /></div>
      </Tile>
      <Tile icon="sliders-horizontal" title="Rows and controls" span="wide">
        <Row icon="speaker-high" label={<label for="lab-sound">Âm thanh</label>} hint="Nước đi và đồng hồ"><Switch id="lab-sound" label="Âm thanh" checked={on} onChange={setOn} /></Row>
        <Row icon="circle-half" label="Đặt quân"><Seg variant="outlined" label="Đặt quân" options={[['x', 'Một chạm'], ['y', 'Hai chạm']]} active={seg} onPick={setSeg} /></Row>
        <Row icon="paint-brush" label="Kiểu quân"><Seg variant="outlined" label="Kiểu quân" options={[['classic', 'Thường'], ['bold', 'Đậm'], ['hand', 'Vẽ tay']]} active={style} onPick={setStyle} /></Row>
      </Tile>
      <Tile icon="pencil-simple" title="Form fields" span="wide">
        <form class="pform" onSubmit={(e) => e.preventDefault()}>
          <TextField label="Tên hiển thị" autoComplete="nickname" hint="Tên người chơi khác nhìn thấy" value={name} onValue={setName} />
          <TextField label="Email" type="email" autoComplete="email" value={email} onValue={setEmail}
            error={/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? undefined : 'Nhập email theo mẫu ten@example.com.'} />
          <SelectField label="Thể thức" value={fmt} onValue={setFmt} options={[['swiss', 'Swiss'], ['rr', 'Vòng tròn']]} />
          <TextArea label="Giới thiệu" value={bio} onValue={setBio} maxLength={200} />
        </form>
      </Tile>
      <Tile icon="info" title="Notices" span="wide">
        <Notice>Đang chờ đối thủ.</Notice>
        <Notice tone="success">Đã đăng ký giải đấu.</Notice>
        <Notice tone="warning">Kết nối không ổn định.</Notice>
        {retry ? <Notice tone="success">Đã kết nối lại.</Notice> :
          <Notice tone="error" action={<Button small onClick={() => setRetry(true)}>Thử lại</Button>}>Mất kết nối.</Notice>}
      </Tile>
      <Tile icon="grid-four" title="Tabs, empty state, modal" span="wide">
        <Tabs label="Danh sách" active={section} onPick={setSection} tabs={sections} />
        <div role="tabpanel" id={section} aria-labelledby={`tab-${section}`}>
          {section === 'rooms'
            ? <EmptyState title={chip ? 'Không có phòng còn chỗ' : 'Chưa có phòng'} hint="Tạo phòng để mời bạn chơi"
                action={<Button variant="primary" onClick={() => setOpen(true)}>Tạo phòng</Button>} />
            : <EmptyState title="Chưa có ván đấu" hint="Các ván đã chơi sẽ hiện ở đây." />}
        </div>
      </Tile>
      <Tile icon="swatches" title="Glass tabs" span="wide"><FlowDemo /></Tile>
      {open && <Modal title="Tạo phòng" closeLabel="Đóng" onClose={() => setOpen(false)}
        actions={<><DialogButton kind="cancel" onClick={() => setOpen(false)}>Hủy</DialogButton><DialogButton onClick={() => setOpen(false)}>Đồng ý</DialogButton></>}>
        <p>Đây là bản xem trước. Thao tác này sẽ không tạo phòng thật.</p>
      </Modal>}
    </section>
  );
}
