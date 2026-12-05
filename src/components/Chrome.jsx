import { useEffect, useRef, useState } from 'react';
import { Flag, Icon, MathBadge } from './ui.jsx';

// Flag of the course's language, or the maths badge.
export const CourseIcon = ({ c, size }) => (c.kind === 'math' ? <MathBadge size={size} /> : <Flag code={c.lang} size={size} />);

// Course dropdown: the instance's courses with flag + title; inactive ones are listed but cannot be picked.
// An instance with a single course lists no courses; the menu then only offers the update.
// stats: the parent's switch for anonymous usage statistics (null when this instance does not collect them).
// pics: the switch for word pictures (null in maths and when the language has no pictures).
// device: { get, set } for the device code shown under the switch (null while statistics are off).
export function LangMenu({ L, isMath, courses, counts, onPick, onRefresh, toast, stats, onStats, pics, onPics, device }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  async function check() {
    // Close the menu at once; the result arrives as a message.
    setOpen(false); setBusy(true); toast('Обновяване на думите…');
    try { toast(await onRefresh()); } catch (e) { toast('Неуспешно обновяване: ' + e.message); }
    setBusy(false);
  }

  const label = isMath ? <><MathBadge size={26} /><span>{(courses.find(c => c.kind === 'math') || {}).title || 'Математика'}</span></> : <><Flag code={L.code} size={26} /><span>{L.title}</span></>;
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="langbtn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {label}<Icon name="chevron" size={18} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {courses.length > 1 && courses.map(c => {
            const here = c.kind === 'math' ? isMath : !isMath && c.key === L.key;
            return (
              <button key={c.key} role="menuitem" className={'menu-item' + (here ? ' cur' : '')} disabled={!c.active}
                onClick={() => { setOpen(false); if (!here) onPick(c.key); }}>
                <CourseIcon c={c} size={28} />
                <span><b>{c.title}</b><span className="small">{c.sub}</span></span>
                {c.kind !== 'math' && <span className="meta">{c.active ? (counts[c.key] ? `${counts[c.key]} думи` : 'за изтегляне') : 'скоро'}</span>}
              </button>
            );
          })}
          {courses.length > 1 && <div className="menu-sep" />}
          <button className="menu-foot" disabled={busy} onClick={check}><Icon name="sync" size={18} />{busy ? 'Обновяване…' : isMath ? 'Проверка за нови курсове' : 'Обновяване на думите'}</button>
          {pics !== null && pics !== undefined && (
            <label className="menu-tog"><span><b>Картинки към думите</b><span className="small">Във въпросите, в речника и в таблиците на глаголите</span></span>
              <input type="checkbox" checked={pics} onChange={e => onPics(e.target.checked)} /></label>
          )}
          {stats !== null && stats !== undefined && (
            <label className="menu-tog"><span><b>Анонимна статистика</b><span className="small">Кои думи и упражнения затрудняват, без лични данни</span></span>
              <input type="checkbox" checked={stats} onChange={e => onStats(e.target.checked)} /></label>
          )}
          {stats && device && <DeviceCode device={device} toast={toast} />}
        </div>
      )}
    </div>
  );
}

// The device code of the statistics, shown as "2864 5b1c". The code of an earlier installation on the same device
// (or of the browser, when the app is also on the home screen) can be entered, so the statistics stay together.
const showCode = c => (c ? `${c.slice(0, 4)} ${c.slice(4)}` : '');
function DeviceCode({ device, toast }) {
  const [code, setCode] = useState(() => device.get());
  const [draft, setDraft] = useState(null); // null: not editing
  const [bad, setBad] = useState(false);
  function saveCode() {
    if (!device.set(draft)) { setBad(true); return; }
    setCode(device.get()); setDraft(null); setBad(false); toast('Кодът на устройството е сменен.');
  }
  if (!code) return null;
  return (
    <div className="menu-code">
      {draft === null ? (
        <div className="menu-code-row">
          <span><span className="small">Код на устройството</span><b className="code">{showCode(code)}</b></span>
          <button className="menu-code-btn" onClick={() => { setDraft(''); setBad(false); }}>Смяна</button>
        </div>
      ) : (
        <form onSubmit={e => { e.preventDefault(); saveCode(); }}>
          <label className="small" htmlFor="dev-code">Код от предишна инсталация на това устройство</label>
          <div className="menu-code-row">
            <input id="dev-code" className={'code' + (bad ? ' bad' : '')} value={draft} maxLength={10} placeholder="8 знака" autoFocus
              autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} aria-invalid={bad}
              onChange={e => { setDraft(e.target.value); setBad(false); }}
              onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); } }} />
            <button type="submit" className="menu-code-btn">Запазване</button>
            <button type="button" className="menu-code-btn ghost" onClick={() => setDraft(null)}>Отказ</button>
          </div>
          {bad && <span className="small err" role="alert">Кодът се състои от 8 букви и цифри.</span>}
        </form>
      )}
    </div>
  );
}

// Word courses: Упражнение, Думи, Награди; maths has no vocabulary: Упражнение, Награди.
// badge: achievements earned and not yet opened in the Награди tab.
const TABS = [['home', 'pencil', 'Упражнение'], ['words', 'book', 'Думи'], ['awards', 'medal', 'Награди']];
export function TabBar({ view, onView, isMath, badge }) {
  return (
    <nav className="tabs" aria-label="Раздели">
      <div className="tabs-in">
        {TABS.filter(([v]) => !isMath || v !== 'words').map(([v, ic, label]) => (
          <button key={v} className={'tab' + (view === v ? ' on' : '')} aria-current={view === v ? 'page' : undefined} onClick={() => onView(v)}
            aria-label={v === 'awards' && badge ? `${label}, нови: ${badge}` : undefined}>
            <span className="ach-tabicon"><Icon name={ic} size={22} />{v === 'awards' && badge > 0 && <span className="ach-count" aria-hidden="true">{badge > 99 ? '99+' : badge}</span>}</span>{label}
          </button>
        ))}
      </div>
    </nav>
  );
}
