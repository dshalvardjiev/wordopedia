import { useEffect, useMemo, useRef, useState } from 'react';
import { checkGap, gapOptions } from '../lib/dialogs.js';
import { evaluate } from '../lib/match.js';
import { bankUsed, checkLetters, letterOptions, sheetSay, translateOptions } from '../lib/sheets.js';
import { prepare } from '../lib/audio.js';
import { Icon } from './ui.jsx';

const FINE = (() => { try { return matchMedia('(pointer: fine)').matches; } catch (e) { return true; } })();

// Translation of a sentence; "[пеем]" marks the translation of the gap.
const Bg = ({ text }) => text.split(/\[([^\]]+)\]/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

// Written exercises (worksheets.json): the tasks of a homework sheet, one item at a time; the answer is chosen from four
// or typed. Not keyed by question: the same input stays mounted, so a phone keyboard does not close between items.
export default function SheetQuiz({ L, S, mode, autoSpeak, words, verbs, say, hear, abase, onSettle, onNext, onQuit }) {
  const q = S.cur, isTest = mode === 'test', t = q.task;
  const task = useMemo(() => S.sheets.find(x => x.id === q.sheet).tasks.find(k => k.type === t), [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = useMemo(() => (!isTest ? null : t === 'letters' ? letterOptions(q) : t === 'translate' ? translateOptions(L, q, words)
    : t === 'bank' ? { right: q.answer, list: q.bank } : gapOptions(L, q.g, words, verbs)), [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Words of the bank already used for earlier sentences of this task (as on paper: each word once).
  const used = useMemo(() => (t === 'bank' ? bankUsed(q, S.items, S.seen) : []), [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState({});
  const [value, setValue] = useState('');
  const [fb, setFb] = useState(null);
  const [hint, setHint] = useState('');
  const [locked, setLocked] = useState(false);
  const st = useRef({ clean: true, locked: false, hint: 0 });
  const inp = useRef(null), nextBtn = useRef(null);

  // A new item: reset during render, so the previous answer and feedback never show with it.
  const [shownQid, setShownQid] = useState(S.qid);
  if (shownQid !== S.qid) {
    setShownQid(S.qid);
    st.current = { clean: true, locked: false, hint: 0 };
    setPicked({}); setValue(''); setFb(null); setHint(''); setLocked(false);
  }
  useEffect(() => {
    prepare(abase, sheetSay(q));
    if (!isTest && FINE) try { inp.current && inp.current.focus({ preventScroll: true }); } catch (e) {}
  }, [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps

  const outcome = warn => (st.current.hint >= q.answer.length ? 'shown' : st.current.hint > 0 ? 'hint' : !st.current.clean ? 'wrong' : warn ? 'typo' : 'ok');
  function next() { if (st.current.locked) onNext(); }
  function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  function finish() {
    st.current.locked = true; setLocked(true);
    if (autoSpeak) say(sheetSay(q));
    if (isTest) setTimeout(() => nextBtn.current && nextBtn.current.focus({ preventScroll: true }), 20);
  }
  function succeed(warn) {
    const clean = st.current.clean;
    onSettle(clean, { result: outcome(warn) }); setFb({ kind: 'ok', clean, warn }); finish();
  }

  // ----- choosing -----
  function choose(v) {
    if (st.current.locked || picked[v]) return;
    if (v === opts.right) { setPicked(p => ({ ...p, [v]: 'ok' })); succeed(''); return; }
    setPicked(p => ({ ...p, [v]: 'bad', [opts.right]: 'ok' }));
    onSettle(false, { result: 'wrong', pick: v }); setFb({ kind: 'bad', reveal: true }); finish();
  }

  // ----- typing -----
  const check = v => (t === 'letters' ? checkLetters(L, q, v) : t === 'translate' ? evaluate(L, q.word, v, 'bg-x', true, words) : checkGap(L, q.g, v));
  function submit(e) {
    e.preventDefault();
    if (st.current.locked) { next(); return; }
    if (!value.trim()) return;
    const r = check(value);
    if (r.ok) { succeed(r.warn); return; }
    st.current.clean = false;
    setFb({ kind: 'bad', msg: r.msg }); shake(inp.current);
    if (FINE) try { inp.current.select(); } catch (e2) {}
  }
  function giveHint(all) {
    if (st.current.locked) return;
    st.current.clean = false;
    st.current.hint = all ? q.answer.length : Math.min(q.answer.length, st.current.hint + 1);
    setHint(st.current.hint >= q.answer.length ? `Отговор: ${q.answer}. Следващата задача идва след въвеждането му.` : q.answer.slice(0, st.current.hint) + ' …');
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

  const good = fb && fb.kind === 'ok' && fb.clean;
  // The gap: what is typed, then the answer in green (right first time) or red.
  const gapEl = (key, ans) => (locked ? <span key={key} className={'ws-gap filled ' + (good ? 'ok' : 'bad')}>{ans}</span>
    : <span key={key} className="ws-gap" aria-label="празно място">{!isTest && value ? value : ' '}</span>);
  const sentence = (parts, ans) => parts.map((p, k) => (p.gap !== undefined ? gapEl('g' + k, ans) : <span key={k}>{p.t}</span>));
  const what = { letters: 'Допълване на липсващите букви.', translate: `Превод на ${L.adj}и с определителния член.`,
    bank: 'Подходяща дума от рамката. Всяка дума се използва само веднъж.', verbs: 'Глаголът в скобите в правилната форма.' }[t];
  const place = { letters: 'липсващите букви', translate: `думата с член`, bank: 'думата от рамката', verbs: 'формата на глагола' }[t];
  const done = S.seen.size;

  return (
    <section>
      <div className="qtop">
        <button className="iconbtn" onClick={onQuit} aria-label="Край на упражнението"><Icon name="close" /></button>
        <div className="qprog">
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={S.total} aria-valuenow={done}><i style={{ width: (done / S.total * 100) + '%' }} /></div>
          <div className="qmeta"><span>{done} от {S.total}</span><span className="ok">{S.firstOk} верни от първия опит</span></div>
        </div>
      </div>

      <div className="sheet ws">
        <div className="ws-task" lang={L.code}><span className="ws-n">{q.taskN}.</span> {task.title || q.sheetTitle}</div>
        <div className="ws-what">{what}<span className="ws-of"> {q.n + 1} от {q.of}</span></div>
        {t === 'bank' && (
          <div className="ws-bank" lang={L.code} aria-label="Думи за изреченията">
            {q.bank.map(b => <span key={b} className={'ws-chip' + (used.includes(b) ? ' used' : '')}>{b}</span>)}
          </div>
        )}
        {t === 'verbs' && task.example && (
          <div className="ws-example" lang={L.code}><span className="ws-ex-l">Пример:</span> {task.example.parts.map((p, k) => (p.gap !== undefined ? <b key={k}>{task.example.answer}</b> : <span key={k}>{p.t}</span>))} ({task.example.inf})</div>
        )}
        <div className={'ws-item ws-t-' + t} lang={t === 'translate' ? 'bg' : L.code}>
          {t === 'letters' && <>{q.pre}{locked ? <span className={'ws-gap filled ' + (good ? 'ok' : 'bad')}>{q.answer}</span> : <span className="ws-gap" aria-label="липсващи букви">{!isTest && value && value.length <= q.answer.length + 1 ? value : ' '}</span>}{q.post}</>}
          {t === 'translate' && q.word.bg.join(', ')}
          {(t === 'bank' || t === 'verbs') && <>{sentence(q.parts, q.answer)}{t === 'verbs' && <span className="ws-inf"> ({q.inf})</span>}</>}
        </div>
        {locked && (
          <div className="ws-after">
            {t === 'letters' && q.word && <div className="ws-bg">{q.word.bg.join(', ')}</div>}
            {t === 'translate' && <div className="ws-de" lang={L.code}>{q.word.art ? <span className={'a-' + q.word.art.replace("'", '')}>{q.word.art} </span> : null}{q.word.de}</div>}
            {(t === 'bank' || t === 'verbs') && q.bg && <div className="ws-bg"><Bg text={q.bg} /></div>}
            <button type="button" className="spk" onClick={() => hear(sheetSay(q))}><Icon name="speaker" size={18} /> Слушане</button>
          </div>
        )}
      </div>

      <div className="answer">
        {isTest ? (
          <div className="opts">
            {opts.list.map((x, i) => (
              <button key={x} type="button" lang={L.code} disabled={locked || !!picked[x]} onClick={() => choose(x)} className={['opt', picked[x] || '', used.includes(x) && !picked[x] ? 'used' : ''].join(' ')}>
                <span className="k">{i + 1}</span><span>{x}</span>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={submit} autoComplete="off">
            <div className="inrow">
              <input ref={inp} className={locked ? 'okin' : ''} type="text" value={value} readOnly={locked} autoCapitalize="off" autoCorrect="off" spellCheck="false" lang={L.code}
                enterKeyHint={locked ? 'next' : 'done'} onChange={e => { if (!st.current.locked) setValue(e.target.value); }}
                placeholder={place} aria-label={place[0].toUpperCase() + place.slice(1)} />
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
        <div className="fb bad">{fb.reveal ? <><b>Грешно.</b> Вярно е: <b>{opts ? opts.right : q.answer}</b></> : <b>{fb.msg}</b>}</div>
      )}
      {isTest && locked && <button ref={nextBtn} className="primary nextbtn" onClick={next}>Напред</button>}
    </section>
  );
}
