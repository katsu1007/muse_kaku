/* 疎な小記号の候補化（js/sparsecand.js）：閉じた輪郭＋寸法の帯だけで拾い、
 * 判定は要確認止まり。実例は日本モウルド現況図の洗面台 490×500（破線で描かれ
 * 実線プールに無い）と流し台 505×1200（底辺が長い線の一区間を共有し、家具検出の
 * 成分では巨大な塊に合体する）。記録：work/manuscmp/ABSORB2_2026-12-06.md */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectSparseCandidates } from '../js/sparsecand.js';
import { classifyCluster } from '../js/symdict.js';
import { buildReviewQueue } from '../js/review.js';

/* 洗面台 490×500：破線（dsegs）だけで描かれた閉じた四角＋仕切り線1本 */
const basinDsegs = [
  [0, 0, 0.49, 0], [0, 0.5, 0, 0], [0, 0.5, 0.49, 0.5], [0.49, 0.5, 0.49, 0],
  [0.42, 0, 0.42, 0.5],
];
/* 流し台 505×1200：底辺は長い線（1.855m）の一区間。右辺は2本に分かれ、
 * 内側に小さい線（シンクの内形）がある */
const sinkSegs = [
  [0, 0, 0, 1.2], [0, 1.2, 0.505, 1.2],
  [0.505, 0, 0.505, 0.42], [0.505, 0.42, 0.505, 1.2],
  [-0.5, 0, 1.355, 0],
  [0.495, 0.42, 0.495, 0.44],
];

test('破線で描かれた洗面台 490×500 が候補になる（実線プールに輪郭が無い形）', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: basinDsegs });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'basin');
  assert.deepEqual(out[0].b, [0, 0, 0.49, 0.5]);
  assert.equal(out[0].short, 490);
  assert.equal(out[0].long, 500);
  assert.equal(out[0].closed, true);
});

test('長い線と底辺を共有する流し台 505×1200 が候補になる（成分では合体する形）', () => {
  const out = detectSparseCandidates({ segs: sinkSegs, dsegs: [] });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'sink');
  assert.deepEqual(out[0].b, [0, 0, 0.505, 1.2]);
  assert.equal(out[0].short, 505);
  assert.equal(out[0].long, 1200);
});

test('内側の線が無い四角（柱・表のセル）は候補にならない', () => {
  const sq = [[0, 0, 0.5, 0], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0, 0.5], [0, 0.5, 0, 0]];
  assert.equal(detectSparseCandidates({ segs: sq }).length, 0);
});

test('帯の外の大きさ（1000×1000）は内側の線があっても候補にならない', () => {
  const sq = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0], [0.5, 0, 0.5, 1]];
  assert.equal(detectSparseCandidates({ segs: sq }).length, 0);
});

test('既にある器具と重なる輪郭は候補にならない（二重に数えない）', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: basinDsegs, fixtures: [{ b: [0, 0, 0.49, 0.5] }] });
  assert.equal(out.length, 0);
});

test('既にある家具候補と重なる輪郭も候補にならない', () => {
  const out = detectSparseCandidates({ segs: sinkSegs, furn: [{ b: [0, 0, 0.505, 1.2] }] });
  assert.equal(out.length, 0);
});

test('輪郭化の材料から外れる長い線（2.2m超）だけが底辺の時は閉じない（絞りの範囲）', () => {
  const segs = sinkSegs.map(s => (s[0] === -0.5 ? [-1.5, 0, 1.6, 0] : s));
  assert.equal(detectSparseCandidates({ segs }).length, 0);
});

test('辞書判定：sparse の印がある候補は確定にせず、カテゴリだけ類似で出す', () => {
  const c = { b: [0, 0, 0.49, 0.5], short: 490, long: 500, arcShare: 0, closed: true, dividers: 1, n: 5, sparse: 'basin' };
  const r = classifyCluster(c, []);
  assert.equal(r.verdict, 'near');
  assert.equal(r.category, '洗面器');
  assert.equal(r.sparse, 'basin');
  const s = classifyCluster({ ...c, short: 505, long: 1200, sparse: 'sink' }, []);
  assert.equal(s.verdict, 'near');
  assert.equal(s.category, '流し台');
  /* 文脈があっても確定に上げない */
  const withCtx = classifyCluster(c, [], { wet: false, desk: true, rep: true, office: true, anchor: true }, 1, false);
  assert.equal(withCtx.verdict, 'near');
  assert.equal(withCtx.category, '洗面器');
});

test('確認リスト：sparse の候補は「要確認」の状態で出て、通常の家具候補は「類似」のまま', () => {
  const q = buildReviewQueue({
    fixtures: [],
    furn: [
      { j: 0, b: [0, 0, 0.49, 0.5], category: '洗面器', score: 0, second: null, secondScore: 0, sizeVeto: null, sparse: 'basin', state: 'check', decision: null },
      { j: 1, b: [2, 2, 2.4, 2.5], category: '小便器', score: 0.93, second: '椅子', secondScore: 0.9, sizeVeto: null, decision: null },
    ],
    faces: [], fixNames: {}, countableTypes: [],
  });
  const items = q.rows.map(r => r.item || r.items[0]);
  const sp = items.find(i => i.key === 0), nm = items.find(i => i.key === 1);
  assert.equal(sp.state, 'check');
  assert.match(sp.reason, /閉じた輪郭と寸法/);
  assert.equal(nm.state, 'near');
});

/* ==== 第2弾（2026-12-07、Manus吸収）：エアコン・モニター ==== */
/* 壁掛けAC：破線の 250×800 の四角＋対角線1本、「AC」文字 0.10m */
const acWallDsegs = [
  [0, 0, 0.25, 0], [0.25, 0, 0.25, 0.8], [0.25, 0.8, 0, 0.8], [0, 0.8, 0, 0],
  [0, 0.8, 0.25, 0],
];
const acText = [{ t: 'AC', x: 0.125, y: 0.5 }];

test('壁掛けAC：破線の四角＋対角線＋「AC」文字で候補になる', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: acWallDsegs, texts: acText });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'ac-wall');
  assert.equal(out[0].short, 250);
  assert.equal(out[0].long, 800);
});

test('壁掛けAC：文字が無い・文字が遠い（0.5m）時は候補にならない', () => {
  assert.equal(detectSparseCandidates({ segs: [], dsegs: acWallDsegs }).length, 0);
  assert.equal(detectSparseCandidates({ segs: [], dsegs: acWallDsegs, texts: [{ t: 'AC', x: 0.125, y: 0.9 }] }).length, 0);
});

/* 800×1000型AC：破線の 800×1000 の四角＋対角線2本、「AC」文字 0.10m */
const acBigDsegs = [
  [0, 0, 0.8, 0], [0.8, 0, 0.8, 1.0], [0.8, 1.0, 0, 1.0], [0, 1.0, 0, 0],
  [0, 1.0, 0.8, 0], [0, 0, 0.8, 1.0],
];

test('800×1000型AC：破線の四角＋対角線2本＋「AC」文字で候補になる', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: acBigDsegs, texts: [{ t: 'AC', x: 0.4, y: 0.6 }] });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'ac-big');
  assert.equal(out[0].short, 800);
  assert.equal(out[0].long, 1000);
});

/* モニター：破線の 50×727 のただの四角、半角カナ「ﾓﾆﾀｰ」文字 0.30m */
const monDsegs = [
  [0, 0, 0.05, 0], [0.05, 0, 0.05, 0.727], [0.05, 0.727, 0, 0.727], [0, 0.727, 0, 0],
];
const monText = [{ t: 'ﾓﾆﾀｰ', x: 0.325, y: 0.3635 }];

test('モニター：破線のただの四角＋「ﾓﾆﾀｰ」文字で候補になる（半角カナも読む）', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: monDsegs, texts: monText });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'monitor');
  assert.equal(out[0].short, 50);
  assert.equal(out[0].long, 727);
});

test('モニター：全角「モニター」でも候補になる／文字が無い・遠い（0.8m）時は出ない', () => {
  assert.equal(detectSparseCandidates({ segs: [], dsegs: monDsegs, texts: [{ t: 'モニター', x: 0.325, y: 0.3635 }] }).length, 1);
  assert.equal(detectSparseCandidates({ segs: [], dsegs: monDsegs }).length, 0);
  assert.equal(detectSparseCandidates({ segs: [], dsegs: monDsegs, texts: [{ t: 'ﾓﾆﾀｰ', x: 0.825, y: 0.3635 }] }).length, 0);
});

/* 100×100 の否定：4件とも候補化しないし、洗面器の判定にもならない */
test('100×100の四角はsparseの候補にならず、洗面器でもない', () => {
  const sq = [[0, 0, 0.1, 0], [0.1, 0, 0.1, 0.1], [0.1, 0.1, 0, 0.1], [0, 0.1, 0, 0]];
  assert.equal(detectSparseCandidates({ segs: sq }).length, 0);
  const r = classifyCluster({ b: [0, 0, 0.1, 0.1], short: 100, long: 100, arcShare: 0, closed: true, dividers: 0, n: 4 }, []);
  assert.equal(r.verdict, 'unknown');
  assert.equal(r.category, null);
  assert.equal(r.sizeVeto, 'not-washbasin');
});

test('100×100でも村中さんが教えた物は否定ガードより先に当たる', () => {
  const r = classifyCluster({ b: [0, 0, 0.1, 0.1], short: 100, long: 100, arcShare: 0, closed: true, dividers: 0, n: 4 }, [{ name: '排水口', short: 100, long: 100 }]);
  assert.equal(r.category, '排水口');
  assert.notEqual(r.sizeVeto, 'not-washbasin');   /* 教えた物は否定ガードが付かない */
});

test('辞書判定：sparse のエアコン・モニターは要確認でカテゴリだけ出す', () => {
  for (const [sparse, cat, short, long] of [['ac-wall', 'エアコン', 250, 800], ['ac-big', 'エアコン', 800, 1000], ['monitor', 'モニター', 50, 727]]) {
    const r = classifyCluster({ b: [0, 0, short / 1000, long / 1000], short, long, arcShare: 0, closed: true, dividers: 1, n: 5, sparse }, []);
    assert.equal(r.verdict, 'near');
    assert.equal(r.category, cat);
    assert.equal(r.sparse, sparse);
  }
});

/* ==== 調整2つ（2026-12-08、Claudeの提案を移植・kaku_generation・2026-12-07）==== */
/* (1) 寄せ集めに吸われた面も単独の輪として残す：流し台 505×1200 が隣の面と辺を
 * 共有し、寄せ集め（705×1200）はどの帯にも入らないが、単独の流し台は帯に入る。
 * 調整前は0件、調整後は流し台が1件出る */
test('寄せ集めに吸われた流し台 505×1200 が単独の輪として出る', () => {
  const segs = [
    /* 流し台 505×1200（右辺が隣の面との共有辺）＋内側の小さい線 */
    [0, 0, 0, 1.2], [0, 1.2, 0.505, 1.2], [0.505, 1.2, 0.505, 0], [0.505, 0, 0, 0],
    [0.495, 0.42, 0.495, 0.44],
    /* 隣の面 200×1200（寄せ集めは 705×1200 で帯の外） */
    [0.505, 0, 0.705, 0], [0.705, 0, 0.705, 1.2], [0.705, 1.2, 0.505, 1.2],
  ];
  const out = detectSparseCandidates({ segs, dsegs: [] });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'sink');
  assert.deepEqual(out[0].b, [0, 0, 0.505, 1.2]);
});

/* (2) 文字で決まった帯は、ずっと大きな家具の箱とは重ねて見ない：モニターが
 * 机の上に置かれていて、中心が机のかたまりに入っていても別の物として出る */
test('モニター：中心が大きな机の箱に入っていても、文字が決め手なら候補になる', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: monDsegs, texts: monText, furn: [{ b: [-0.5, -0.5, 1.5, 1.5] }] });
  assert.equal(out.length, 1);
  assert.equal(out[0].sparse, 'monitor');
});

/* (2) の対照：文字が決め手でない帯（洗面台）は、大きな箱に入れば今までどおり消える */
test('洗面台：中心が大きな家具の箱に入れば候補にならない（文字の帯だけが例外）', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: basinDsegs, furn: [{ b: [-0.5, -0.5, 1.5, 1.5] }] });
  assert.equal(out.length, 0);
});

/* (2) の対照：文字の帯でも、同じ大きさの箱と重なれば今までどおり消える */
test('モニター：同じ大きさの箱と重なれば候補にならない（大きな箱だけが例外）', () => {
  const out = detectSparseCandidates({ segs: [], dsegs: monDsegs, texts: monText, furn: [{ b: [0, 0, 0.05, 0.727] }] });
  assert.equal(out.length, 0);
});

test('確認リスト：sparse のエアコンは「要確認」で、理由に「AC」の文字を明記する', () => {
  const q = buildReviewQueue({
    fixtures: [],
    furn: [
      { j: 0, b: [0, 0, 0.25, 0.8], category: 'エアコン', score: 0, second: null, secondScore: 0, sizeVeto: null, sparse: 'ac-wall', state: 'check', decision: null },
      { j: 1, b: [0, 0, 0.05, 0.727], category: 'モニター', score: 0, second: null, secondScore: 0, sizeVeto: null, sparse: 'monitor', state: 'check', decision: null },
    ],
    faces: [], fixNames: {}, countableTypes: [],
  });
  const items = q.rows.map(r => r.item || r.items[0]);
  const ac = items.find(i => i.key === 0), mn = items.find(i => i.key === 1);
  assert.equal(ac.state, 'check');
  assert.match(ac.reason, /「AC」の文字/);
  assert.equal(mn.state, 'check');
  assert.match(mn.reason, /「モニター」の文字/);
});
