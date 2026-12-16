/* 読み直しで手直しを引き継ぐ（js/rereadcarry.js）。
 * 候補2：zoneWork・zoneH・faceOff・sheetUse・places・lights・walls・固定ゾーンが
 * 無言で消える／ファイル名が変わると引き継ぎ全落ち、への対策。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchFaces, drawingSimilarity, manualSummary, carryManual } from '../js/rereadcarry.js';

const sq = (x, y, s = 2) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const face = (i, x, y, s = 2) => ({ i, poly: sq(x, y, s), area: s * s, cx: x + s / 2, cy: y + s / 2 });
const segsOf = faces => faces.flatMap(f => f.poly.map((q, k) => { const n = f.poly[(k + 1) % f.poly.length]; return [q[0], q[1], n[0], n[1]]; }));

test('区画の対応付け：輪郭一致と、少しずれた物の近さ一致', () => {
  const oldF = [face(0, 0, 0), face(1, 4, 0), face(2, 8, 0)];
  const newF = [face(10, 4, 0), face(11, 0.02, 0.01), face(12, 20, 20)];
  const m = matchFaces(oldF, newF);
  assert.equal(m.get(0), 11); // 重心が少しずれた物
  assert.equal(m.get(1), 10); // 輪郭完全一致
  assert.equal(m.has(2), false); // 対応なし
});

test('区画の対応付け：同じ形が2つある時は曖昧として移さない', () => {
  const oldF = [face(0, 0, 0), face(1, 0, 0)];
  const newF = [face(10, 0, 0)];
  assert.equal(matchFaces(oldF, newF).size, 0);
});

test('同じ図面かは中身で見る（ファイル名に依らない）', () => {
  const faces = [face(0, 0, 0), face(1, 4, 0), face(2, 8, 0), face(3, 12, 0)];
  const oldD = { plan: { faces, segs: segsOf(faces) } };
  const same = drawingSimilarity(oldD, { faces, segs: segsOf(faces) });
  assert.equal(same.same, true);
  assert.equal(same.segRatio, 1);
  /* 改訂：1部屋だけ変わった */
  const revFaces = [faces[0], faces[1], faces[2], face(3, 12, 0, 3)];
  assert.equal(drawingSimilarity(oldD, { faces: revFaces, segs: segsOf(revFaces) }).same, true);
  /* 別の図面 */
  const other = [face(0, 100, 100), face(1, 110, 100)];
  assert.equal(drawingSimilarity(oldD, { faces: other, segs: segsOf(other) }).same, false);
  /* 材料が無い時は判定できない */
  assert.equal(drawingSimilarity({}, { faces: [], segs: [] }).same, false);
});

test('手直しの件数一覧：0件は出さない', () => {
  const s = manualSummary({ zoneWork: { 0: {} }, zoneH: { 0: 3 }, places: [{ id: 'a' }], scaleUser: 1 });
  assert.deepEqual(s.map(x => x.label), ['工事の選択', '天井高の手入力', '図面に置いた物', '手入力の換算係数']);
  assert.deepEqual(manualSummary(null), []);
  assert.deepEqual(manualSummary({}), []);
});

const oldDrawing = () => {
  const faces = [face(0, 0, 0), face(1, 4, 0), face(2, 8, 0)];
  return {
    plan: { faces, segs: segsOf(faces) },
    zoneWork: { 0: { floor: ['a'] }, 2: { floor: ['b'] } },
    zoneH: { 1: 3.1 },
    faceOff: { 2: true },
    faceJoin: { 2: 1 },
    sheetUse: { '0,0': false, '999,999': true },
    places: [{ id: 'p1', item: 'x', where: 'pt', p: [1, 1] }, { id: 'p2', item: 'y', where: 'area', faces: [0], pts: [[1, 1], [2, 2]] }],
    lights: [{ id: 'L1', x: 1, y: 1 }], switches: [{ id: 'S1', x: 0, y: 0 }],
    link: { L1: 'S1', Lx: 'S1' },
    walls: [{ id: 'w1', len: 4, h: 2.7, segs: [0, 1] }],
    hatsu: [{ id: 'h1', rect: [0, 0, 1, 1] }],
    zones: [{ id: 'z1', name: '手直し', fixed: true, faces: [0, 1], area: 99, x: 1, y: 1 },
            { id: 'z2', name: '自動', fixed: false, faces: [2], area: 4, x: 9, y: 1 }],
    review: { faces: { 0: { d: 'reject' } }, zones: {}, fin: { '仕上X': { d: 'adopt' } } },
  };
};
const newDrawing = () => {
  const faces = [face(10, 4, 0), face(11, 0, 0)]; // 区画2は消えた改訂
  return {
    plan: { faces, segs: segsOf(faces) },
    analysis: { sheets: [{ box: [0, 0, 10, 10] }, { box: [20, 0, 30, 10] }] },
    zones: [{ id: 'za', name: '自動A', fixed: false, faces: [10, 11], area: 8, x: 1, y: 1 }],
  };
};

test('手直しの引き継ぎ：合う物は移り、合わない物は消えた側に数える', () => {
  const nd = newDrawing();
  const { carried, lost } = carryManual(oldDrawing(), nd);
  const c = Object.fromEntries(carried.map(x => [x.label, x.count]));
  const l = Object.fromEntries(lost.map(x => [x.label, x.count]));
  assert.deepEqual(nd.zoneWork, { 11: { floor: ['a'] } }); // 区画0→11、区画2分は消えた
  assert.deepEqual(nd.zoneH, { 10: 3.1 });
  assert.equal(nd.faceOff, undefined);
  assert.equal(nd.faceJoin, undefined); // 片側が消えたので移らない
  assert.deepEqual(nd.sheetUse, { '0,0': false });
  assert.equal(nd.places.length, 2);
  assert.deepEqual(nd.places[1].faces, [11]);
  assert.equal(nd.lights.length, 1);
  assert.deepEqual(nd.link, { L1: 'S1' }); // 存在しない照明のつなぎ替えは落とす
  assert.equal(nd.walls.length, 1);
  assert.equal(nd.hatsu.length, 1);
  /* 固定ゾーンが残り、自動ゾーンはその区画を外して残る（面積20未満・区画0で消える） */
  assert.equal(nd.zones.length, 1);
  assert.equal(nd.zones[0].name, '手直し');
  assert.deepEqual(nd.zones[0].faces.sort(), [10, 11]);
  assert.equal(c['工事の選択'], 1);
  assert.equal(l['工事の選択'], 1);
  assert.equal(l['「区画ではない」の印'], 1);
  assert.equal(l['図を使う／使わないの選択'], 1);
  assert.equal(l['区画・ゾーン・仕上げの判断'], 2); // 決めどおりリセット、ただし明示
});

test('辺の手直し：直す前の輪郭が合う区画へ当て直す', () => {
  const od = oldDrawing();
  const fixedPoly = sq(0, 0, 2.2);
  od.faceFix = { 0: { poly: fixedPoly, area: 4.84, oPoly: sq(0, 0), oArea: 4 } };
  od.plan.faces[0] = { ...od.plan.faces[0], poly: fixedPoly, area: 4.84 };
  const nd = newDrawing();
  const { carried, lost } = carryManual(od, nd);
  const f = nd.plan.faces.find(x => x.i === 11);
  assert.deepEqual(f.poly, fixedPoly);
  assert.equal(f.area, 4.84);
  assert.ok(nd.faceFix[11]);
  assert.equal(carried.find(x => x.label === '区画の辺の手直し').count, 1);
  assert.equal(lost.find(x => x.label === '区画の辺の手直し'), undefined);
});
