import { useEffect, useMemo, useRef, useState } from 'react';
import { checkGap, gapOptions } from '../lib/dialogs.js';
import { prepare } from '../lib/audio.js';
import { Icon } from './ui.jsx';

const FINE = (() => { try { return matchMedia('(pointer: fine)').matches; } catch (e) { return true; } })();

// Translation of a line; "[дървото]" marks the translation of a gap.
const Bg = ({ text }) => text.split(/\[([^\]]+)\]/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

// Dialogue exercise: the lines appear one after another; each gap (a word of the list or a verb form) is chosen from
// four or typed. Not keyed by question: the same input stays mounted, so a phone keyboard does not close between gaps.
export default function DialogQuiz({ L, S, mode, autoSpeak, words, verbs, say, hear, abase, onSettle, onNext, onQuit }) {
  const q = S.cur, isTest = mode === 'test';
  const d = useMemo(() => S.dialogs.find(x => x.id === q.dlg), [q.dlg]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = useMemo(() => (isTest ? gapOptions(L, q, words, verbs) : null), [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState({});
  const [value, setValue] = useState('');
  const [fb, setFb] = useState(null);
  const [hint, setHint] = useState('');
  const [locked, setLocked] = useState(false);
  const st = useRef({ clean: true, locked: false, hint: 0 });
  const res = useRef({});                         // gap id -> 'ok' | 'bad': how the earlier gaps went
  const inp = useRef(null), nextBtn = useRef(null), list = useRef(null);

  // A new gap: reset during render, so the previous answer and feedback never show with it.
  const [shownQid, setShownQid] = useState(S.qid);
  if (shownQid !== S.qid) {
    setShownQid(S.qid);
    st.current = { clean: true, locked: false, hint: 0 };
    setPicked({}); setValue(''); setFb(null); setHint(''); setLocked(false);
  }

  // Lines shown: up to the gap's line; once it is answered, also the lines without gaps that follow it.
  const nextGap = d.gaps[q.n + 1];
  const until = locked ? Math.max(q.line, nextGap ? nextGap.line - 1 : d.lines.length - 1) : q.line;
  const lineDone = j => d.gaps.every(g => g.line !== j || g.n < q.n || (g.n === q.n && locked));
  const lastInLine = !d.gaps.some(g => g.line === q.line && g.n > q.n);
  // Speakers take turns on the left and on the right.
  const sides = useMemo(() => [...new Set(d.lines.map(l => l.who))], [d]);

  useEffect(() => {
    for (let j = 0; j <= Math.min(d.lines.length - 1, q.line + 1); j++) prepare(abase, d.lines[j].text);
    if (!isTest && FINE) try { inp.current && inp.current.focus({ preventScroll: true }); } catch (e) {}
  }, [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the newest line in view inside the dialogue box.
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [S.qid, until]);

  const outcome = warn => (st.current.hint >= q.answer.length ? 'shown' : st.current.hint > 0 ? 'hint' : !st.current.clean ? 'wrong' : warn ? 'typo' : 'ok');
  function next() { if (st.current.locked) onNext(); }
  function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  // No auto-advance, as in the other exercises: the line can be read and heard first.
  function finish(clean) {
    st.current.locked = true; setLocked(true);
    res.current[q.id] = clean ? 'ok' : 'bad';
    if (autoSpeak && lastInLine) say(d.lines[q.line].text);
    if (isTest) setTimeout(() => nextBtn.current && nextBtn.current.focus({ preventScroll: true }), 20);
  }
  function succeed(warn) {
    const clean = st.current.clean;
    onSettle(clean, { result: outcome(warn) }); setFb({ kind: 'ok', clean, warn }); finish(clean);
  }

  // ----- choosing -----
  function choose(v) {
    if (st.current.locked || picked[v]) return;
    if (v === opts.right) { setPicked(p => ({ ...p, [v]: 'ok' })); succeed(''); return; }
    setPicked(p => ({ ...p, [v]: 'bad', [opts.right]: 'ok' }));
    onSettle(false, { result: 'wrong', pick: v }); setFb({ kind: 'bad', reveal: true }); finish(false);
  }

  // ----- typing -----
  function submit(e) {
    e.preventDefault();
    if (st.current.locked) { next(); return; }
    if (!value.trim()) return;
    const r = checkGap(L, q, value);
    if (r.ok) { succeed(r.warn); return; }
    st.current.clean = false;
    setFb({ kind: 'bad', msg: r.msg }); shake(inp.current);
    if (FINE) try { inp.current.select(); } catch (e2) {}
  }
  function giveHint(all) {
    if (st.current.locked) return;
    st.current.clean = false;
    st.current.hint = all ? q.answer.length : Math.min(q.answer.length, st.current.hint + 1);
    setHint(st.current.hint >= q.answer.length ? `Отговор: ${q.answer}. Диалогът продължава след въвеждането му.` : q.answer.slice(0, st.current.hint) + ' …');
    if (FINE) try { inp.current.focus({ preventScroll: true }); } catch (e) {}
  }
  function insert(ch) {
    if (st.current.locked) return;
    const el = inp.current, act = el && document.activeElement === el;
    const a = act ? el.selectionStart : value.length, z = act ? el.selectionEnd : a;
    setValue(value.slice(0, a) + ch + value.slice(z));
    setTimeout(() => { try { el.focus({ preventScroll: true }); el.setSelectionRange(a + 1, a + 1); } catch (e) {} }, 0);
  }

  useEffect(() => {
    const onKey = e => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (e.key === 'Enter' && st.current.locked && tag !== 'BUTTON' && tag !== 'INPUT') { e.preventDefault(); next(); }
      else if (/^[1-4]$/.test(e.key) && tag !== 'INPUT' && opts && !st.current.locked) { const v = opts.list[+e.key - 1]; if (v) choose(v); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  function gap(n) {
    const g = d.gaps[n];
    if (g.n < q.n) return <span key={'g' + n} className={'dl-gap filled ' + (res.current[g.id] || '')}>{g.answer}</span>;
    if (g.n > q.n) return <span key={'g' + n} className="dl-gap later" aria-label="липсваща дума">…</span>;
    if (locked) return <span key={'g' + n} className={'dl-gap filled now ' + (fb && fb.kind === 'ok' && fb.clean ? 'ok' : 'bad')}>{g.answer}</span>;
    return <span key={'g' + n} className="dl-gap now" aria-label="липсваща дума">{!isTest && value ? value : ' '}</span>;
  }

  const done = S.seen.size, di = S.dialogs.indexOf(d);
  return (
    <section>
      <div className="qtop">
        <button className="iconbtn" onClick={onQuit} aria-label="Край на упражнението"><Icon name="close" /></button>
        <div className="qprog">
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={S.total} aria-valuenow={done}><i style={{ width: (done / S.total * 100) + '%' }} /></div>
          <div className="qmeta"><span>{done} от {S.total}</span><span className="ok">{S.firstOk} верни от първия опит</span></div>
        </div>
      </div>

      <div className="sheet dl">
        <div className="dl-title">{d.title || 'Диалог'}{S.dialogs.length > 1 && <span className="small"> {di + 1} от {S.dialogs.length}</span>}</div>
        <div className="dl-list" ref={list}>
          {d.lines.slice(0, until + 1).map((ln, j) => (
            <div key={j} className={'dl-line' + (sides.indexOf(ln.who) % 2 ? ' r' : '') + (j === q.line ? ' cur' : '')}>
              {ln.name && <div className="dl-who">{ln.name}</div>}
              <div className="dl-row">
                <div className="dl-bub">
                  <div className="dl-de" lang={L.code}>{ln.parts.map((p, k) => (p.gap !== undefined ? gap(p.gap) : <span key={k}>{p.t}</span>))}</div>
                  {ln.bg && <div className="dl-bg"><Bg text={ln.bg} /></div>}
                </div>
                {lineDone(j) && <button type="button" className="dl-spk" aria-label="Слушане на репликата" onClick={() => hear(ln.text)}><Icon name="speaker" size={18} /></button>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="answer">
        {isTest ? (
          <div className="opts">
            {opts.list.map((x, i) => (
              <button key={x} type="button" disabled={locked || !!picked[x]} onClick={() => choose(x)} className={['opt', picked[x] || ''].join(' ')}>
                <span className="k">{i + 1}</span><span>{x}</span>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={submit} autoComplete="off">
            <div className="inrow">
              <input ref={inp} className={locked ? 'okin' : ''} type="text" value={value} readOnly={locked} autoCapitalize="off" autoCorrect="off" spellCheck="false"
                enterKeyHint={locked ? 'next' : 'done'} onChange={e => { if (!st.current.locked) setValue(e.target.value); }}
                placeholder="липсващата дума" aria-label="Липсващата дума" />
              <button className="primary" type="submit">{locked ? 'Напред' : 'Проверка'}</button>
            </div>
            {L.keys.length > 0 && <div className="keys">{L.keys.map(k => <button key={k} type="button" disabled={locked} onMouseDown={e => e.preventDefault()} onClick={() => insert(k)}>{k}</button>)}</div>}
            {!locked && (
              <div className="helpers">
                <button className="ghost" type="button" onClick={() => giveHint(false)}>Подсказка</button>
                <button className="ghost" type="button" onClick={() => giveHint(true)}>Показване на отговора</button>
              </div>
            )}
            {hint && !locked && <div className="hinttxt">{hint}</div>}
          </form>
        )}
      </div>

      {fb && fb.kind === 'ok' && (
        <div className="fb ok"><b>{fb.clean ? 'Вярно.' : 'Вярно, но с грешка или подсказка.'}</b>{fb.warn && <span className="note">{fb.warn}</span>}</div>
      )}
      {fb && fb.kind === 'bad' && (
        <div className="fb bad">{fb.reveal ? <><b>Грешно.</b> Вярно е: <b>{q.answer}</b></> : <b>{fb.msg}</b>}</div>
      )}
      {isTest && locked && <button ref={nextBtn} className="primary nextbtn" onClick={next}>Напред</button>}
    </section>
  );
}
