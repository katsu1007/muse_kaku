/* 器具の救済（js/fixrescue.js）：壁も器具も同じレイヤーに描く図面で、読み取りが壁のレイヤーごと
 * 外して消えた器具を、アプリ側で拾い直す。読み取り（エンジン）の器具が優先で、二重に数えない */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rescueFixtures, mergeFixtures, rescueLayers, KF_tubs, KF_sameRow, KF_counterFrame } from '../js/fixrescue.js';

/* 便器の形（タンク＋楕円の鉢）を KE の図形（mm）で作る。置き場所は原点、大きさ 390×700mm */
const toiletEnts = (ly, dx = 0, dy = 0) => {
  const out = [];
  /* タンク：390×150 の四角（短い線4本） */
  const T = [[dx, dy + 550], [dx + 390, dy + 550], [dx + 390, dy + 700], [dx, dy + 700]];
  for (let i = 0; i < 4; i++) out.push({ k: 'line', ly, a: T[i], b: T[(i + 1) % 4] });
  /* 鉢：楕円（小さな直線の連なり＝曲線として数えられる） */
  const pts = [];
  for (let k = 0; k < 16; k++) { const a = k * 2 * Math.PI / 16; pts.push([dx + 195 + 195 * Math.cos(a), dy + 275 + 275 * Math.sin(a)]); }
  out.push({ k: 'poly', ly, pts, closed: true });
  return out;
};
/* 壁の線（長い直線8本、合計28.4m）。便器には触らない場所に置く */
const wallEnts = ly => [
  [-2000, 2000, 3000, 2000], [-2000, 2150, 3000, 2150], [-2000, -1000, 3000, -1000], [-2000, -1150, 3000, -1150],
  [-2000, -1000, -2000, 2000], [3000, -1000, 3000, 2000], [-2000, 2000, -2000, 3200], [3000, 2000, 3000, 3200],
].map(([x1, y1, x2, y2]) => ({ k: 'line', ly, a: [x1, y1], b: [x2, y2] }));
/* 扉の円弧（半径900mm・90°） */
const doorArc = ly => ({ k: 'arc', ly, c: [2000, 300], r: 900, sweep: 90, pts: [[2900, 300], [2636, 936], [2000, 1200]] });

/* 混在レイヤー MIX：壁＋扉＋便器が全部同じレイヤー */
const mixedEnts = (ly = 'MIX') => [...wallEnts(ly), doorArc(ly), ...toiletEnts(ly)];
/* 図面（m）：壁の線と、便器の背の壁 */
const planOf = () => ({
  segs: [
    ...wallEnts('MIX').map(e => [...e.a.map(v => v / 1000), ...e.b.map(v => v / 1000)]),
    [-0.5, 0.72, 1.0, 0.72],
  ],
  faces: [],
});

test('壁も器具も同じレイヤーの器具が救済される', () => {
  const r = rescueFixtures(mixedEnts(), planOf(), 0, []);
  assert.equal(r.length, 1);
  assert.equal(r[0].t, 'toilet');
  assert.equal(r[0].src, 'rescue');
  assert.equal(r[0].ly, 'MIX');
  assert.deepEqual(r[0].b, [0, 0, 0.39, 0.7]);
});

test('救済の対象レイヤーの判定（壁レイヤー＋扉の円弧）', () => {
  const mm = mixedEnts().map(e => e.k === 'line'
    ? { ...e, a: e.a.map(v => v / 1000), b: e.b.map(v => v / 1000) }
    : e.k === 'arc' ? { ...e, c: e.c.map(v => v / 1000), r: e.r / 1000, pts: e.pts.map(p => p.map(v => v / 1000)) }
    : { ...e, pts: e.pts.map(p => p.map(v => v / 1000)) });
  assert.deepEqual(rescueLayers(mm), ['MIX']);
});

test('読み取りが拾った器具と重なる候補は出さない（エンジン優先）', () => {
  const engine = [{ t: 'toilet', b: [0, 0, 0.39, 0.7], back: 'N', out: null }];
  assert.deepEqual(rescueFixtures(mixedEnts(), planOf(), 0, engine), []);
});

test('扉の円弧が無い壁レイヤーは救済しない（ただの壁の層）', () => {
  const ents = [...wallEnts('WALL'), ...toiletEnts('WALL')];
  assert.deepEqual(rescueFixtures(ents, planOf(), 0, []), []);
});

test('壁でない普通のレイヤーには発火しない', () => {
  assert.deepEqual(rescueFixtures(toiletEnts('SAN'), planOf(), 0, []), []);
});

test('家具系の名前のレイヤーは救済しない', () => {
  assert.deepEqual(rescueFixtures(mixedEnts('家具'), planOf(), 0, []), []);
});

test('回転した図面でも、器具の位置と向きが図面の向きに戻る', () => {
  const rot = Math.PI / 2;
  const R = p => [-p[1], p[0]]; /* +90°（図面の向き） */
  const plan = { segs: planOf().segs.map(s => [...R([s[0], s[1]]), ...R([s[2], s[3]])]), faces: [] };
  const r = rescueFixtures(mixedEnts(), plan, rot, []);
  assert.equal(r.length, 1);
  assert.equal(r[0].t, 'toilet');
  assert.deepEqual(r[0].b, [-0.7, 0, 0, 0.39]);
  assert.equal(r[0].back, 'W');
});

test('mergeFixtures は読み取り分を先に、そのまま足す', () => {
  const a = { t: 'sink', b: [0, 0, 1, 1] }, b = { t: 'toilet', b: [2, 2, 3, 3], src: 'rescue' };
  assert.deepEqual(mergeFixtures([a], [b]), [a, b]);
  assert.deepEqual(mergeFixtures(null, null), []);
  assert.deepEqual(mergeFixtures([a], []), [a]);
});

test('材料が無い・図面が無い時は空（読み込みを止めない）', () => {
  assert.deepEqual(rescueFixtures(null, planOf(), 0, []), []);
  assert.deepEqual(rescueFixtures(mixedEnts(), null, 0, []), []);
  assert.deepEqual(rescueFixtures([], planOf(), 0, []), []);
});

/* 和便器の形（sw.51）：細長い楕円の鉢（275×655mm）を12個の円弧で描く＋中央の排水口の丸（φ100mm）。
 * 輪郭（曲線のかたまり）で決めるので、箱は鉢そのものの大きさになる */
const washikiEnts = (ly, dx = 0, dy = 0) => {
  const out = [];
  const cx = dx + 137.5, cy = dy + 327.5, rx = 137.5, ry = 327.5;
  for (let k = 0; k < 12; k++) {
    const a0 = k * 2 * Math.PI / 12, a1 = (k + 1) * 2 * Math.PI / 12, am = (a0 + a1) / 2;
    out.push({ k: 'arc', ly, c: [cx, cy], r: 300, sweep: 30, pts: [
      [cx + rx * Math.cos(a0), cy + ry * Math.sin(a0)],
      [cx + rx * Math.cos(am), cy + ry * Math.sin(am)],
      [cx + rx * Math.cos(a1), cy + ry * Math.sin(a1)],
    ] });
  }
  out.push({ k: 'circle', ly, c: [cx, cy], r: 50 });
  return out;
};
/* ロータンクの三角（320×320mm、斜めの線あり）＋小さい丸。和便器の100mm北に置く */
const lowTankEnts = (ly, dx = 0, dy = 755) => [
  { k: 'line', ly, a: [dx, dy], b: [dx + 320, dy] },
  { k: 'line', ly, a: [dx, dy], b: [dx, dy + 320] },
  { k: 'line', ly, a: [dx + 320, dy], b: [dx, dy + 320] },
  { k: 'circle', ly, c: [dx + 160, dy + 95], r: 30 },
];
const planTank = () => ({ segs: [...planOf().segs, [-0.5, 1.095, 1.0, 1.095], [-0.5, 1.245, 1.0, 1.245]], faces: [] });

test('和便器：細長い楕円の鉢は便器として救済され、印 jbowl と鉢の箱が付く（sw.51）', () => {
  const r = rescueFixtures([...wallEnts('MIX'), doorArc('MIX'), ...washikiEnts('MIX')], planOf(), 0, []);
  assert.equal(r.length, 1);
  assert.equal(r[0].t, 'toilet');
  assert.equal(r[0].how, 'jbowl');
  assert.deepEqual(r[0].b, [0, 0, 0.275, 0.655]);
});

test('和便器のそばのロータンク（三角）は数えない。単独なら手洗いとして残る（sw.51）', () => {
  const withW = rescueFixtures([...wallEnts('MIX'), doorArc('MIX'), ...washikiEnts('MIX'), ...lowTankEnts('MIX')], planTank(), 0, []);
  assert.equal(withW.length, 1);
  assert.equal(withW[0].how, 'jbowl');
  const alone = rescueFixtures([...wallEnts('MIX'), doorArc('MIX'), ...lowTankEnts('MIX')], planTank(), 0, []);
  assert.equal(alone.length, 1);
  assert.equal(alone[0].t, 'sink');
});

/* ===== sw.87：角の丸い四角の槽（KF_tubs／KF_sameRow／KF_counterFrame） ===== */
/* 550×420mm の角丸の槽（角 R40mm）を、直線4本＋角の円弧4本で作る（m 単位）。
 * 直線の端と円弧の端は同じ点でつながる */
const tubItem = (pts, cv, k) => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { pts, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], cv, k, circ: false };
};
const tubItems = (dx = 0) => {
  const s = p => [p[0] + dx, p[1]];
  return [
    tubItem([s([0.04, 0.42]), s([0.51, 0.42])], 0, 'line'),
    tubItem([s([0.04, 0]), s([0.51, 0])], 0, 'line'),
    tubItem([s([0, 0.04]), s([0, 0.38])], 0, 'line'),
    tubItem([s([0.55, 0.04]), s([0.55, 0.38])], 0, 'line'),
    tubItem([s([0.04, 0.42]), s([0.0247, 0.417]), s([0.0117, 0.4083]), s([0.003, 0.3953]), s([0, 0.38])], 3, 'poly'),
    tubItem([s([0.55, 0.38]), s([0.547, 0.3953]), s([0.5383, 0.4083]), s([0.5253, 0.417]), s([0.51, 0.42])], 3, 'poly'),
    tubItem([s([0, 0.04]), s([0.003, 0.0247]), s([0.0117, 0.0117]), s([0.0247, 0.003]), s([0.04, 0])], 3, 'poly'),
    tubItem([s([0.51, 0]), s([0.5253, 0.003]), s([0.5383, 0.0117]), s([0.547, 0.0247]), s([0.55, 0.04])], 3, 'poly'),
  ];
};
const drain60 = (cx, cy) => ({ k: 'circle', b: [cx - 0.03, cy - 0.03, cx + 0.03, cy + 0.03] });

test('KF_tubs：角丸の槽2つを取り出し、排水口の丸がある物だけ drain が付く', () => {
  const g = [...tubItems(0), ...tubItems(0.85), drain60(0.27, 0.21)];
  const tb = KF_tubs(g);
  assert.equal(tb.length, 2);
  assert.deepEqual(tb[0].b, [0, 0, 0.55, 0.42]);
  assert.deepEqual(tb[1].b, [0.85, 0, 1.4, 0.42]);
  assert.equal(tb[0].drain, true);
  assert.equal(tb[1].drain, false);
});

test('KF_tubs：大きすぎる槽は取らない（1辺 0.95m 超）', () => {
  const big = tubItems(0).map(o => ({ ...o, pts: o.pts.map(p => [p[0] * 2, p[1] * 2]), b: o.b.map(v => v * 2) }));
  assert.deepEqual(KF_tubs(big), []);
});

test('KF_sameRow：同じ大きさで揃って並び、すき間 30cm なら同じ列', () => {
  const tb = KF_tubs([...tubItems(0), ...tubItems(0.85)]);
  assert.equal(KF_sameRow(tb[0], tb[1], tb), true);
  assert.equal(KF_sameRow(tb[0], tb[0], tb), true);
});

test('KF_sameRow：すき間が 60cm を超えると同じ列ではない', () => {
  const tb = KF_tubs([...tubItems(0), ...tubItems(1.2)]);
  assert.equal(tb.length, 2);
  assert.equal(KF_sameRow(tb[0], tb[1], tb), false);
});

test('KF_counterFrame：上下の枠の線が2つの槽を跨ぐと枠あり、鉢の縁だけでは枠なし', () => {
  const tb = KF_tubs([...tubItems(0), ...tubItems(0.85)]);
  const boxes = tb.map(t => t.b);
  const frame = [[-0.1, 0.5, 1.5, 0.5], [-0.1, -0.05, 1.5, -0.05]];
  assert.equal(KF_counterFrame(boxes, frame), true);
  const rims = [[0.04, 0.42, 0.51, 0.42], [0.89, 0.42, 1.36, 0.42], [0.04, 0, 0.51, 0], [0.89, 0, 1.36, 0]];
  assert.equal(KF_counterFrame(boxes, rims), false);
  assert.equal(KF_counterFrame(boxes, []), false);
  assert.equal(KF_counterFrame([boxes[0]], frame), false);
});

/* ===== detail ルール（2026-12-08）：メーカーの細かい図の洋便器 ===== */
/* 553×668mm の箱に、縦横の細かい格子（310本の短い線）＋小さい円弧160個＋丸1個。
 * 線の総延長が長いので、壁レイヤーの判定（長い線が6割以上）が通るよう壁の線は10m×8本にする */
const longWallEnts = ly => [
  [-5000, 5000, 5000, 5000], [-5000, 5150, 5000, 5150], [-5000, -5000, 5000, -5000], [-5000, -5150, 5000, -5150],
  [-5000, -5000, -5000, 5000], [5000, -5000, 5000, 5000], [-5000, 5000, -5000, 6000], [5000, 5000, 5000, 6000],
].map(([x1, y1, x2, y2]) => ({ k: 'line', ly, a: [x1, y1], b: [x2, y2] }));
const detailEnts = (ly, dx = 0, dy = 0) => {
  const out = [];
  const X0 = dx, Y0 = dy, X1 = dx + 553, Y1 = dy + 668;
  for (let i = 0; i < 13; i++) { const x = X0 + i * 46; for (let k = 0; k < 12; k++) { const y0 = Y0 + k * 668 / 12, y1 = Y0 + (k + 1) * 668 / 12; out.push({ k: 'line', ly, a: [x, y0], b: [x, y1] }); } }
  for (let j = 0; j < 14; j++) { const y = Y0 + j * 668 / 13; for (let k = 0; k < 11; k++) { const x0 = X0 + k * 553 / 11, x1 = X0 + (k + 1) * 553 / 11; out.push({ k: 'line', ly, a: [x0, y], b: [x1, y] }); } }
  for (let i = 0; i < 160; i++) { const cx = X0 + 20 + (i % 16) * 33, cy = Y0 + 20 + Math.floor(i / 16) * 60;
    out.push({ k: 'arc', ly, c: [cx, cy], r: 8, sweep: 90, pts: [[cx + 8, cy], [cx + 5.7, cy + 5.7], [cx, cy + 8]] }); }
  out.push({ k: 'circle', ly, c: [X0 + 276, Y0 + 334], r: 30 });
  return out;
};
/* 断面のハッチング：710×429mm の四角の枠（90mm ずつの短い線）＋45°の短い斜めの線24本。
 * 斜めの線は枠の辺に触れて1つのかたまりになる。便器の大きさだが曲線が無い */
const hatchEnts = (ly, dx = 0, dy = 0) => {
  const out = [];
  const X0 = dx, Y0 = dy, X1 = dx + 710, Y1 = dy + 429;
  for (let x = X0; x < X1; x += 90) out.push({ k: 'line', ly, a: [x, Y0], b: [Math.min(x + 90, X1), Y0] });
  for (let x = X0; x < X1; x += 90) out.push({ k: 'line', ly, a: [x, Y1], b: [Math.min(x + 90, X1), Y1] });
  for (let y = Y0; y < Y1; y += 90) out.push({ k: 'line', ly, a: [X0, y], b: [X0, Math.min(y + 90, Y1)] });
  for (let y = Y0; y < Y1; y += 90) out.push({ k: 'line', ly, a: [X1, y], b: [X1, Math.min(y + 90, Y1)] });
  for (let i = 0; i < 12; i++) { const x = X0 + 60 + i * 50; out.push({ k: 'line', ly, a: [x, Y0], b: [x + 42, Y0 + 42] }); }
  for (let i = 0; i < 12; i++) { const y = Y0 + 60 + i * 30; out.push({ k: 'line', ly, a: [X0, y], b: [X0 + 42, y + 42] }); }
  return out;
};
test('detail ルール：線300本以上・曲線150本以上・553×668mm は洋便器として救済される（how:detail）', () => {
  const r = rescueFixtures([...longWallEnts('MIX'), doorArc('MIX'), ...detailEnts('MIX')], planOf(), 0, []);
  assert.equal(r.length, 1);
  assert.equal(r[0].t, 'toilet');
  assert.equal(r[0].how, 'detail');
  assert.deepEqual(r[0].b, [0, 0, 0.553, 0.668]);
});

test('ハッチングのガード：便器の大きさでも曲線が無く平行な斜めの線だけなら器具にならない', () => {
  const r = rescueFixtures([...wallEnts('MIX'), doorArc('MIX'), ...hatchEnts('MIX')], planOf(), 0, []);
  assert.deepEqual(r, []);
});
/* 四角の中の×印（天井点検口）の除去は入れていない（2026-12-08）：gen の×印除去を入れると
 * 三井屋のブース便器の箱は真の寸法になるが、現況図の小便器 F12（582×703）の箱が
 * 380×380 の手洗いに縮んで小便器が1つ減る。×印除去は小便器を守る手当てと一緒に見直す */
