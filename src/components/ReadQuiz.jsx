import { useEffect, useMemo, useRef, useState } from 'react';
import { readOptions } from '../lib/reading.js';
import { prepare } from '../lib/audio.js';
import { Icon } from './ui.jsx';

// Reading comprehension (reading.json): a short text on the ruled page, then its questions one by one, each answered
// by choosing (one try; a wrong choice shows the right answer). A tap on a sentence plays it; "Превод" shows the
// Bulgarian translation of the text. Not keyed by question: the translation stays open across a text's questions.
export default function ReadQuiz({ L, S, hear, abase, onSettle, onNext, onQuit }) {
  const q = S.cur;
  const t = useMemo(() => S.texts.find(x => x.id === q.text), [q.text]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = useMemo(() => readOptions(q), [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState({});
  const [locked, setLocked] = useState(false);
  const [showBg, setShowBg] = useState(false);
  const [shown, setShown] = useState({ qid: S.qid, text: q.text });
  const nextBtn = useRef(null);
  if (shown.qid !== S.qid) {
    if (shown.text !== q.text) setShowBg(false);
    setShown({ qid: S.qid, text: q.text });
    setPicked({}); setLocked(false);
  }
  useEffect(() => { t.lines.forEach(l => prepare(abase, l.text)); }, [t]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prepare(abase, q.q); }, [S.qid]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(v) {
    if (locked) return;
    const ok = v === q.right;
    setPicked(ok ? { [v]: 'ok' } : { [v]: 'bad', [q.right]: 'ok' });
    setLocked(true);
    onSettle(ok, ok ? { result: 'ok' } : { result: 'wrong', pick: v });
    setTimeout(() => nextBtn.current && nextBtn.current.focus({ preventScroll: true }), 20);
  }
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Enter' && locked && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); onNext(); }
      else if (/^[1-4]$/.test(e.key) && !locked) { const v = opts[+e.key - 1]; if (v) choose(v); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  const done = S.seen.size, ti = S.texts.indexOf(t);
  return (
    <section>
      <div className="qtop">
        <button className="iconbtn" onClick={onQuit} aria-label="Край на упражнението"><Icon name="close" /></button>
        <div className="qprog">
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={S.total} aria-valuenow={done}><i style={{ width: (done / S.total * 100) + '%' }} /></div>
          <div className="qmeta"><span>{done} от {S.total}</span><span className="ok">{S.firstOk} верни от първия опит</span></div>
        </div>
      </div>

      <div className="sheet rd">
        <div className="rd-title" lang={L.code}>{t.title}{S.texts.length > 1 && <span className="small"> {ti + 1} от {S.texts.length}</span>}</div>
        <div className="rd-text" lang={L.code}>
          {t.lines.map((l, j) => <span key={j}><button type="button" className="rd-line" onClick={() => hear(l.text)}>{l.text}</button>{' '}</span>)}
        </div>
        {showBg && <div className="rd-bg" lang="bg">{t.lines.map(l => l.bg).join(' ')}</div>}
        <div className="rd-tools">
          <button type="button" className="small-btn" aria-pressed={showBg} onClick={() => setShowBg(v => !v)}>{showBg ? 'Без превод' : 'Превод'}</button>
          <span className="small">Докосване на изречение или въпрос: слушане.</span>
        </div>
      </div>

      <div className="rd-q">
        <div className="rd-kind">{q.tf ? 'Вярно или невярно?' : `Въпрос ${q.n + 1}`}</div>
        <div className="rd-qde" lang={L.code}><button type="button" className="rd-line" onClick={() => hear(q.q)} aria-label={`${q.q} Слушане`}>{q.q}</button></div>
        {q.bg && <div className="rd-qbg">{q.bg}</div>}
      </div>
      <div className="answer">
        <div className="opts">
          {opts.map((x, i) => (
            <button key={x} type="button" lang={L.code} disabled={locked} onClick={() => choose(x)} className={['opt', picked[x] || ''].join(' ')}>
              <span className="k">{i + 1}</span><span>{x}{q.tf && <span className="muted"> ({x === 'Richtig' ? 'вярно' : 'невярно'})</span>}</span>
            </button>
          ))}
        </div>
      </div>
      {locked && (picked[q.right] === 'ok' && Object.keys(picked).length === 1
        ? <div className="fb ok"><b>Вярно.</b></div>
        : <div className="fb bad"><b>Грешно.</b> Вярно е: <b>{q.right}</b></div>)}
      {locked && <button ref={nextBtn} className="primary nextbtn" onClick={onNext}>Напред</button>}
    </section>
  );
}
