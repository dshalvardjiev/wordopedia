import { useEffect, useRef, useState } from 'react';
import { full } from '../lib/dictionary.js';
import { evaluate, options } from '../lib/match.js';
import { splitArticle } from '../lib/langs.js';
import { Icon, Spk } from './ui.jsx';
import { prepare } from '../lib/audio.js';
import Pic from './Pic.jsx';

export const TYPE = { n: 'съществително', v: 'глагол', a: 'прилагателно / наречие', o: 'друга дума' };
const FINE = (() => { try { return matchMedia('(pointer: fine)').matches; } catch (e) { return true; } })();

const artCls = a => 'a-' + a.replace("'", '');
// Article in its colour; "l'" joins the word without a space.
export const Art = ({ w }) => (w.art ? <><span className={artCls(w.art)}>{w.art}</span>{/'$/.test(w.art) ? '' : ' '}</> : null);
export function Pair({ w }) {
  const l = w.bg.map(x => x.replace(/\s*\(.*?\)/g, '')).filter((x, i, a) => a.indexOf(x) === i);
  return <><Art w={w} /><b>{w.de}</b>{w.pl ? <span className="pl"> (мн. ч. {w.pl})</span> : null} = {l.slice(0, 5).join(', ')}{l.length > 5 ? ', …' : ''}</>;
}
const XLabel = ({ L, text }) => { const m = splitArticle(L, text); return m.art ? <Art w={{ art: m.art }} /> : null; };
const Label = ({ L, text }) => { const m = splitArticle(L, text); return m.art ? <><XLabel L={L} text={text} />{m.word}</> : text; };

// say: automatic playback; hear: a tap on "Слушане" (counted for the listening achievements).
export default function Quiz({ L, dir, S, settings, words, say, hear, abase, ibase, onSettle, onNext, onQuit }) {
  const w = S.cur, isTest = settings.mode === 'test' || dir === 'art';
  const [opts] = useState(() => (isTest ? options(L, w, dir, words) : null));
  const [picked, setPicked] = useState({});
  const [locked, setLocked] = useState(false);
  const [fb, setFb] = useState(null);           // {kind:'ok'|'bad', ...}
  const [value, setValue] = useState('');
  const [hint, setHint] = useState('');
  const [shake, setShake] = useState(0);
  const st = useRef({ clean: true, cleanBefore: undefined, lastWrong: '', hint: 0, locked: false, firstPick: '' });
  const inp = useRef(null), nextBtn = useRef(null);
  // Decided when the question appears: after the answer the word counts as seen, which is not a repeat.
  const [again] = useState(() => S.seen.has(w.id));
  const answerText = dir === 'x-bg' ? w.bg[0] : full(w);

  useEffect(() => { prepare(abase, full(w)); if (dir === 'x-bg' && settings.autoSpeak) say(full(w)); }, []); // eslint-disable-line
  useEffect(() => { if (!isTest && FINE && inp.current) inp.current.focus(); }, []); // eslint-disable-line
  // Restart the shake animation on the same element; never re-create the field, or a phone keyboard would close.
  useEffect(() => { const el = inp.current; if (!shake || !el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }, [shake]);

  // How the answer went, for usage statistics: a hint or the shown answer, an earlier wrong try, a spelling slip.
  const outcome = warn => (st.current.hint >= answerText.length ? 'shown' : st.current.hint > 0 ? 'hint' : !st.current.clean ? 'wrong'
    : warn && /Правопис|изписване|главна буква/.test(warn) ? 'typo' : 'ok');
  function goNext() { if (st.current.locked) onNext(); }
  function lock() { st.current.locked = true; setLocked(true); }
  function showOk(warn, clean) {
    setFb({ kind: 'ok', clean, warn });
    if (settings.autoSpeak && dir !== 'x-bg') say(full(w));
    // No auto-advance: the learner reads the answer, listens to it and moves on with "Напред" (or Enter).
    setTimeout(() => nextBtn.current && nextBtn.current.focus({ preventScroll: true }), 20);
  }

  // ----- multiple choice and article buttons -----
  function choose(v) {
    if (st.current.locked || picked[v]) return;
    if (v === opts.right) {
      setPicked(p => ({ ...p, [v]: 'ok' })); lock();
      // With repeated tries (articles, free-answer format) the first wrong button is the confusion worth reporting.
      const clean = st.current.clean; onSettle(clean, { result: outcome(''), pick: st.current.firstPick || undefined }); showOk('', clean);
    } else if (settings.mode === 'test') {
      setPicked(p => ({ ...p, [v]: 'bad', [opts.right]: 'ok' })); lock();
      onSettle(false, { result: 'wrong', pick: v }); setFb({ kind: 'bad', reveal: true });
      setTimeout(() => nextBtn.current && nextBtn.current.focus({ preventScroll: true }), 20);
    } else {
      st.current.clean = false; if (!st.current.firstPick) st.current.firstPick = v;
      setPicked(p => ({ ...p, [v]: 'bad' })); setFb({ kind: 'bad', msg: 'Неверен отговор.' }); setShake(x => x + 1);
    }
  }

  // ----- typed answers -----
  function succeed(r) { lock(); const clean = st.current.clean; onSettle(clean, { result: outcome(r.warn) }); showOk(r.warn, clean); }
  function check(e) {
    e && e.preventDefault();
    if (st.current.locked) { goNext(); return; }
    if (!value.trim()) return;
    const r = evaluate(L, w, value, dir, settings.reqArt && L.articles.length > 0, words);
    if (r.ok) { succeed(r); return; }
    st.current.cleanBefore = st.current.clean; st.current.lastWrong = value; st.current.clean = false;
    setFb({ kind: 'bad', msg: r.msg }); setShake(x => x + 1);
    if (FINE && inp.current) inp.current.select();
  }

  function giveHint(all) {
    if (st.current.locked) return;
    st.current.clean = false; st.current.cleanBefore = false;
    st.current.hint = all ? answerText.length : Math.min(answerText.length, st.current.hint + 1);
    setHint(st.current.hint >= answerText.length ? `Отговор: ${answerText}. Упражнението продължава след въвеждането му.` : answerText.slice(0, st.current.hint) + ' …');
    if (FINE && inp.current) inp.current.focus();
  }
  function insert(ch) {
    if (st.current.locked) return;
    const el = inp.current, a = el && document.activeElement === el ? el.selectionStart : value.length, z = el && document.activeElement === el ? el.selectionEnd : a;
    const nv = value.slice(0, a) + ch + value.slice(z); setValue(nv);
    setTimeout(() => { try { el.focus({ preventScroll: true }); el.setSelectionRange(a + 1, a + 1); } catch (e) {} }, 0);
  }

  useEffect(() => {
    const onKey = e => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (e.key === 'Enter' && st.current.locked && tag !== 'BUTTON' && tag !== 'INPUT') { e.preventDefault(); goNext(); }
      else if (/^[1-4]$/.test(e.key) && tag !== 'INPUT' && opts && !st.current.locked) { const v = opts.list[+e.key - 1]; if (v) choose(v); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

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

      <div className="sheet">
        {again && <span className="badge">повторение</span>}
        {settings.pics && <Pic base={ibase} file={w.img} className="qpic" />}
        {dir === 'x-bg' && <><div className="big"><Art w={w} />{w.de}</div><div className="sub">{TYPE[w.type]}</div><Spk onClick={() => hear(full(w))} /></>}
        {dir === 'bg-x' && <><div className="big">{w.bg[0]}</div><div className="sub">{TYPE[w.type]}{w.type === 'n' && w.art && L.articles.length && settings.reqArt && settings.mode === 'open' ? ', с члена' : ''}</div></>}
        {dir === 'art' && <><div className="big"><span className="blank" aria-label="член" />{w.de}</div><div className="sub">{w.bg[0]}</div></>}
      </div>

      <div className="answer">
        {isTest ? (
          <div className={'opts' + (dir === 'art' ? ' arts' : '')}>
            {opts.list.map((x, i) => (
              <button key={x} type="button" disabled={locked || !!picked[x]} onClick={() => choose(x)}
                className={['opt', dir === 'art' ? artCls(x) : '', picked[x] || '', picked[x] === 'bad' && shake ? 'shake' : ''].join(' ')}>
                <span className="k">{i + 1}</span><span>{dir === 'bg-x' ? <Label L={L} text={x} /> : x}</span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <form className="inrow" onSubmit={check} autoComplete="off">
              <input ref={inp} className={locked ? 'okin' : ''} type="text" value={value} readOnly={locked}
                onChange={e => setValue(e.target.value)} placeholder={dir === 'bg-x' ? L.placeholder : 'отговор на български'} aria-label="Отговор" />
              {!locked && <button className="primary" type="submit">Проверка</button>}
            </form>
            {dir === 'bg-x' && L.keys.length > 0 && <div className="keys">{L.keys.map(k => <button key={k} type="button" disabled={locked} onMouseDown={e => e.preventDefault()} onClick={() => insert(k)}>{k}</button>)}</div>}
            <div className="helpers">
              <button className="ghost" type="button" disabled={locked} onClick={() => giveHint(false)}>Подсказка</button>
              <button className="ghost" type="button" disabled={locked} onClick={() => giveHint(true)}>Показване на отговора</button>
            </div>
            {hint && <div className="hinttxt">{hint}</div>}
          </>
        )}
      </div>

      {fb && fb.kind === 'ok' && (
        <div className="fb ok row">
          <div className="fbtxt">
            <b>{fb.clean ? 'Вярно.' : settings.retry ? 'Вярно, но с грешка или подсказка. Думата ще се появи пак.' : 'Вярно, но с грешка или подсказка.'}</b><br />
            <Pair w={w} />{fb.warn && <span className="note">{fb.warn}</span>}{w.note && <span className="note">{w.note}</span>}
          </div>
          {dir !== 'x-bg' && <Spk onClick={() => hear(full(w))} />}
        </div>
      )}
      {fb && fb.kind === 'bad' && (
        <div className={'fb bad' + (fb.reveal ? ' row' : '')}>
          {fb.reveal ? <><div className="fbtxt"><b>Грешно.</b> Вярно е:<br /><Pair w={w} />{w.note && <span className="note">{w.note}</span>}</div>{dir !== 'x-bg' && <Spk onClick={() => hear(full(w))} />}</>
            : <b>{fb.msg}</b>}
        </div>
      )}
      {locked && <button ref={nextBtn} className="primary nextbtn" onClick={goNext}>Напред</button>}
    </section>
  );
}
