import { useEffect, useRef, useState } from 'react';
import { full } from '../lib/dictionary.js';
import { seedOf, pickGaps, tilesFor, tapTile, misspell, spanAt } from '../lib/spell.js';
import { prepare } from '../lib/audio.js';
import { Icon, Spk } from './ui.jsx';
import { Art, Pair, TYPE } from './Quiz.jsx';

const LETTER = /\p{L}/u;
// The word split at its spaces; each part stays on one line, so a long phrase wraps between words.
const parts = t => { let at = 0; return t.split(' ').map(text => { const p = { at, text }; at += text.length + 1; return p; }); };

// Spelling question, format gaps (letters filled from tiles) or errors (wrong letters tapped). Keyed by question: the
// gaps, tiles and mistakes are computed once from the question's seed. say: automatic playback; hear: a tap on "Слушане".
export default function SpellQuiz({ L, S, say, hear, abase, onSettle, onNext, onQuit }) {
  const w = S.cur, gapsFmt = S.info.fmt === 'gaps';
  const [q] = useState(() => {
    const seed = seedOf(w.id, S.startedAt, S.qid);
    if (!gapsFmt) return misspell(w, L, seed, S.others);
    const gaps = pickGaps(w.de, L, seed);
    return { gaps, tiles: tilesFor(w.de, gaps, L, seed) };
  });
  const [again] = useState(() => S.seen.has(w.id));
  // The ref is the answer's state (a second tap can come before the next render); the state only renders it.
  const R = useRef({ st: { filled: gapsFmt ? q.gaps.map(() => '') : [], sel: 0 }, used: [], bad: [], found: [], clean: true, done: false });
  const [view, setView] = useState(R.current);
  const [jolt, setJolt] = useState(null);
  const els = useRef({}), nextBtn = useRef(null);
  const show = patch => { R.current = { ...R.current, ...patch }; setView(R.current); };

  useEffect(() => { prepare(abase, full(w)); }, []); // eslint-disable-line
  // Shake after the render, so a changed class name does not drop the animation.
  useEffect(() => { const el = jolt && els.current[jolt.key]; if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }, [jolt]);
  useEffect(() => {
    const onKey = e => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (e.key === 'Enter' && R.current.done && tag !== 'BUTTON') { e.preventDefault(); onNext(); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  function finish(patch) {
    show({ ...patch, done: true });
    const clean = R.current.clean;
    onSettle(clean, { result: clean ? 'ok' : 'wrong' });
    say(full(w));
    setTimeout(() => nextBtn.current && nextBtn.current.focus({ preventScroll: true }), 20);
  }
  function wrong(key, list) { show({ clean: false, bad: list.includes(key) ? list : [...list, key] }); }
  function tapTileAt(k) {
    const r = R.current;
    if (r.done || r.used.includes(k)) return;
    const res = tapTile(w.de, q.gaps, r.st, q.tiles[k]);
    if (res.r === 'fill') { const patch = { st: res.st, used: [...r.used, k] }; if (res.done) finish(patch); else show(patch); return; }
    if (res.r === 'wrong') wrong(k, r.bad);
    setJolt({ key: 't' + k, n: Date.now() });
  }
  function pickBox(j) { const r = R.current; if (!r.done && !r.st.filled[j]) show({ st: { ...r.st, sel: j } }); }
  function tapLetter(i) {
    const r = R.current;
    if (r.done) return;
    const k = spanAt(q.spans, i);
    if (k < 0) { wrong(i, r.bad); setJolt({ key: 'l' + i, n: Date.now() }); return; }
    if (r.found.includes(k)) return;
    const found = [...r.found, k];
    if (found.length === q.spans.length) finish({ found }); else show({ found });
  }

  const v = view, text = gapsFmt ? w.de : q.shown;
  function cell(i, ch) {
    if (gapsFmt) {
      const j = q.gaps.indexOf(i);
      if (j < 0) return <span key={i}>{ch}</span>;
      const got = v.st.filled[j];
      return <button key={i} type="button" className={'sp-box' + (got ? ' full' : '') + (!v.done && v.st.sel === j ? ' sel' : '')}
        aria-label={got || 'празно поле'} onClick={() => pickBox(j)}>{got}</button>;
    }
    if (!LETTER.test(ch)) return <span key={i}>{ch}</span>;
    const k = spanAt(q.spans, i), hit = k >= 0 && v.found.includes(k);
    return <button key={i} type="button" ref={el => { els.current['l' + i] = el; }} className={'sp-l' + (hit ? ' found' : '') + (v.bad.includes(i) ? ' miss' : '')}
      onClick={() => tapLetter(i)}>{ch}</button>;
  }
  const answered = S.seen.size;
  return (
    <section>
      <div className="qtop">
        <button className="iconbtn" onClick={onQuit} aria-label="Край на упражнението"><Icon name="close" /></button>
        <div className="qprog">
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={S.total} aria-valuenow={answered}><i style={{ width: (answered / S.total * 100) + '%' }} /></div>
          <div className="qmeta"><span>{answered} от {S.total}</span><span className="ok">{S.firstOk} верни от първия опит</span></div>
        </div>
      </div>

      <div className="sheet">
        {again && <span className="badge">повторение</span>}
        <div className="sp-bg">{w.bg[0]}</div>
        <div className="sub">{TYPE[w.type]}</div>
        <div className={'sp-word' + (gapsFmt ? '' : ' sp-err')} lang={L.code}>
          <Art w={w} />
          {parts(text).map((p, n) => <span key={p.at}>{n > 0 && ' '}<span className="sp-part">{[...p.text].map((ch, j) => cell(p.at + j, ch))}</span></span>)}
        </div>
        {!gapsFmt && <div className="sp-count">Грешки: {q.spans.length}</div>}
        {!gapsFmt && v.done && <div className="sp-right">Правилно: <Art w={w} /><b>{w.de}</b></div>}
        <Spk onClick={() => hear(full(w))} />
      </div>

      {gapsFmt && <div className="sp-tiles">
        {q.tiles.map((ch, k) => (
          <button key={k} type="button" ref={el => { els.current['t' + k] = el; }} disabled={v.used.includes(k)}
            className={'sp-tile' + (v.used.includes(k) ? ' used' : '') + (v.bad.includes(k) ? ' bad' : '')} onClick={() => tapTileAt(k)}>{ch}</button>
        ))}
      </div>}

      {v.done && (
        <div className="fb ok">
          <b>{v.clean ? 'Вярно.' : S.retry ? 'Вярно, но с грешен опит. Думата ще се появи пак.' : 'Вярно, но с грешен опит.'}</b><br />
          <Pair w={w} />{w.note && <span className="note">{w.note}</span>}
        </div>
      )}
      {v.done && <button ref={nextBtn} className="primary nextbtn" onClick={onNext}>Напред</button>}
    </section>
  );
}
