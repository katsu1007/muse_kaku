/* 確認の流れ（採用フロー）— 読み取りの判定を「確定／類似／要確認」の3状態にそろえ、
 * 人の判断（採用・却下・種類の決定）を drawing.review に記録するための純粋関数群。
 * 設計：~/workspace/kaku/work/adoption/ADOPTION_DESIGN.md（村中さんの決め 2026-11-28：
 * 確定の初期状態＝器具は自動採用・区画は1タップ、読み直しの引き継ぎ＝器具だけ指紋の
 * 完全一致、同じ署名のまとめ判断＝可・反対証拠は常時表示）。
 *
 * このモジュールは案件・画面を知らない。材料（辞書の表示判定・typefix・部屋判定・
 * 縮尺の検証状態）は project.js が ctx として渡し、ここは状態の写し・キューの並び・
 * 指紋の引き継ぎだけを行う。判断が無い時は、呼び出し側の数字が従来と1つも変わらない
 * ことが前提（判断ゼロ不変は project.js 側の作りとテストで守る）。 */

/* 3状態の表示名 */
export const RV_LABEL = { confirmed: '確定', near: '類似', check: '要確認' };

/* プレビューのシンボルの表記：採用（確定）した物は「類似」にしない。
 * 採用した種類の名前（fixNames＝FIX_NAMES）を出し、種類が無い時は辞書のカテゴリ。
 * 未確定の物は今までどおり（検出はカテゴリ、類似は「類似」、不明は「不明」）。
 * 却下の物はプレビュー側で「却下」と描くので、ここの表記は使われない */
export function symPreviewLabel(s, rec, fixNames) {
  if (rec && rec.d === 'adopt') {
    const t = rec.t && rec.t !== 'other' && fixNames ? fixNames[rec.t] : null;
    return t || (s && s.category) || '';
  }
  if (!s) return '不明';
  return s.verdict === 'hit' ? (s.category || '') : s.verdict === 'near' ? '類似' : '不明';
}
/* 状態の並び順（悪い方から）。キューと束ねの見出しで使う */
export const RV_ORDER = { check: 0, near: 1, confirmed: 2 };

/* 辞書のカテゴリ → 器具の種類（「種類を変える」の候補の先頭に出すためだけの対応。
 * 対応が無いカテゴリは候補に出ないだけで、全種類の一覧から選べる）
 * キーがここにあるカテゴリは家具側の候補として確認リストに出る（project.js の
 * FURN_CAND_CATS）。値が null の物（エアコン・モニター）は見積の種類が無い
 * ため、種類を選ばずに採用はできない（project.js:2255 の if (!t) return）。
 * 確認リストで要確認として見せるだけの扱い */
export const CATEGORY_TYPE = {
  '洋式大便器': 'toilet', '和式便器': 'toilet', '小便器': 'urinal',
  '洗面器': 'counter', '手洗い': 'sink', '流し・SK': 'sink', '流し台': 'sink',
  '浴槽': 'bath', 'キッチン・洗濯設備': 'kitchen', '掃除流し': 'slop',
  'エアコン': null, 'モニター': null, '給水タンク': null,
};

/* ---------- 状態の写し（§1.1） ---------- */

/* 器具1件の状態。材料 e:
 * { edited, mine, shape: 'jbowl'|'promote'|null, verdict: 'hit'|'near'|'unknown',
 *   shapeBased, tankBand, urinalShape, basinShape, context,
 *   tfShown: 表示種別を変えたか, tfConfirm: 種類は元のまま＋要確認の印か }
 * 人が直した物（edited）と自分の辞書（mine）は人の判断済みとして null（キューに出さない） */
export function fixtureState(e) {
  if (!e) return 'check';
  if (e.edited || e.mine) return null;
  let st;
  if (e.shape === 'jbowl' || e.shape === 'promote') st = 'confirmed';       // 形の裏付け（和式の鉢・昇格の二重キー）
  else if (e.tfShown) st = e.verdict === 'unknown' ? 'check' : 'near';      // 表示種別を変えた物は類似、辞書不明＋ルールだけは要確認
  else if (e.verdict === 'hit') st = (e.shapeBased || e.tankBand || e.urinalShape || e.basinShape || e.context) ? 'confirmed' : 'near';
  else if (e.verdict === 'near') st = 'near';
  else st = 'check';                                                        // 辞書が不明
  if (e.tfConfirm && st === 'confirmed') st = 'near';                       // 「要確認」の印が付いた物は確定にしない
  return st;
}

/* 区画1件の状態。材料 f: { judge: 'room'|'hold'|'out'|'unknown', why: [...] }
 * 部屋でない（out）は null（キューに出さない） */
export function faceState(f) {
  if (!f) return 'check';
  if (f.judge === 'room') {
    const why = f.why || [];
    return why.some(w => w === '名前' || w === '器具' || w === 'ドア') ? 'confirmed' : 'near';
  }
  if (f.judge === 'hold') return 'near';
  if (f.judge === 'unknown') return 'check';
  return null;
}

/* ---------- 判断の記録（§3.1） ---------- */

export function emptyReview() { return { fx: {}, furn: {}, faces: {}, zones: {}, open: {}, wall: {}, fin: {} }; }
const sec = (review, name) => (review && review[name]) || {};
export function fxDecision(review, k) { return sec(review, 'fx')[k] || null; }
export function furnDecision(review, j) { return sec(review, 'furn')[j] || null; }
export function faceDecision(review, i) { return sec(review, 'faces')[String(i)] || null; }
/* 開口・壁・仕上げタグの判断（設計1：承認の記録を器具・家具・区画以外にも広げる。
 * キーはいずれも文字列。開口は 'run:<指紋>'（控除ラン）か 'cand:<通し番号>'（候補）。
 * 'run:<通し番号>' は旧来の位置キーで、読み直しの引き継ぎ（carryOpenDecisions）の
 * 入力だけが受け付ける（sw.102 の位置ずれバグの直し。キュー・控除・書き込みは指紋だけ） */
export function openDecision(review, k) { return sec(review, 'open')[k] || null; }
export function wallDecision(review, k) { return sec(review, 'wall')[k] || null; }
export function finDecision(review, k) { return sec(review, 'fin')[k] || null; }

/* 判断を書いた新しい review を返す（元の物は書き換えない） */
export function withFxDecision(review, k, rec) {
  const r = { ...emptyReview(), ...(review || {}) };
  const fx = { ...sec(r, 'fx') };
  if (rec) fx[k] = rec; else delete fx[k];
  return { ...r, fx };
}
export function withFurnDecision(review, j, rec) {
  const r = { ...emptyReview(), ...(review || {}) };
  const furn = { ...sec(r, 'furn') };
  if (rec) furn[j] = rec; else delete furn[j];
  return { ...r, furn };
}
export function withFaceDecision(review, i, rec) {
  const r = { ...emptyReview(), ...(review || {}) };
  const faces = { ...sec(r, 'faces') };
  if (rec) faces[String(i)] = rec; else delete faces[String(i)];
  return { ...r, faces };
}
export function withOpenDecision(review, k, rec) {
  const r = { ...emptyReview(), ...(review || {}) };
  const open = { ...sec(r, 'open') };
  if (rec) open[k] = rec; else delete open[k];
  return { ...r, open };
}
export function withWallDecision(review, k, rec) {
  const r = { ...emptyReview(), ...(review || {}) };
  const wall = { ...sec(r, 'wall') };
  if (rec) wall[k] = rec; else delete wall[k];
  return { ...r, wall };
}
export function withFinDecision(review, k, rec) {
  const r = { ...emptyReview(), ...(review || {}) };
  const fin = { ...sec(r, 'fin') };
  if (rec) fin[k] = rec; else delete fin[k];
  return { ...r, fin };
}

/* 却下された器具の番号の集合（数・部屋判定・縮尺の標本から外す時に使う） */
export function rejectedFxKeys(review) {
  const out = new Set();
  Object.entries(sec(review, 'fx')).forEach(([k, rec]) => { if (rec && rec.d === 'reject') out.add(+k); });
  return out;
}
/* 採用で決まった種類（無ければ null） */
export function adoptedFxType(review, k) {
  const rec = fxDecision(review, k);
  return rec && rec.d === 'adopt' ? (rec.t || null) : null;
}
/* 却下された開口の指紋の集合（控除から外す時に使う）。指紋が無い却下はここには
 * 入れない（位置キー 'run:<ri>' では照合しない。候補の採用でランが足されると ri が
 * ずれるため）。指紋の無い却下が書かれないことは、書き込み側（project.js の rvDecide）
 * と引き継ぎ（carryOpenDecisions。記録の fp を正規化する）で閉じている：控除ランは
 * openRunsOf 由来で常に a・b・len を持ち、openFingerprint が null になる物は
 * 判断として書かない */
export function rejectedOpenFingerprints(review) {
  const out = new Set();
  Object.entries(sec(review, 'open')).forEach(([k, rec]) => { if (rec && rec.d === 'reject' && rec.fp) out.add(rec.fp); });
  return out;
}

/* ---------- 指紋と引き継ぎ（§3.2・決め2=A） ---------- */

/* 器具の指紋：外形（mmに丸め）＋元の種類＋出どころ。完全一致だけが引き継ぎの条件 */
export function fxFingerprint(x) {
  if (!x || !x.b || x.b.length < 4) return null;
  return [...x.b.map(v => Math.round(v * 1000)), x.t || '', x.src || ''].join('|');
}
/* 家具側の候補の指紋：外形＋辞書の1位カテゴリ */
export function furnFingerprint(c, category) {
  if (!c || !c.b || c.b.length < 4) return null;
  return [...c.b.map(v => Math.round(v * 1000)), category || ''].join('|');
}
/* 開口の指紋：両端（mmに丸め）＋種類＋幅（mmに丸め）。ランと候補で同じ形の物が
 * あっても、呼び出し側（carryOpenDecisions）が 'run:' / 'cand:' の接頭辞を付けて
 * 別の指紋空間にする。ty（ラン：'d' など）か kind（候補：'door' など）のどちらか */
export function openFingerprint(x) {
  if (!x || !x.a || !x.b || x.a.length < 2 || x.b.length < 2 || typeof x.len !== 'number') return null;
  return [...x.a.map(v => Math.round(v * 1000)), ...x.b.map(v => Math.round(v * 1000)), x.ty || x.kind || '', Math.round(x.len * 1000)].join('|');
}
/* 壁の指紋：面の辺の両端（mmに丸め）。両端の順番はそろえる（同じ辺が2つの面に
 * 出ても同じ指紋になる）。review.wall のキーは 'wall:' + この指紋。
 * 設計3（js/legendtype.js の measureWalls）と同じ考え方 */
export function wallFingerprint(a, b) {
  if (!a || !b || a.length < 2 || b.length < 2) return null;
  const am = a.map(v => Math.round(v * 1000)), bm = b.map(v => Math.round(v * 1000));
  const key = (am[0] < bm[0] || (am[0] === bm[0] && am[1] <= bm[1])) ? [...am, ...bm] : [...bm, ...am];
  return key.join('|');
}

/* 確信度の3段（設計2）。材料: { verdict: 'hit'|'near'|'unknown', score, secondScore,
 *   evidence: 証拠の配列（または件数） }。接戦ルール（0.90以上でも2位との差が0.05未満
 *   なら確定にしない）をここでも使う。
 *   'confirmed'：証拠が2つ以上そろい、2位との差が十分ある物
 *   'question'：1位はあるが2位との差が小さい、または証拠が1つだけの物
 *   'dropped'：証拠が無く候補にもならない物（提案にも質問にも出さない）
 * fixtureState（confirmed/near/check）との対応：confirmed→confirmed、near→question、
 * check→question または dropped（決して confirmed にはならない） */
export function confidenceTier({ verdict, score, secondScore, evidence } = {}) {
  const evN = Array.isArray(evidence) ? evidence.length : (typeof evidence === 'number' ? evidence : 0);
  const close = typeof score === 'number' && typeof secondScore === 'number' && secondScore > 0 && score - secondScore < 0.05;
  if (evN === 0 && verdict !== 'hit' && verdict !== 'near') return 'dropped';
  if (close) return 'question';
  if (evN >= 2) return 'confirmed';
  return 'question';
}

/* 読み直しの引き継ぎ。古い判断（oldReview・材料は oldFx/oldFurnVerdicts）から、
 * 新しい読み取り（newFx / newFurnVerdicts）に指紋が完全一致した物だけを移す。
 * 同じ指紋がどちらかで2件以上ある時は、どれのことか決められないので引き継がない。
 * oldFurnVerdicts / newFurnVerdicts: [{ j, b, category }]（symList の家具側の材料）
 * 戻り値: { fx: {k: rec}, furn: {j: rec}, adoptFurn: [{ j, t, b }] }
 *   家具側の「採用」は、新しい器具として足す指示（adoptFurn）で返す。ただし新しい
 *   読み取りで既に器具として拾われていたら（昇格など）、器具側の判断として移す */
export function carryFixtureDecisions(oldReview, oldFx, oldFurnVerdicts, newFx, newFurnVerdicts) {
  const out = { fx: {}, furn: {}, adoptFurn: [] };
  if (!oldReview) return out;
  const group = (items, fpOf) => {
    const m = new Map();
    items.forEach((it, idx) => { const fp = fpOf(it, idx); if (!fp) return; if (!m.has(fp)) m.set(fp, []); m.get(fp).push(idx); });
    return m;
  };
  /* 器具側 */
  const oldFxByFp = group(oldFx || [], (x, k) => fxFingerprint(x));
  const newFxByFp = group(newFx || [], x => fxFingerprint(x));
  Object.entries(sec(oldReview, 'fx')).forEach(([k, rec]) => {
    if (!rec) return;
    const x = (oldFx || [])[+k]; if (!x) return;
    const fp = rec.fp || fxFingerprint(x); if (!fp) return;
    const olds = (oldFxByFp.get(fp) || []).filter(i => sec(oldReview, 'fx')[i]);
    const news = newFxByFp.get(fp) || [];
    if (olds.length !== 1 || news.length !== 1) return;   // 複数候補は引き継がない
    out.fx[news[0]] = { ...rec };
  });
  /* 家具側（判断のキーはクラスタ番号 j で、材料の配列の添字とは限らない） */
  const oldFurnByFp = group(oldFurnVerdicts || [], v => furnFingerprint(v, v.category));
  const newFurnByFp = group(newFurnVerdicts || [], v => furnFingerprint(v, v.category));
  Object.entries(sec(oldReview, 'furn')).forEach(([j, rec]) => {
    if (!rec) return;
    const v = (oldFurnVerdicts || []).find(q => q.j === +j); if (!v) return;
    const fp = rec.fp || furnFingerprint(v, v.category); if (!fp) return;
    const olds = (oldFurnByFp.get(fp) || []).filter(i => sec(oldReview, 'furn')[(oldFurnVerdicts || [])[i].j]);
    const news = newFurnByFp.get(fp) || [];
    if (olds.length !== 1 || news.length !== 1) return;
    const nv = (newFurnVerdicts || [])[news[0]];
    if (rec.d === 'adopt') {
      /* 新しい読み取りで同じ外形の器具が既にあれば、器具側の判断として移す */
      const bb = nv.b.map(n => Math.round(n * 1000)).join(',');
      const sameFx = (newFx || []).findIndex(x => x && x.b && x.b.map(n => Math.round(n * 1000)).join(',') === bb);
      if (sameFx >= 0 && !out.fx[sameFx]) out.fx[sameFx] = { d: 'adopt', t: rec.t, at: rec.at };
      else out.adoptFurn.push({ j: nv.j, t: rec.t, b: nv.b });
    } else {
      out.furn[nv.j] = { ...rec };
    }
  });
  return out;
}

/* 開口の読み直しの引き継ぎ（設計1・決め2=A を開口にも広げる）。
 * oldReview.open のキー：ラン側は 'run:<旧ラン配列の添字>'（旧来の位置キー）か
 * 'run:<指紋>'（新しい指紋キー）の両方を受け付ける。候補側は 'cand:<旧候補配列の
 * 添字>'（位置キーのまま）。形の指紋（openFingerprint）の完全一致＋両側とも一意の
 * 時だけ移す。ランと候補は別々の指紋空間（指紋に 'run:' / 'cand:' の接頭辞を付ける）
 * なので、同じ形のランと候補が混ざることはない。仕上げタグと区画と同じく、壁の判断は
 * ここでは引き継がない（壁の形の指紋は設計3の型付けと一緒に決める）。
 * 戻り値: { open: {key: rec} }（ラン側のキーは必ず 'run:<指紋>'、候補側のキーは
 * 'cand:<新添字>'）。ラン側の記録は、判断に使った指紋を rec.fp に正規化して返す
 * （rec.fp が無い古い却下も、指紋で照合できる形で引き継ぐため） */
export function carryOpenDecisions(oldReview, oldRuns, oldCands, newRuns, newCands) {
  const out = { open: {} };
  if (!oldReview) return out;
  const group = (items, prefix) => {
    const m = new Map();
    (items || []).forEach((it, idx) => {
      const fp = openFingerprint(it); if (!fp) return;
      const key = prefix + fp;
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(idx);
    });
    return m;
  };
  const oldRunByFp = group(oldRuns, 'run:'), newRunByFp = group(newRuns, 'run:');
  const oldCandByFp = group(oldCands, 'cand:'), newCandByFp = group(newCands, 'cand:');
  const oldOpen = sec(oldReview, 'open');
  Object.entries(oldOpen).forEach(([k, rec]) => {
    if (!rec) return;
    const isRun = k.startsWith('run:'), isCand = k.startsWith('cand:');
    if (!isRun && !isCand) return;   // 種別が分からないキーは引き継がない
    if (isCand) {
      /* 候補側は従来どおり：位置キーで照合し、出力も位置キー */
      const idx = Number(k.slice(5));
      if (!Number.isInteger(idx) || idx < 0) return;
      const x = (oldCands || [])[idx]; if (!x) return;
      const fp = rec.fp || openFingerprint(x); if (!fp) return;
      const key = 'cand:' + fp;
      const olds = (oldCandByFp.get(key) || []).filter(i => oldOpen['cand:' + i]);
      const news = newCandByFp.get(key) || [];
      if (olds.length !== 1 || news.length !== 1) return;   // 複数候補は引き継がない
      out.open['cand:' + news[0]] = { ...rec };
      return;
    }
    /* ラン側：入力は位置キー 'run:<整数>' と指紋キー 'run:<指紋>' の両方を受け付ける。
     * rec.fp があればそれを優先し、無ければ位置キーなら旧ラン配列の添字から、
     * 指紋キーならキーそのものから指紋を取る。出力は必ず指紋形 'run:<指紋>' */
    const suffix = k.slice(4);
    let fp = rec.fp || null;
    if (!fp) {
      if (/^\d+$/.test(suffix)) {
        const x = (oldRuns || [])[+suffix]; if (!x) return;
        fp = openFingerprint(x);
      } else {
        fp = suffix;   // 指紋形のキーそのもの
      }
    }
    if (!fp) return;
    const key = 'run:' + fp;
    /* 旧側の同指紋ランで判断を持つ物の件数（位置キー・指紋キーのどちらでも数える。
     * 内壁の両側のように同指紋のランが2件ある時は、1つの指紋キー判断が両方を覆う
     * ため2件になり、両側とも一意の条件で引き継がない） */
    const olds = (oldRunByFp.get(key) || []).filter(i => oldOpen['run:' + i] || oldOpen[key]);
    const news = newRunByFp.get(key) || [];
    if (olds.length !== 1 || news.length !== 1) return;   // 複数候補は引き継がない
    out.open[key] = rec.fp ? { ...rec } : { ...rec, fp };
  });
  return out;
}

/* 壁の読み直しの引き継ぎ（設計3・決め2=A を壁にも広げる）。
 * oldReview.wall のキー 'wall:<指紋>' を、形の指紋（wallFingerprint）の
 * 完全一致＋両側とも一意の時だけ移す。oldWalls / newWalls は指紋の配列
 * （または {fp} の配列）。壁の判断は、読み直しで辺が1本でも増減すると
 * 指紋が変わるため、移らないことがある（その時は質問に戻る）。
 * 戻り値: { wall: {key: rec} } */
export function carryWallDecisions(oldReview, oldWalls, newWalls) {
  const out = { wall: {} };
  if (!oldReview) return out;
  const fpsOf = items => (items || []).map(x => typeof x === 'string' ? x : (x && x.fp) || null).filter(Boolean);
  const count = arr => { const m = new Map(); arr.forEach(fp => m.set(fp, (m.get(fp) || 0) + 1)); return m; };
  const oldCount = count(fpsOf(oldWalls)), newCount = count(fpsOf(newWalls));
  Object.entries(sec(oldReview, 'wall')).forEach(([k, rec]) => {
    if (!rec || !k.startsWith('wall:')) return;
    const fp = k.slice(5);
    if (!fp) return;
    if ((oldCount.get(fp) || 0) !== 1 || (newCount.get(fp) || 0) !== 1) return;   // 複数候補は引き継がない
    out.wall[k] = { ...rec };
  });
  return out;
}

/* ---------- 過去の判定（チェックパック）との照合 ---------- */

/* 家具側の過去判定の照合キー：外形（mmに丸め）だけ。辞書のカテゴリは「判定そのもの」
 * で、辞書が育つと変わってしまう（例：三井屋 U5〜U7 は判定当時「小便器」、今は水栓の
 * 特徴で「洗面器」と読まれる）ため、指紋（furnFingerprint）とは別に、物そのものを
 * 指すキーとして外形だけを使う。一致の安全は「両側とも一意」の条件で守る */
export function pastFurnKey(c) {
  if (!c || !c.b || c.b.length < 4) return null;
  return c.b.map(v => Math.round(v * 1000)).join('|');
}

/* 過去の判定（js/pastverdicts.js の一覧）と、今の読み取りの未判断の項目を照合する。
 * pastList: [{ kind: 'fx'|'furn', fp, d: 'adopt'|'reject', t?, ref }]
 *   fx の fp は fxFingerprint、furn の fp は pastFurnKey で作った物。
 * fxItems: [{ k, fp }]、furnItems: [{ j, key, b, category }]
 * 完全一致＋両側とも一意の時だけ決着させる。過去側で同じ指紋に違う判断が
 * 2つある物、今の読み取りで同じ指紋が2件ある物は、どれのことか決められないので
 * 自動にしない（読み直しの引き継ぎと同じ安全側の規律）。
 * 戻り値: { fx: {k: {d, t, ref}}, furn: {j: {d, ref}}, adoptFurn: [{j, t, b, ref, category}] } */
export function matchPastVerdicts(pastList, fxItems, furnItems) {
  const out = { fx: {}, furn: {}, adoptFurn: [] };
  const pastBy = (kind) => {
    const m = new Map();
    (pastList || []).filter(p => p && p.kind === kind && p.fp).forEach(p => {
      if (!m.has(p.fp)) { m.set(p.fp, p); return; }
      const q = m.get(p.fp);
      if (q && (q.d !== p.d || (q.t || null) !== (p.t || null))) m.set(p.fp, null);   // 判断が割れている指紋は使わない
    });
    return m;
  };
  const uniq = (items, keyOf) => {
    const m = new Map();
    (items || []).forEach(it => { const fp = keyOf(it); if (!fp) return; if (!m.has(fp)) m.set(fp, []); m.get(fp).push(it); });
    return m;
  };
  const pastFx = pastBy('fx'), pastFurn = pastBy('furn');
  const curFx = uniq(fxItems, it => it.fp), curFurn = uniq(furnItems, it => it.key);
  for (const [fp, p] of pastFx) {
    if (!p) continue;
    const cur = curFx.get(fp) || [];
    if (cur.length !== 1) continue;
    out.fx[cur[0].k] = { d: p.d, t: p.t || null, ref: p.ref || null };
  }
  for (const [fp, p] of pastFurn) {
    if (!p) continue;
    const cur = curFurn.get(fp) || [];
    if (cur.length !== 1) continue;
    const it = cur[0];
    if (p.d === 'adopt') out.adoptFurn.push({ j: it.j, t: p.t, b: it.b, ref: p.ref || null, category: it.category || null });
    else out.furn[it.j] = { d: 'reject', ref: p.ref || null };
  }
  return out;
}

/* ---------- 種類を変える候補（§2.2） ---------- */

/* 候補の並び：辞書の1位・2位の種類 → 接戦の時は洗面器・手洗い → 残りの全種類。
 * allTypes は呼び出し側（FIX_NAMES のキー）から渡す。'器具ではない' は却下として
 * 呼び出し側が別に置くので、ここには入れない */
export function typeCandidates(e, allTypes) {
  const out = [];
  const push = t => { if (t && !out.includes(t)) out.push(t); };
  if (e) {
    push(CATEGORY_TYPE[e.category]);
    push(CATEGORY_TYPE[e.second]);
    if (typeof e.score === 'number' && typeof e.secondScore === 'number' && e.secondScore > 0 && e.score - e.secondScore < 0.05) {
      push('counter'); push('sink');
    }
  }
  (allTypes || []).forEach(push);
  return out;
}

/* ---------- キューの組み立て（§2.1・§2.3） ---------- */

const r2 = v => (typeof v === 'number' && v > 0) ? Math.round(v * 100) / 100 : null;

/* 疎な小記号の候補（js/sparsecand.js）の「根拠」の文。辞書の形判定はしていない
 * ことを正直に書く。文字が根拠の物（エアコン・モニター）は文字も書く */
function sparseFurnReason(sparse) {
  if (sparse === 'ac-wall' || sparse === 'ac-big') return '「AC」の文字が近くにあり、閉じた輪郭と寸法の帯で拾った候補です（辞書の形判定はしていません）';
  if (sparse === 'monitor') return '「モニター」の文字が近くにあり、閉じた輪郭と寸法の帯で拾った候補です（辞書の形判定はしていません）';
  return '閉じた輪郭と寸法の帯だけで拾った候補です（辞書の形判定はしていません）';
}

/* 器具の「根拠」と「反対証拠」の文。材料は symList の表示判定＋typefix */
function fxReason(e, fixNames) {
  const nm = t => fixNames[t] || t;
  const parts = [];
  if (e.shape === 'jbowl') parts.push('和式の鉢の形で検出');
  else if (e.shape === 'promote') parts.push('形の判定が単独で確定し、便所・湯沸室の中にあります');
  else if (e.verdict === 'hit') parts.push(`辞書は「${e.category}」${e.score ? ` ${r2(e.score)}` : ''}で検出`);
  else if (e.verdict === 'near') parts.push(`辞書は「${e.category}」${e.score ? ` ${r2(e.score)}` : ''}で類似`);
  else parts.push('辞書では分かりませんでした');
  if (e.capped) parts.push('寸法だけで当てた物です');
  if (e.tfShown && e.shown && e.shown !== e.t) parts.push(`表示は${nm(e.shown)}に直しています${e.tfReason ? `（${e.tfReason}）` : ''}`);
  if (e.tfConfirm) parts.push(e.tfRule === 'basin-kind' && e.tfReason ? e.tfReason : '種類に「要確認」の印が付いています');
  return parts.join('。');
}
function fxCounter(e) {
  const parts = [];
  if (e.second) parts.push(`2位は「${e.second}」${e.secondScore ? ` ${r2(e.secondScore)}` : ''}`);
  if (typeof e.score === 'number' && typeof e.secondScore === 'number' && e.secondScore > 0 && e.score - e.secondScore < 0.05) parts.push('1位と2位が接戦です');
  if (e.sizeVeto) parts.push(`大きさが合わない印（${e.sizeVeto}）が付いています`);
  if (e.tfShown && e.category && CATEGORY_TYPE[e.category] && e.shown && CATEGORY_TYPE[e.category] !== e.shown) parts.push(`辞書の種類と表示の種類が食い違っています`);
  return parts.join('。');
}

/* 区画の「根拠」の文 */
function faceReason(f) {
  const why = (f.why || []).join('・');
  if (f.judge === 'room') return f.supp ? `補足区画：部屋らしい（${why || '根拠なし'}）` : `部屋らしい（${why || '根拠なし'}）`;
  if (f.judge === 'hold') return `保留（${why || '根拠なし'}）`;
  if (f.judge === 'unknown') return (f.why || []).includes('ラベル帯') ? '表のラベル帯かもしれません' : '部屋かどうか根拠がありません';
  return '';
}

/* ctx:
 * { fixtures: [{ k, b, t, shown, countable, ...fixtureState の材料, decision }],
 *   furn:     [{ j, b, category, score, second, secondScore, sizeVeto, decision }],
 *   faces:    [{ i, supp, judge, why, area, name, decision, off, inRoom }],
 *   opens:    [{ idx, kind: 'window'|'door'|'gap'|'overlay', cx, cy, len, a, b, ev, why, decision, fp, typeName, typeTag }],
 *   openRuns: [{ fi, ty, len, a, b, ev, src, decision, fp, typeName, typeTag }],
 *   opentype: [{ key: 'cand:<idx>'|'run:<指紋>', kind, len, b, state, typeName, typeTag, reason, counter, ask, decision }],
 *   wall:     [{ key: 'band:<mm>', band, keys: ['wall:<指紋>', ...], b, state, typeName, typeTag, reason, counter, ask, decision }],
 *   fin:      [{ tagName, roomId, roomName, src: 'table', state: 'near', why, legendIdx, key, b, decision }],
 *   finUnmatched: [{ text, why, legendIdx, table }],
 *   fixNames: { type: 表示名 }, countableTypes: [明細に効く種類] }
 * 戻り値: { rows, remaining, done, tiers: { money, later, questions },
 *   counts: { fx, furn, face, fin, wall, opentype, dropped, questions }, finUnmatched: [...] }
 *   rows: [{ type:'item', item } | { type:'group', ... }]（並び順どおり）
 *   item: { kind, key, state, title, reason, counter, b, area, sig, decision, money, typeTag }
 *   typeTag: 型の表示（型名の文字列／'none'＝型なし（赤文字で出す）／null＝型の対象外（切れ目など））。
 *     open／openrun の行は、決まった型があれば題名にも型名を付ける。
 *   remaining: 未判断の件数（行数ではなく件数。束ねの中身も数える）
 *   done: 判断済みの一覧（取り消しのために出す。walltype の done は keys も持つ）
 *   counts.dropped: 補足区画（supp）で judge が 'unknown' のためキューから外した件数
 *   counts.wall / counts.opentype: 壁・開口の型の質問の件数（設計3）
 *   counts.questions / tiers.questions: ask を持つ未判断の行の件数 */

/* 開口の種類の表示名（review.js 内で決める。設計2の質問の選択肢と共用） */
const OPEN_KIND_LABEL = { window: '窓', door: 'ドア', gap: '切れ目', overlay: '開口' };
const OPEN_ASK_BASE = [['door', 'ドア'], ['window', '窓'], ['gap', '切れ目']];
/* 開口の候補の質問：検出した種類を先頭にした3択。'overlay'（重ね開口）の時は
 * 種類が決まっていないので 'gap'（切れ目）を先頭にする。「分からない」は答えずに
 * 残す（新しい判断値は作らない。洗面台／手洗器の二択と同じ扱い） */
function openAsk(kind) {
  const first = kind === 'overlay' ? 'gap' : kind;
  const head = OPEN_ASK_BASE.find(([v]) => v === first) || ['gap', '切れ目'];
  return [head, ...OPEN_ASK_BASE.filter(([v]) => v !== first)];
}
/* 開口の両端 a・b から外形の箱を作る（キュー行の b。タップで飛ぶ場所のため） */
function openBox(o) {
  if (!o || !o.a || !o.b || o.a.length < 2 || o.b.length < 2) return null;
  return [Math.min(o.a[0], o.b[0]), Math.min(o.a[1], o.b[1]), Math.max(o.a[0], o.b[0]), Math.max(o.a[1], o.b[1])];
}
/* 幅を10cmに丸める（sig 用。10cm違いは同じ物とみなして束ねる） */
const len10 = len => Math.round((typeof len === 'number' ? len : 0) * 10) / 10;
export function buildReviewQueue(ctx) {
  const fixNames = (ctx && ctx.fixNames) || {};
  const countable = new Set((ctx && ctx.countableTypes) || []);
  const items = [];
  const done = [];
  let dropped = 0;   // 補足区画で judge 'unknown' のためキューから外した件数
  /* 器具 */
  for (const e of (ctx && ctx.fixtures) || []) {
    const st = fixtureState(e);
    if (e.decision) { done.push({ kind: 'fx', key: e.k, state: st, decision: e.decision, title: `器具 ${fixNames[e.decision.t || e.shown || e.t] || e.shown || e.t || ''}` }); continue; }
    if (!st) continue;
    if (st === 'confirmed') continue;   // 確定の器具は自動採用（決め1=B）。キューには出ない
    items.push({
      kind: 'fx', key: e.k, state: st, b: e.b || null, money: true,
      title: `器具 ${fixNames[e.shown || e.t] || e.shown || e.t || '不明'}`,
      reason: fxReason(e, fixNames), counter: fxCounter(e),
      countable: countable.has(e.shown || e.t),
      /* 洗面台か手洗器か（タイプ補正ルール18）の物は、要確認リストで種類を直接聞く
       * （kaku_generation からの取り込み・2026-12-02） */
      ask: e.tfRule === 'basin-kind' ? [['counter', '洗面台'], ['sink', '手洗器']] : null,
      sig: ['fx', st, e.shown || e.t || '', e.category || '', r2(e.score) || '', e.second || '', r2(e.secondScore) || '', e.sizeVeto || '', e.tfRule || '', e.capped ? 'cap' : ''].join('|'),
    });
  }
  /* 家具側の候補（辞書が衛生器具に当たった物だけが材料として渡ってくる） */
  for (const e of (ctx && ctx.furn) || []) {
    /* 疎な小記号の候補（js/sparsecand.js）は「要確認」止まり：状態も要確認にし、
     * 根拠は正直に書く（辞書の形判定はしていない。文字が根拠の物は文字も書く） */
    const st = e.state === 'check' ? 'check' : 'near';
    if (e.decision) { done.push({ kind: 'furn', key: e.j, state: st, decision: e.decision, title: `家具の候補 ${e.category || ''}` }); continue; }
    items.push({
      kind: 'furn', key: e.j, state: st, b: e.b || null, money: true,
      title: `家具の中の候補 ${e.category || ''}`,
      reason: e.sparse ? sparseFurnReason(e.sparse) : fxReason({ verdict: 'near', ...e }, fixNames),
      counter: e.sparse ? '' : fxCounter(e),
      countable: countable.has(CATEGORY_TYPE[e.category]),
      sig: ['furn', st, e.category || '', r2(e.score) || '', e.second || '', r2(e.secondScore) || '', e.sizeVeto || '', e.sparse ? 'sparse' : ''].join('|'),
    });
  }
  /* 区画 */
  for (const f of (ctx && ctx.faces) || []) {
    if (f.decision) { done.push({ kind: 'face', key: f.i, state: faceState(f), decision: f.decision, title: f.name || `区画 ${f.i}` }); continue; }
    if (f.off || f.inRoom) continue;
    if (f.supp && f.judge !== 'room' && f.judge !== 'hold') { if (f.judge === 'unknown') dropped++; continue; }   // 補足は部屋らしい物だけ（不明な断片は数えない）
    const base = faceState(f);
    if (!base) continue;
    /* 名前の候補（amb）：文字が境界線の上にあって隣の区画と割れた名前。
     * 確定の区画でも要確認として候補付きで出す（未確定を確定しない） */
    const amb = (f.amb || []).filter(Boolean);
    const st = amb.length ? 'check' : base;
    if (!f.supp && st === 'confirmed') continue;   // 確定の区画は今までどおりタップで部屋にする（キューに出さない）
    items.push({
      kind: 'face', key: f.i, state: st, b: f.b || null, area: f.area || 0, supp: !!f.supp, money: false,
      title: (f.name || (f.supp ? `補足区画 ${f.i}` : `区画 ${f.i}`)) + (amb.length ? `（候補：${amb.join('・')}）` : ''),
      reason: amb.length ? `名前の候補「${amb.join('・')}」が隣の区画と割れています。文字が境界線の上にあるため、どちらか決められません` : faceReason(f), counter: (f.why || []).includes('ラベル帯') ? '表の一部かもしれません' : '',
      sig: ['face', st, f.supp ? 'supp' : 'eng', f.judge || '', (f.why || []).join('+')].join('|') + (amb.length ? '|amb:' + amb.join('+') : ''),
    });
  }
  /* 開口の候補（js/openings.js の candidates）。数量には触らない提案で、種類を
   * 質問として聞く。state は 'check'（要確認）。「分からない」は答えずに残す。
   * 型だけ決まって種類が未決定の記録（d:'adopt' で t が無い物）は、種類の質問
   * としてはまだ未判断（done には入れない）。型の行は opentype 側に出る */
  for (const o of (ctx && ctx.opens) || []) {
    const title = `開口の候補 ${OPEN_KIND_LABEL[o.kind] || '開口'} 幅 ${o.len}m`;
    const titleWithType = o.typeName ? `${title}（型：${o.typeName}）` : title;
    if (o.decision && (o.decision.d !== 'adopt' || o.decision.t)) { done.push({ kind: 'open', key: o.idx, state: 'check', decision: o.decision, title: titleWithType }); continue; }
    items.push({
      kind: 'open', key: o.idx, state: 'check', b: openBox(o), money: true, countable: true,
      title,
      reason: o.why ? (o.ev ? `${o.why}（${o.ev}）` : o.why) : (o.ev || ''),
      counter: '',
      ask: openAsk(o.kind),
      typeTag: o.typeTag !== undefined ? o.typeTag : null,
      sig: ['open', o.kind || '', o.ev || '', len10(o.len)].join('|'),
    });
  }
  /* 開口の控除ラン（今自動で壁面積から引いている確かな物）。承認待ちの提案として
   * キューに出し、誤りなら却下できるようにする。state は 'confirmed' で、判断が
   * 無ければ従来どおり引いたまま（判断ゼロ不変）。型が決まっている物は題名にも出す */
  for (const [ri, r] of ((ctx && ctx.openRuns) || []).entries()) {
    const title = `開口の控除 幅 ${r.len}m`;
    const titleWithType = r.typeName ? `${title}（型：${r.typeName}）` : title;
    if (r.decision) { done.push({ kind: 'openrun', key: ri, state: 'confirmed', decision: r.decision, title: titleWithType }); continue; }
    items.push({
      kind: 'openrun', key: ri, state: 'confirmed', b: openBox(r), money: true, countable: true,
      title,
      reason: (r.ev ? `根拠：${r.ev}。` : '') + '自動で壁面積から引いています。誤りなら却下してください',
      counter: '',
      ask: null,
      typeTag: r.typeTag !== undefined ? r.typeTag : null,
      sig: ['openrun', r.ty || '', r.src || '', len10(r.len)].join('|'),
    });
  }
  /* 開口の型の質問（設計3・js/legendtype.js）。種類の質問（open／openrun）とは
   * 別の行で、型だけを聞く。同じ署名（種類・状態・型名）の物は束ねる（sig に
   * キーは入れない。何百件の質問を並べないため）。型の採用で控除が動くことが
   * ある（窓の高さ winH）ため money: true。判断済み（型を決めた物）は done に出す */
  for (const o of (ctx && ctx.opentype) || []) {
    const title = o.title || `開口の型 ${OPEN_KIND_LABEL[o.kind] || '開口'} 幅 ${o.len}m`;
    if (o.decision) { done.push({ kind: 'opentype', key: o.key, state: o.state, decision: o.decision, title: o.typeName ? `${title}（型：${o.typeName}）` : title }); continue; }
    items.push({
      kind: 'opentype', key: o.key, state: o.state, b: o.b || null, money: true, countable: true,
      title,
      reason: o.reason || '',
      counter: o.counter || '',
      ask: o.ask || null,
      typeTag: o.typeTag !== undefined ? o.typeTag : 'none',
      sig: ['opentype', o.kind || '', o.state || '', o.typeName || ''].join('|'),
    });
  }
  /* 壁の型の質問（設計3）。1つの帯が1行で、keys はその帯の壁の指紋（'wall:<指紋>'）。
   * 壁の型は金額を動かさないので money: false。帯の全部の壁が判断済みの時は done に出す */
  for (const w of (ctx && ctx.wall) || []) {
    const title = w.title || `壁の型（測った距離 ${w.band}mm・${(w.keys || []).length}件）`;
    if (w.decision) { done.push({ kind: 'walltype', key: w.key, keys: w.keys || [], state: w.state, decision: w.decision, title: w.typeName ? `${title}（型：${w.typeName}）` : title }); continue; }
    items.push({
      kind: 'walltype', key: w.key, keys: w.keys || [], state: w.state, b: w.b || null, money: false, countable: false,
      title,
      reason: w.reason || '',
      counter: w.counter || '',
      ask: w.ask || null,
      typeTag: w.typeTag !== undefined ? w.typeTag : 'none',
      sig: ['walltype', String(w.band), w.state || '', w.typeName || ''].join('|'),
    });
  }
  /* 仕上げタグの提案（設計4・js/finishtag.js の proposeTableTags 由来）。
   * 承認されるまで、仕上げ別の床面積の合計には入らない。金額には効かない
   * （money: false）。同じタグ名の判断済みは1つにまとめる */
  const seenFinDone = new Set();
  for (const f of (ctx && ctx.fin) || []) {
    const title = `仕上げの提案「${f.tagName}」（${f.roomName || '部屋'}）`;
    if (f.decision) {
      if (seenFinDone.has(f.tagName)) continue;
      seenFinDone.add(f.tagName);
      done.push({ kind: 'fin', key: f.tagName, state: f.state, decision: f.decision, title });
      continue;
    }
    items.push({
      kind: 'fin', key: f.tagName, state: f.state, b: f.b || null, money: false, countable: false,
      title,
      reason: f.why || '',
      counter: '承認されるまで、仕上げ別の床面積の合計には入りません',
      sig: ['fin', f.tagName, f.roomName || ''].join('|'),
    });
  }
  /* 並び：質問（ask あり）を先に → 金額に直結する物 → 区画は最後。
   * 質問・金額の中では既存の並び（要確認→類似・明細に効く物から、器具を先に・
   * 候補を後に）を保つ。区画は従来どおり状態順・広い順 */
  /* 器具と家具側の候補は番号の体系が違うので、混ぜて並べると同じ署名の束ねが
   * 途中で切れる。状態の中で、器具を先に・候補を後に分けて並べる */
  const fxItems = items.filter(i => i.kind !== 'face')
    .sort((a, b) => (RV_ORDER[a.state] - RV_ORDER[b.state]) || ((a.kind === 'furn') - (b.kind === 'furn')) || (Number(b.countable) - Number(a.countable)) || (a.key - b.key));
  const faceItems = items.filter(i => i.kind === 'face')
    .sort((a, b) => (RV_ORDER[a.state] - RV_ORDER[b.state]) || ((b.area || 0) - (a.area || 0)));
  const hasAsk = i => i.ask && i.ask.length > 0;
  const ordered = [...fxItems.filter(hasAsk), ...fxItems.filter(i => !hasAsk(i)), ...faceItems];
  const questions = ordered.filter(hasAsk).length;
  /* 同じ署名の束ね（2件以上・隣り合った物だけ）。束ねの行は先頭の行の題名・根拠・
   * 反対証拠・型の表示を引き継ぐ */
  const rows = [];
  for (const it of ordered) {
    const last = rows[rows.length - 1];
    if (last && last.type === 'group' && last.sig === it.sig) { last.items.push(it); continue; }
    if (last && last.type === 'item' && last.item.sig === it.sig) { rows[rows.length - 1] = { type: 'group', sig: it.sig, kind: it.kind, state: it.state, title: it.title, reason: it.reason, counter: it.counter, typeTag: it.typeTag !== undefined ? it.typeTag : null, items: [last.item, it] }; continue; }
    rows.push({ type: 'item', item: it });
  }
  return {
    rows,
    remaining: ordered.length,
    done,
    /* 金額への効き方での内訳（未判断の件数）：money は金額に効く物（器具・家具側の
     * 候補・開口の候補・開口の控除ラン・開口の型）。仕上げタグの提案と壁の型は
     * 金額に効かないので money には数えない。later は区画（部屋にしない限り
     * 見積は動かないので後回しにできる）、questions は ask を持つ未判断の行
     * （質問として先に並ぶ物）。並びは元々お金の効く順なので、これは表示の
     * グループ分けと件数の併記にだけ使う */
    tiers: { money: fxItems.filter(i => i.money).length, later: faceItems.length, questions },
    counts: {
      fx: fxItems.filter(i => i.kind === 'fx').length,
      furn: fxItems.filter(i => i.kind === 'furn').length,
      face: faceItems.length,
      fin: fxItems.filter(i => i.kind === 'fin').length,
      wall: fxItems.filter(i => i.kind === 'walltype').length,
      opentype: fxItems.filter(i => i.kind === 'opentype').length,
      dropped,
      questions,
    },
    /* 仕上表の行のうち、部屋に結び付けられなかった物（reviewBlock の注記の行で使う） */
    finUnmatched: (ctx && ctx.finUnmatched) || [],
  };
}
