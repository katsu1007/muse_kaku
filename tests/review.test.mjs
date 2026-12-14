/* 確認の流れ（js/review.js）のテスト：状態の写し・キューの組み立てと並び・
 * 指紋の引き継ぎ（複数候補は引き継がない）・まとめ判断の材料・却下の記録。
 * 設計：~/workspace/kaku/work/adoption/ADOPTION_DESIGN.md */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fixtureState, faceState, buildReviewQueue, typeCandidates,
  fxFingerprint, furnFingerprint, carryFixtureDecisions,
  withFxDecision, withFurnDecision, withFaceDecision,
  rejectedFxKeys, adoptedFxType, fxDecision, emptyReview,
  pastFurnKey, matchPastVerdicts, symPreviewLabel,
  openDecision, wallDecision, finDecision,
  withOpenDecision, withWallDecision, withFinDecision,
  openFingerprint, rejectedOpenFingerprints, confidenceTier, carryOpenDecisions,
} from '../js/review.js';

const FN = { toilet: '便器', urinal: '小便器', counter: '洗面台', sink: '手洗器・流し', bath: '浴槽', kitchen: 'キッチン', other: '器具ではない' };
const COUNTABLE = ['toilet', 'urinal', 'counter', 'sink', 'slop', 'trough', 'bath', 'kitchen'];

/* ---------- 状態の写し：器具 ---------- */
test('器具の状態：形の裏付けは確定、寸法だけは類似、辞書不明＋ルールだけは要確認', () => {
  assert.equal(fixtureState({ verdict: 'hit', shape: 'jbowl' }), 'confirmed');
  assert.equal(fixtureState({ verdict: 'hit', shape: 'promote' }), 'confirmed');
  assert.equal(fixtureState({ verdict: 'hit', shapeBased: true }), 'confirmed');
  assert.equal(fixtureState({ verdict: 'hit', tankBand: true }), 'confirmed');
  assert.equal(fixtureState({ verdict: 'hit', context: 'chair' }), 'confirmed');
  assert.equal(fixtureState({ verdict: 'hit' }), 'near');                       // 寸法だけの検出
  assert.equal(fixtureState({ verdict: 'near' }), 'near');
  assert.equal(fixtureState({ verdict: 'unknown' }), 'check');
  assert.equal(fixtureState({ verdict: 'unknown', tfShown: true }), 'check');  // ルールだけで種別が付いた物
  assert.equal(fixtureState({ verdict: 'near', tfShown: true }), 'near');       // 表示種別を変えた物
  assert.equal(fixtureState({ verdict: 'hit', shapeBased: true, tfConfirm: true }), 'near');  // 要確認の印は確定にしない
  assert.equal(fixtureState({ verdict: 'hit', edited: true }), null);           // 人が直した物は出さない
  assert.equal(fixtureState({ verdict: 'hit', mine: true }), null);             // 自分の辞書も判断済み扱い
});

/* ---------- 状態の写し：区画 ---------- */
test('区画の状態：直接の根拠は確定、ゾーンだけ・保留は類似、根拠なしは要確認', () => {
  assert.equal(faceState({ judge: 'room', why: ['名前'] }), 'confirmed');
  assert.equal(faceState({ judge: 'room', why: ['器具', 'ドア'] }), 'confirmed');
  assert.equal(faceState({ judge: 'room', why: ['ゾーン'] }), 'near');
  assert.equal(faceState({ judge: 'hold', why: ['ゾーン'] }), 'near');
  assert.equal(faceState({ judge: 'unknown', why: [] }), 'check');
  assert.equal(faceState({ judge: 'unknown', why: ['ラベル帯'] }), 'check');
  assert.equal(faceState({ judge: 'out', why: [] }), null);
});

/* ---------- キューの組み立て ---------- */
const fxE = (k, over = {}) => ({ k, b: [k, 0, k + 1, 1], t: 'counter', shown: 'counter', verdict: 'near', category: '机・デスク', score: 0.95, ...over });
const faceE = (i, over = {}) => ({ i, supp: false, judge: 'unknown', why: [], area: 5, name: '', ...over });

test('キュー：確定の器具と確定のエンジン区画は出ない。補足の確定は出る', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(0, { verdict: 'hit', shape: 'jbowl' }), fxE(1)],
    faces: [faceE(1, { judge: 'room', why: ['名前'] }), faceE(2, { judge: 'room', why: ['器具'], supp: true, area: 3 })],
    furn: [],
  });
  assert.equal(q.remaining, 2);
  assert.equal(q.counts.fx, 1);
  assert.equal(q.counts.face, 1);
});

test('キュー：並びは器具（要確認→類似・明細に効く物から）→区画（状態順・広い順）', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [
      fxE(5, { verdict: 'near', shown: 'other', t: 'other' }),                  // 類似・明細に効かない
      fxE(3, { verdict: 'unknown', shown: 'urinal', t: 'toilet', tfShown: true }), // 要確認
      fxE(4, { verdict: 'near', shown: 'toilet' }),                              // 類似・明細に効く
    ],
    faces: [
      faceE(10, { judge: 'room', why: ['ゾーン'], area: 2 }),                    // 類似・狭い
      faceE(11, { judge: 'unknown', why: [], area: 1 }),                         // 要確認
      faceE(12, { judge: 'room', why: ['ゾーン'], area: 9 }),                    // 類似・広い
    ],
    furn: [],
  });
  const flat = q.rows.flatMap(r => r.type === 'item' ? [r.item] : r.items);
  assert.deepEqual(flat.map(i => [i.kind, i.key]), [['fx', 3], ['fx', 4], ['fx', 5], ['face', 11], ['face', 12], ['face', 10]]);
});

test('キュー：同じ署名は束ねる。反対証拠（接戦・大きさの印）は見出しに残る', () => {
  const booth = k => fxE(k, { shown: 'toilet', category: 'キッチン・洗濯設備', score: 0.98, tfShown: true, tfRule: 'booth-toilet' });
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [booth(7), booth(8), booth(9), fxE(10, { category: '小便器', score: 0.977, second: '洋式大便器', secondScore: 0.974, sizeVeto: 'urinal-size' })],
    faces: [], furn: [],
  });
  assert.equal(q.remaining, 4);
  const g = q.rows.find(r => r.type === 'group');
  assert.ok(g && g.items.length === 3);
  const single = q.rows.find(r => r.type === 'item');
  assert.match(single.item.counter, /接戦/);
  assert.match(single.item.counter, /urinal-size/);
});

test('キュー：器具と家具側の候補は混ぜて並べない（束ねが途中で切れない）', () => {
  const booth = k => fxE(k, { shown: 'toilet', category: 'キッチン・洗濯設備', score: 0.98, tfShown: true, tfRule: 'booth-toilet' });
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [booth(7), booth(8), booth(9)],
    faces: [],
    furn: [{ j: 7, b: [0, 0, 1, 1], category: '小便器', score: 0.97, second: '洋式大便器', secondScore: 0.96 }],
  });
  const g = q.rows.find(r => r.type === 'group');
  assert.ok(g && g.items.length === 3 && g.kind === 'fx', 'ブース便器3件が1つの束ねになる');
});

test('キュー：判断済みは残数から外れ、done に出る（取り消し用）', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(1, { decision: { d: 'adopt', t: 'toilet', at: 1 } }), fxE(2)],
    faces: [faceE(3, { judge: 'room', why: ['ゾーン'], decision: { d: 'reject', at: 1 } })],
    furn: [{ j: 5, b: [0, 0, 1, 1], category: '小便器', score: 0.97, decision: { d: 'reject', at: 1 } }],
  });
  assert.equal(q.remaining, 1);
  assert.equal(q.done.length, 3);
});

/* ---------- 種類の候補 ---------- */
test('種類の候補：辞書の1位・2位が先、接戦では洗面器・手洗いも上位に', () => {
  const c = typeCandidates({ category: '小便器', second: '洋式大便器', score: 0.977, secondScore: 0.974 }, ['toilet', 'urinal', 'counter', 'sink', 'bath']);
  assert.deepEqual(c.slice(0, 4), ['urinal', 'toilet', 'counter', 'sink']);
  const c2 = typeCandidates({ category: '浴槽', score: 0.98 }, ['toilet', 'urinal', 'counter', 'sink', 'bath']);
  assert.equal(c2[0], 'bath');
});

/* ---------- 指紋と引き継ぎ ---------- */
test('指紋：mmに丸めた外形＋種類＋出どころ。座標が同じなら一致する', () => {
  const a = { b: [1.0004, 2, 3, 4], t: 'toilet', src: 'rescue' };
  const b = { b: [1.0001, 2, 3, 4], t: 'toilet', src: 'rescue' };
  assert.equal(fxFingerprint(a), fxFingerprint(b));
  assert.notEqual(fxFingerprint(a), fxFingerprint({ ...b, t: 'urinal' }));
  assert.equal(fxFingerprint({ t: 'toilet' }), null);
});

test('引き継ぎ：指紋が完全一致した器具の判断だけが移る', () => {
  const oldFx = [{ b: [0, 0, 1, 1], t: 'counter' }, { b: [5, 5, 6, 6], t: 'toilet' }];
  const review = withFxDecision(withFxDecision(emptyReview(), 0, { d: 'adopt', t: 'toilet', at: 1 }), 1, { d: 'reject', at: 2 });
  const newFx = [{ b: [9, 9, 9.5, 9.5], t: 'urinal' }, { b: [0, 0, 1, 1], t: 'counter' }, { b: [5, 5, 6, 6], t: 'toilet' }];
  const c = carryFixtureDecisions(review, oldFx, [], newFx, []);
  assert.equal(c.fx[1].t, 'toilet');
  assert.equal(c.fx[2].d, 'reject');
  assert.equal(Object.keys(c.fx).length, 2);
});

test('引き継ぎ：同じ指紋が新しい側に2件あれば、どれか決められないので移さない', () => {
  const oldFx = [{ b: [0, 0, 1, 1], t: 'counter' }];
  const review = withFxDecision(emptyReview(), 0, { d: 'adopt', t: 'toilet', at: 1 });
  const newFx = [{ b: [0, 0, 1, 1], t: 'counter' }, { b: [0, 0, 1, 1], t: 'counter' }];
  const c = carryFixtureDecisions(review, oldFx, [], newFx, []);
  assert.deepEqual(c.fx, {});
});

test('引き継ぎ：家具側の採用は器具として足す指示になり、却下は候補の判断として移る', () => {
  const oldV = [{ j: 5, b: [0, 0, 0.4, 0.5], category: '小便器' }, { j: 6, b: [3, 3, 3.4, 3.5], category: '小便器' }];
  let review = withFurnDecision(emptyReview(), 5, { d: 'adopt', t: 'counter', at: 1 });
  review = withFurnDecision(review, 6, { d: 'reject', at: 2 });
  const newV = [{ j: 9, b: [0, 0, 0.4, 0.5], category: '小便器' }, { j: 10, b: [3, 3, 3.4, 3.5], category: '小便器' }];
  const c = carryFixtureDecisions(review, [], oldV, [], newV);
  assert.deepEqual(c.adoptFurn, [{ j: 9, t: 'counter', b: [0, 0, 0.4, 0.5] }]);
  assert.equal(c.furn[10].d, 'reject');
});

/* ---------- 判断の記録 ---------- */
test('判断の記録：却下の集合と採用の種類が取れる。元は書き換えない', () => {
  const r0 = emptyReview();
  const r1 = withFxDecision(r0, 3, { d: 'reject', at: 1 });
  const r2 = withFxDecision(r1, 4, { d: 'adopt', t: 'urinal', at: 2 });
  assert.deepEqual([...rejectedFxKeys(r2)], [3]);
  assert.equal(adoptedFxType(r2, 4), 'urinal');
  assert.equal(adoptedFxType(r2, 3), null);
  assert.equal(fxDecision(r0, 3), null);
  const r3 = withFxDecision(r2, 3, null);
  assert.deepEqual([...rejectedFxKeys(r3)], []);
  const r4 = withFaceDecision(r3, 'p2', { d: 'adopt', at: 3 });
  assert.equal(r4.faces.p2.d, 'adopt');
});

/* ---------- 金額への効き方（実装1：直結する物を先に聞く） ---------- */
test('キュー：器具と家具側の候補は金額に直結、区画は後回し可。内訳が返る', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(1), fxE(2, { verdict: 'unknown', shown: 'urinal' })],
    faces: [faceE(3), faceE(4, { judge: 'room', why: ['ゾーン'] })],
    furn: [{ j: 5, b: [0, 0, 1, 1], category: '小便器', score: 0.97 }],
  });
  assert.equal(q.tiers.money, 3);
  assert.equal(q.tiers.later, 2);
  const flat = q.rows.flatMap(r => r.type === 'item' ? [r.item] : r.items);
  assert.deepEqual(flat.map(i => i.money), [true, true, true, false, false]);
});

/* ---------- 過去の判定（チェックパック）との照合（実装2） ---------- */
test('過去判定のキー：家具側は外形だけで、辞書カテゴリの変化に左右されない', () => {
  const c = { b: [1.0004, 2, 3, 4] };
  assert.equal(pastFurnKey(c), '1000|2000|3000|4000');
  assert.equal(pastFurnKey({}), null);
});

test('過去判定：器具は指紋の完全一致だけが決着する（採用・却下）', () => {
  const fpA = fxFingerprint({ b: [0, 0, 1, 1], t: 'counter', src: 'rescue' });
  const fpB = fxFingerprint({ b: [5, 5, 6, 6], t: 'toilet', src: 'engine' });
  const past = [
    { kind: 'fx', fp: fpA, d: 'adopt', t: 'toilet', ref: 'sample5-F6' },
    { kind: 'fx', fp: fpB, d: 'reject', ref: 'sample5-F0' },
    { kind: 'fx', fp: 'no-such', d: 'adopt', t: 'toilet', ref: 'x' },
  ];
  const m = matchPastVerdicts(past, [{ k: 3, fp: fpA }, { k: 4, fp: fpB }, { k: 5, fp: 'other' }], []);
  assert.deepEqual(m.fx[3], { d: 'adopt', t: 'toilet', ref: 'sample5-F6' });
  assert.deepEqual(m.fx[4], { d: 'reject', t: null, ref: 'sample5-F0' });
  assert.equal(m.fx[5], undefined);
});

test('過去判定：同じ指紋が今の読み取りに2件あれば自動にしない。過去側で判断が割れても自動にしない', () => {
  const fp = fxFingerprint({ b: [0, 0, 1, 1], t: 'counter', src: 'rescue' });
  const dup = matchPastVerdicts([{ kind: 'fx', fp, d: 'adopt', t: 'toilet', ref: 'a' }], [{ k: 1, fp }, { k: 2, fp }], []);
  assert.deepEqual(dup.fx, {});
  const conflict = matchPastVerdicts([
    { kind: 'fx', fp, d: 'adopt', t: 'toilet', ref: 'a' },
    { kind: 'fx', fp, d: 'reject', ref: 'b' },
  ], [{ k: 1, fp }], []);
  assert.deepEqual(conflict.fx, {});
});

test('過去判定：家具側の採用は器具として足す指示に、却下は候補の却下になる', () => {
  const key = pastFurnKey({ b: [0, 0, 0.5, 0.4] });
  const past = [
    { kind: 'furn', fp: key, d: 'adopt', t: 'counter', ref: 'sample5-U5' },
    { kind: 'furn', fp: pastFurnKey({ b: [9, 9, 9.3, 11.5] }), d: 'reject', ref: 'チェックパック6 #9' },
  ];
  const m = matchPastVerdicts(past, [], [
    { j: 5, key, b: [0, 0, 0.5, 0.4], category: '洗面器' },
    { j: 8, key: pastFurnKey({ b: [9, 9, 9.3, 11.5] }), b: [9, 9, 9.3, 11.5], category: 'アコーディオンドア' },
  ]);
  assert.deepEqual(m.adoptFurn, [{ j: 5, t: 'counter', b: [0, 0, 0.5, 0.4], ref: 'sample5-U5', category: '洗面器' }]);
  assert.deepEqual(m.furn[8], { d: 'reject', ref: 'チェックパック6 #9' });
});

test('過去判定：器具と家具側でキーの形が違えば混ざらない', () => {
  const fpFx = fxFingerprint({ b: [0, 0, 1, 1], t: 'counter', src: 'rescue' });
  const m = matchPastVerdicts([{ kind: 'furn', fp: fpFx, d: 'reject', ref: 'x' }], [{ k: 1, fp: fpFx }], []);
  assert.deepEqual(m.fx, {});
  assert.deepEqual(m.furn, {});
});

/* ---- 2026-12-02：洗面台か手洗器か（ルール18）の質問（kaku_generation からの取り込み） ---- */
test('キュー：basin-kind の器具には洗面台／手洗器の質問が付き、理由はタイプ補正の文そのまま', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(0, { t: 'sink', shown: 'sink', verdict: 'unknown', category: null, tfRule: 'basin-kind', tfConfirm: true, tfReason: '洗面台か手洗器か、図面の形だけでは決められません' })],
    faces: [], furn: [],
  });
  assert.equal(q.remaining, 1);
  const it = q.rows.find(r => r.type === 'item').item;
  assert.deepEqual(it.ask, [['counter', '洗面台'], ['sink', '手洗器']]);
  assert.ok(it.reason.includes('洗面台か手洗器か'));
});

test('キュー：basin-kind でない器具には質問は付かない', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(0)],
    faces: [], furn: [],
  });
  const it = q.rows.find(r => r.type === 'item').item;
  assert.equal(it.ask, null);
});

/* ---- プレビューの表記：採用した物は「類似」にしない（2026-12-07） ---- */
test('プレビュー表記：類似を採用したら種類の名前になる。未確定は今までどおり', () => {
  const near = { verdict: 'near', category: '洗面器' };
  assert.equal(symPreviewLabel(near, { d: 'adopt', t: 'counter' }, FN), '洗面台');  // 採用した種類
  assert.equal(symPreviewLabel(near, { d: 'adopt' }, FN), '洗面器');              // 種類なしは辞書のカテゴリ
  assert.equal(symPreviewLabel(near, null, FN), '類似');                            // 未確定は類似のまま
  assert.equal(symPreviewLabel(near, { d: 'reject' }, FN), '類似');                // 却下はプレビュー側で「却下」と描く
  assert.equal(symPreviewLabel({ verdict: 'hit', category: '小便器' }, null, FN), '小便器');
  assert.equal(symPreviewLabel({ verdict: 'unknown', category: null }, null, FN), '不明');
  assert.equal(symPreviewLabel({ verdict: 'unknown', category: null }, { d: 'adopt', t: 'toilet' }, FN), '便器');
  assert.equal(symPreviewLabel(near, { d: 'adopt', t: 'other' }, FN), '洗面器');   // 器具ではないは種類にしない
});

/* ---- OpenTakeoff設計1＋2（sw.102候補・2026-12-12）：開口・壁・仕上げタグの承認と質問の土台 ---- */
const openE = (idx, over = {}) => ({ idx, kind: 'door', cx: 1, cy: 2, len: 0.9, a: [0.55, 2], b: [1.45, 2], ev: 'gap+leaf', why: '壁の切れ目と羽根線があります（ドアの可能性）', ...over });
const runE = (fi, over = {}) => ({ fi, ty: 'd', len: 0.9, a: [0, 0], b: [0.9, 0], ev: 'overlay', src: 'open2', ...over });

/* ---------- 判断の記録：開口・壁・仕上げタグ ---------- */
test('判断の記録（開口・壁・仕上げタグ）：空の欄があり、書く・消す・元は書き換えない', () => {
  const r0 = emptyReview();
  assert.deepEqual(r0.open, {});
  assert.deepEqual(r0.wall, {});
  assert.deepEqual(r0.fin, {});
  assert.deepEqual(r0.fx, {});   // 既存の欄もそのまま
  const r1 = withOpenDecision(r0, 'run:0', { d: 'adopt', t: 'door', at: 1 });
  const r2 = withWallDecision(r1, 'w3', { d: 'reject', at: 2 });
  const r3 = withFinDecision(r2, 'tag1', { d: 'adopt', t: 'フローリング', at: 3 });
  assert.deepEqual(openDecision(r3, 'run:0'), { d: 'adopt', t: 'door', at: 1 });
  assert.deepEqual(wallDecision(r3, 'w3'), { d: 'reject', at: 2 });
  assert.deepEqual(finDecision(r3, 'tag1'), { d: 'adopt', t: 'フローリング', at: 3 });
  assert.equal(openDecision(r3, 'run:9'), null);
  assert.equal(openDecision(r0, 'run:0'), null);   // 元は書き換えない
  const r4 = withOpenDecision(r3, 'run:0', null);
  assert.equal(openDecision(r4, 'run:0'), null);
  assert.equal(wallDecision(r4, 'w3').d, 'reject');   // 他の欄は残る
});

/* ---------- 開口の指紋と却下の集合 ---------- */
test('開口の指紋：両端と種類と幅をmmに丸める。ty と kind のどちらでも作れる', () => {
  const run = { a: [0, 0], b: [0.9004, 0], ty: 'd', len: 0.9 };
  const run2 = { a: [0, 0], b: [0.8996, 0], ty: 'd', len: 0.9004 };
  assert.equal(openFingerprint(run), openFingerprint(run2));
  assert.equal(openFingerprint(run), '0|0|900|0|d|900');
  const cand = { a: [0, 0], b: [0.9, 0], kind: 'door', len: 0.9 };
  assert.equal(openFingerprint(cand), '0|0|900|0|door|900');
  assert.notEqual(openFingerprint(run), openFingerprint(cand));   // 種類が違えば別の指紋
  assert.equal(openFingerprint({ a: [0, 0], b: [0.9, 0], ty: 'd' }), null);   // 幅が無ければ作れない
  assert.equal(openFingerprint({ ty: 'd', len: 0.9 }), null);
  assert.equal(openFingerprint(null), null);
});

test('却下の開口の指紋：却下だけが集まる。指紋の無い却下は位置キーでも照合しない（直し：sw.102 の位置ずれバグで fp 無しのフォールバックを廃止）', () => {
  let r = withOpenDecision(emptyReview(), 'run:0', { d: 'reject', at: 1, fp: '0|0|900|0|d|900' });
  r = withOpenDecision(r, 'cand:1', { d: 'adopt', t: 'door', at: 2, fp: '1|1|1900|1|door|900' });
  r = withOpenDecision(r, 'run:2', { d: 'reject', at: 3 });   // fp なし → 控除には使わない
  assert.deepEqual([...rejectedOpenFingerprints(r)], ['0|0|900|0|d|900']);
  assert.deepEqual([...rejectedOpenFingerprints(emptyReview())], []);
});

/* ---------- 確信度の3段 ---------- */
test('確信度の3段：証拠2つ＋差が十分なら確定、接戦・証拠1つなら質問、証拠なし＋候補でなければ出さない', () => {
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.98, secondScore: 0.7, evidence: ['辞書', '形'] }), 'confirmed');
  assert.equal(confidenceTier({ verdict: 'near', score: 0.85, secondScore: 0.7, evidence: ['辞書', '寸法'] }), 'confirmed');
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.98, secondScore: 0.95, evidence: ['辞書', '形'] }), 'question');   // 接戦は証拠2つでも質問
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.95, secondScore: 0.93, evidence: ['辞書'] }), 'question');   // 0.90以上でも差0.02
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.95, evidence: ['辞書'] }), 'question');   // 証拠1つ
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.95, evidence: [] }), 'question');   // 候補ではある
  assert.equal(confidenceTier({ verdict: 'hit', evidence: 2 }), 'confirmed');   // 証拠は件数でもよい
  assert.equal(confidenceTier({ verdict: 'unknown', evidence: [] }), 'dropped');
  assert.equal(confidenceTier({ verdict: 'unknown' }), 'dropped');
  assert.equal(confidenceTier({ verdict: 'unknown', evidence: ['ルール'] }), 'question');   // 候補になった物は質問に残す
  assert.equal(confidenceTier({}), 'dropped');
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.9, secondScore: 0.85, evidence: ['辞書', '形'] }), 'confirmed');   // 差ちょうど0.05は接戦でない
});

test('確信度の3段：fixtureState と矛盾しない（確定→confirmed、類似→question、要確認→question/dropped）', () => {
  // 確定の器具（形の裏付け＋辞書）は confirmed
  assert.equal(fixtureState({ verdict: 'hit', shape: 'jbowl' }), 'confirmed');
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.98, secondScore: 0.7, evidence: ['辞書', '鉢の形'] }), 'confirmed');
  // 類似の器具（辞書だけ・接戦）は question（確定にはならない）
  assert.equal(fixtureState({ verdict: 'hit' }), 'near');
  assert.equal(confidenceTier({ verdict: 'hit', score: 0.95, evidence: ['辞書'] }), 'question');
  assert.equal(fixtureState({ verdict: 'near' }), 'near');
  assert.equal(confidenceTier({ verdict: 'near', score: 0.8, secondScore: 0.78, evidence: ['辞書'] }), 'question');
  // 要確認の器具（辞書不明）は question か dropped（確定にはならない）
  assert.equal(fixtureState({ verdict: 'unknown' }), 'check');
  assert.equal(confidenceTier({ verdict: 'unknown', evidence: [] }), 'dropped');
  assert.equal(confidenceTier({ verdict: 'unknown', evidence: ['ルール'] }), 'question');
});

/* ---------- 開口の引き継ぎ ---------- */
test('引き継ぎ（開口）：指紋が完全一致したランと候補の判断だけが移る', () => {
  const oldRuns = [
    { a: [0, 0], b: [0.9, 0], ty: 'd', len: 0.9 },
    { a: [5, 5], b: [5.9, 5], ty: 'g', len: 0.9 },
  ];
  const oldCands = [{ idx: 3, kind: 'window', a: [1, 1], b: [1.9, 1], len: 0.9 }];
  let review = withOpenDecision(emptyReview(), 'run:0', { d: 'adopt', t: 'door', at: 1 });
  review = withOpenDecision(review, 'run:1', { d: 'reject', at: 2 });
  review = withOpenDecision(review, 'cand:0', { d: 'adopt', t: 'window', at: 3 });
  const newRuns = [
    { a: [5, 5], b: [5.9, 5], ty: 'g', len: 0.9 },
    { a: [0, 0], b: [0.9, 0], ty: 'd', len: 0.9 },
  ];
  const newCands = [{ idx: 7, kind: 'window', a: [1, 1], b: [1.9, 1], len: 0.9 }];
  const c = carryOpenDecisions(review, oldRuns, oldCands, newRuns, newCands);
  /* 直し：ラン側の出力キーは指紋形 'run:<指紋>'。fp の無い古い記録は、判断に使った
   * 指紋が rec.fp に正規化されて返る。候補側は従来どおり位置キー */
  assert.deepEqual(c.open['run:0|0|900|0|d|900'], { d: 'adopt', t: 'door', at: 1, fp: '0|0|900|0|d|900' });
  assert.deepEqual(c.open['run:5000|5000|5900|5000|g|900'], { d: 'reject', at: 2, fp: '5000|5000|5900|5000|g|900' });
  assert.deepEqual(c.open['cand:0'], { d: 'adopt', t: 'window', at: 3 });
  assert.equal(Object.keys(c.open).length, 3);
});

test('引き継ぎ（開口）：同じ形のランと候補は別の指紋空間で、混ざらない', () => {
  const geom = { a: [0, 0], b: [0.9, 0], len: 0.9 };
  const oldRuns = [{ ...geom, ty: 'door' }];
  const oldCands = [{ ...geom, kind: 'door' }];
  let review = withOpenDecision(emptyReview(), 'run:0', { d: 'reject', at: 1 });
  review = withOpenDecision(review, 'cand:0', { d: 'adopt', t: 'door', at: 2 });
  const c = carryOpenDecisions(review, oldRuns, oldCands, [{ ...geom, ty: 'door' }], [{ ...geom, kind: 'door' }]);
  /* 直し：ラン側の出力キーは指紋形。fp の無い古い記録は指紋が正規化されて返る */
  assert.deepEqual(c.open['run:0|0|900|0|door|900'], { d: 'reject', at: 1, fp: '0|0|900|0|door|900' });
  assert.deepEqual(c.open['cand:0'], { d: 'adopt', t: 'door', at: 2 });
  // 新しい側にランが無ければ、同じ形の候補があってもランの判断は移らない
  const c2 = carryOpenDecisions(review, oldRuns, oldCands, [], [{ ...geom, kind: 'door' }]);
  assert.deepEqual(c2.open, { 'cand:0': { d: 'adopt', t: 'door', at: 2 } });
});

test('引き継ぎ（開口）：同じ指紋が新しい側に2件あれば移さない。種別の無いキーは移さない', () => {
  const run = { a: [0, 0], b: [0.9, 0], ty: 'd', len: 0.9 };
  const review = withOpenDecision(emptyReview(), 'run:0', { d: 'adopt', t: 'door', at: 1 });
  const dup = carryOpenDecisions(review, [run], [], [run, { ...run }], []);
  assert.deepEqual(dup.open, {});
  const noKind = withOpenDecision(emptyReview(), '0', { d: 'adopt', t: 'door', at: 1 });
  assert.deepEqual(carryOpenDecisions(noKind, [run], [], [run], []).open, {});
  assert.deepEqual(carryOpenDecisions(null, [run], [], [run], []).open, {});
  // 記録した fp があればそれを使う
  const withFp = withOpenDecision(emptyReview(), 'run:0', { d: 'adopt', t: 'door', at: 1, fp: openFingerprint(run) });
  assert.deepEqual(carryOpenDecisions(withFp, [run], [], [{ ...run }], []).open['run:' + openFingerprint(run)], { d: 'adopt', t: 'door', at: 1, fp: openFingerprint(run) });   // 直し：出力キーは指紋形
});

/* ---------- キュー：開口の候補（質問） ---------- */
test('キュー：開口の候補は種類を先頭にした3択の質問になる。overlay は切れ目を先頭に', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE, fixtures: [], faces: [], furn: [],
    opens: [
      openE(0, { kind: 'door' }),
      openE(1, { kind: 'window', a: [2, 2], b: [2.9, 2], len: 1.2 }),
      openE(2, { kind: 'gap', a: [4, 4], b: [4.5, 4], len: 0.5 }),
      openE(3, { kind: 'overlay', a: [6, 6], b: [6.8, 6], len: 0.8 }),
    ],
    openRuns: [],
  });
  assert.equal(q.remaining, 4);
  const flat = q.rows.flatMap(r => r.type === 'item' ? [r.item] : r.items);
  const byKey = Object.fromEntries(flat.map(i => [i.key, i]));
  assert.deepEqual(byKey[0].ask, [['door', 'ドア'], ['window', '窓'], ['gap', '切れ目']]);
  assert.deepEqual(byKey[1].ask, [['window', '窓'], ['door', 'ドア'], ['gap', '切れ目']]);
  assert.deepEqual(byKey[2].ask, [['gap', '切れ目'], ['door', 'ドア'], ['window', '窓']]);
  assert.deepEqual(byKey[3].ask, [['gap', '切れ目'], ['door', 'ドア'], ['window', '窓']]);
  assert.equal(byKey[0].title, '開口の候補 ドア 幅 0.9m');
  assert.equal(byKey[1].title, '開口の候補 窓 幅 1.2m');
  assert.equal(byKey[2].title, '開口の候補 切れ目 幅 0.5m');
  assert.equal(byKey[3].title, '開口の候補 開口 幅 0.8m');
  assert.equal(byKey[0].state, 'check');
  assert.equal(byKey[0].money, true);
  assert.equal(byKey[0].counter, '');
  assert.deepEqual(byKey[0].b, [0.55, 2, 1.45, 2]);
  assert.ok(byKey[0].reason.includes('壁の切れ目と羽根線があります'));
  assert.ok(byKey[0].reason.includes('gap+leaf'));
  assert.equal(byKey[0].sig, 'open|door|gap+leaf|0.9');
  assert.equal(q.tiers.questions, 4);
  assert.equal(q.counts.questions, 4);
});

test('キュー：同じ署名の開口の候補は束ねる（幅は10cmに丸める）', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE, fixtures: [], faces: [], furn: [],
    opens: [
      openE(0, { a: [0, 0], b: [0.93, 0], len: 0.93 }),
      openE(1, { a: [5, 5], b: [5.94, 5], len: 0.94 }),
      openE(2, { a: [9, 9], b: [10.2, 9], len: 1.2 }),
    ],
    openRuns: [],
  });
  assert.equal(q.remaining, 3);
  const g = q.rows.find(r => r.type === 'group');
  assert.ok(g && g.items.length === 2 && g.kind === 'open');
  assert.equal(g.sig, 'open|door|gap+leaf|0.9');
});

test('キュー：判断済みの開口の候補は done に入る（kind は open）', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE, fixtures: [], faces: [], furn: [],
    opens: [openE(0, { decision: { d: 'adopt', t: 'door', at: 1 } }), openE(1)],
    openRuns: [],
  });
  assert.equal(q.remaining, 1);
  assert.equal(q.done.length, 1);
  assert.equal(q.done[0].kind, 'open');
  assert.equal(q.done[0].key, 0);
  assert.equal(q.counts.questions, 1);   // 判断済みは数えない
});

/* ---------- キュー：開口の控除ラン ---------- */
test('キュー：開口の控除ランは確定の行で、理由に自動控除の注記が付く。判断済みは done', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE, fixtures: [], faces: [], furn: [],
    opens: [],
    openRuns: [
      runE(0),
      runE(1, { ty: 'g', len: 1.2, a: [2, 2], b: [3.2, 2], decision: { d: 'reject', at: 1 } }),
    ],
  });
  assert.equal(q.remaining, 1);
  assert.equal(q.done.length, 1);
  assert.equal(q.done[0].kind, 'openrun');
  const it = q.rows.find(r => r.type === 'item').item;
  assert.equal(it.kind, 'openrun');
  assert.equal(it.state, 'confirmed');
  assert.equal(it.title, '開口の控除 幅 0.9m');
  assert.equal(it.money, true);
  assert.equal(it.ask, null);
  assert.ok(it.reason.includes('自動で壁面積から引いています'));
  assert.ok(it.reason.includes('overlay'));
  assert.equal(it.sig, 'openrun|d|open2|0.9');
});

/* ---------- キュー：並び・dropped・questions ---------- */
test('キュー：質問を先に、次に金額、区画は最後。開口の候補は質問、控除ランは金額', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(4, { verdict: 'near', shown: 'toilet' })],   // 類似・金額
    faces: [faceE(11, { judge: 'unknown', why: [], area: 1 })],   // 区画
    furn: [],
    opens: [openE(0)],   // 質問
    openRuns: [runE(0)],   // 金額（確定の控除）
  });
  const flat = q.rows.flatMap(r => r.type === 'item' ? [r.item] : r.items);
  assert.deepEqual(flat.map(i => i.kind), ['open', 'fx', 'openrun', 'face']);
  assert.equal(q.tiers.money, 3);
  assert.equal(q.tiers.later, 1);
  assert.equal(q.tiers.questions, 1);
});

test('キュー：補足区画で judge が unknown の物だけ dropped に数える', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE, fixtures: [], furn: [],
    faces: [
      faceE(1, { supp: true, judge: 'unknown' }),   // 数える
      faceE(2, { supp: true, judge: 'unknown' }),   // 数える
      faceE(3, { supp: true, judge: 'out' }),   // 部屋でないと決まった物は数えない
      faceE(4, { supp: true, judge: 'room', why: ['器具'] }),   // 補足の確定はキューに出る
      faceE(5, { supp: true, judge: 'unknown', decision: { d: 'reject', at: 1 } }),   // 判断済みは数えない
      faceE(6, { supp: false, judge: 'unknown' }),   // エンジン区画の不明はキューに出る
    ],
  });
  assert.equal(q.counts.dropped, 2);
  assert.equal(q.remaining, 2);   // face 4 と face 6
  assert.equal(q.done.length, 1);
});

test('キュー：questions は ask を持つ未判断の行だけを数える（判断済みは数えない）', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [
      fxE(0, { t: 'sink', shown: 'sink', verdict: 'unknown', category: null, tfRule: 'basin-kind', tfConfirm: true, tfReason: '洗面台か手洗器か、図面の形だけでは決められません' }),
      fxE(1, { verdict: 'near' }),
      fxE(2, { t: 'sink', shown: 'sink', verdict: 'unknown', category: null, tfRule: 'basin-kind', tfConfirm: true, decision: { d: 'adopt', t: 'sink', at: 1 } }),
    ],
    faces: [], furn: [],
    opens: [openE(0)],
    openRuns: [],
  });
  assert.equal(q.counts.questions, 2);   // basin-kind 1件＋開口1件
  assert.equal(q.tiers.questions, 2);
  assert.equal(q.remaining, 3);
});

/* ---------- 判断ゼロ不変 ---------- */
test('判断ゼロ不変：opens・openRuns が無ければ従来の戻り値と変わらない', () => {
  const ctx = {
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [fxE(1), fxE(2, { verdict: 'unknown', shown: 'urinal' })],
    faces: [faceE(3), faceE(4, { judge: 'room', why: ['ゾーン'] }), faceE(5, { supp: true, judge: 'unknown' })],
    furn: [{ j: 5, b: [0, 0, 1, 1], category: '小便器', score: 0.97 }],
  };
  const a = buildReviewQueue(ctx);
  const b = buildReviewQueue({ ...ctx, opens: [], openRuns: [] });
  assert.deepEqual(b, a);
  assert.equal(a.counts.dropped, 1);   // supp+unknown は従来から外していた分
  assert.equal(a.counts.questions, 0);
  assert.equal(a.tiers.questions, 0);
  assert.equal(a.tiers.money, 3);
  assert.equal(a.tiers.later, 2);
  const empty = buildReviewQueue({ fixNames: FN, countableTypes: COUNTABLE });
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.remaining, 0);
  assert.equal(empty.counts.dropped, 0);
  assert.equal(empty.counts.questions, 0);
  assert.equal(empty.tiers.questions, 0);
});

/* ---------- 名前の候補（amb）：境界線の上の文字が隣の区画と割れた名前 ---------- */
test('キュー：名前の候補がある区画は、確定でも要確認で候補付きに出る', () => {
  const q = buildReviewQueue({
    fixNames: FN, countableTypes: COUNTABLE,
    fixtures: [], furn: [],
    faces: [
      faceE(129, { judge: 'room', why: ['名前'], area: 21.41, amb: ['食堂'] }),   // 確定でも候補があれば要確認
      faceE(133, { judge: 'room', why: ['ゾーン'], area: 39.76, name: '食堂' }),  // 候補なしは今までどおり類似
      faceE(140, { judge: 'out', why: [], area: 30, amb: ['食堂'] }),             // 部屋でない面には出さない
    ],
  });
  const flat = q.rows.flatMap(r => r.type === 'item' ? [r.item] : r.items);
  const amb = flat.find(i => i.key === 129);
  assert.ok(amb, '候補のある区画がキューに出る');
  assert.equal(amb.state, 'check');
  assert.ok(amb.title.includes('候補：食堂'), `見出しに候補が出る: ${amb.title}`);
  assert.ok(amb.reason.includes('食堂'), '理由に候補名が出る');
  assert.ok(!flat.some(i => i.key === 140), '部屋でない面の候補は出さない');
});
