import { useEffect, useState } from 'react';
import { EMOJI, profileName } from '../lib/learner.js';
import { listProfiles, createProfile } from '../lib/profiles.js';
import { Icon } from './ui.jsx';

export const OFFLINE = 'Няма връзка със сървъра. Нов опит след малко.';

// The profiles of the instance's server, tried again every few seconds while it cannot be reached.
function useProfiles(base) {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true, t = 0;
    const load = () => listProfiles(base).then(l => { if (alive) { setList(l); setFailed(false); } },
      () => { if (alive) { setFailed(true); t = setTimeout(load, 5000); } });
    load();
    return () => { alive = false; clearTimeout(t); };
  }, [base]);
  return [list, failed];
}

// Who is practising: the profiles on the server and a form for a new one (name and picture), no PIN.
// me: the current profile or null; onPick(profile) resolves once the profile is in use; onBack: null on the first choice.
export default function ProfilePick({ base, me, onPick, onBack, toast }) {
  const [list, failed] = useProfiles(base);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(EMOJI[0]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function pick(p) {
    setBusy(true);
    try { await onPick(p); } finally { setBusy(false); }
  }
  async function add(e) {
    e.preventDefault();
    const n = profileName(name);
    if (!n) { setErr('Името трябва да е от 1 до 24 знака.'); return; }
    setBusy(true);
    try {
      await onPick(await createProfile(base, { name: n, emoji }));
    } catch (x) {
      if (x.kind === 'taken') setErr('Това име вече е заето.'); else toast(OFFLINE);
    } finally { setBusy(false); }
  }
  return (
    <section className="prof">
      {onBack && <button className="ach-back" onClick={onBack} aria-label="Назад"><Icon name="back" size={22} /></button>}
      <div className="hero"><h1>Кой ще се упражнява?</h1></div>
      {failed && !list && <p className="empty" role="status">{OFFLINE}</p>}
      {list && (
        <div className="langs">
          {list.map(p => (
            <button key={p.id} className={'langcard prof-card' + (me && me.id === p.id ? ' cur' : '')} disabled={busy} onClick={() => pick(p)}>
              <span className="prof-emo" aria-hidden="true">{p.emoji}</span>
              <span><b>{p.name}</b></span>
            </button>
          ))}
        </div>
      )}
      <form className="prof-new" onSubmit={add}>
        <h2>Нов профил</h2>
        <label className="small" htmlFor="prof-name">Име</label>
        <input id="prof-name" className="prof-name" value={name} maxLength={24} autoComplete="off" autoCapitalize="words" spellCheck={false}
          aria-invalid={!!err} onChange={e => { setName(e.target.value); setErr(''); }} />
        <span className="small" id="prof-pic">Картинка</span>
        <div className="prof-pics" role="radiogroup" aria-labelledby="prof-pic">
          {EMOJI.map(x => (
            <button key={x} type="button" role="radio" aria-checked={x === emoji} className={'prof-pic' + (x === emoji ? ' on' : '')} onClick={() => setEmoji(x)}>{x}</button>
          ))}
        </div>
        {err && <span className="small err" role="alert">{err}</span>}
        <button type="submit" className="primary wide" disabled={busy || !name.trim()}>Добавяне</button>
      </form>
    </section>
  );
}

// The Награди tab's ranking of all profiles by correct answers this week; the current profile is marked.
export function Scoreboard({ base, me }) {
  const [list, failed] = useProfiles(base);
  return (
    <>
      <h2>Класиране за седмицата</h2>
      {!list ? <p className="small">{failed ? OFFLINE : '…'}</p> : (
        <table className="sb">
          <thead><tr><th scope="col"><span className="sr">Профил</span></th><th scope="col">верни отговора</th><th scope="col">научени</th><th scope="col">награди</th></tr></thead>
          <tbody>
            {list.map((p, i) => (
              <tr key={p.id} className={p.id === me ? 'me' : undefined} aria-current={p.id === me ? 'true' : undefined}>
                <th scope="row"><span className="sb-rank">{i + 1}</span><span aria-hidden="true">{p.emoji}</span> {p.name}</th>
                <td>{p.week}</td><td>{p.learned}</td><td>{p.achievements}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
