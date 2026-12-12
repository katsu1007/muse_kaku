/* 線の説明の割合（js/coverage.js）のテスト。表示関数（coverageRowsHtml）は
 * tests/zoneentries.test.mjs と同じく、project.js から関数の原文を抜き出して
 * 確かめる（project.js を Node に直接 import するとハングするため）。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { computeCoverage } from '../js/coverage.js';

const sq = [[0, 0], [2, 0], [2, 2], [0, 2]];
const faceInput = {
  segs: [[0, 0, 2, 0], [2, 0, 2, 2], [2, 2, 0, 2], [0, 2, 0, 0], [0, 0, 2, 2]],
  layers: ['壁', '壁', '壁', '壁', '斜線'],
  faces: [{ i: 1, poly: sq }],
  fixtures: [], furn: [], doors: [], open: {}, texts: [], dims: [],
};

test('区画の面の辺に載る線を説明が付いたと数え、対角線は付かないとする', () => {
  const r = computeCoverage(faceInput);
  assert.equal(r.totalSegs, 5);
  assert.equal(r.byCat.face, 8);
  assert.equal(r.byCatSegs.face, 4);
  assert.equal(r.unexplainedLen, 2.828);
  assert.equal(r.unexplainedSegs, 1);
  assert.ok(Math.abs(r.explainedPct - 8 / 10.828) < 0.0001);
  assert.equal(r.explainedPct, r.explainedPctTotal); // 寸法線らしい線が無ければ分母は同じ
  assert.equal(r.byColor, null);
  assert.deepEqual(r.byLayer, [{ layer: '斜線', len: 2.828, segs: 1 }]);
});

test('器具・開口・家具を優先順に1本ずつ数え、重複計上しない', () => {
  const r = computeCoverage({
    segs: [[5, 5, 5.6, 5], [3, 0, 4.2, 0], [6, 6, 6.5, 6], [0, 0, 2, 2]],
    layers: ['器具', '開口', '家具', '斜線'],
    faces: [{ i: 1, poly: sq }],
    fixtures: [{ t: 'toilet', b: [5, 5, 5.6, 5.6] }],
    furn: [{ b: [5, 5, 5.6, 5.6] }, { b: [6, 6, 6.5, 6.5] }],
    doors: [], open: { 1: [{ ty: 'd', len: 1.2, a: [3, 0], b: [4.2, 0], n: [0, 1] }] },
    texts: [], dims: [],
  });
  /* [5,5,5.6,5] は器具の箱と家具の箱の両方に入るが、器具が優先で1本だけ */
  assert.equal(r.byCat.fixture, 0.6);
  assert.equal(r.byCat.opening, 1.2);
  assert.equal(r.furnLen, 0.5);
  assert.equal(r.furnSegs, 1);
  assert.equal(r.explainedLen, 1.8);
  assert.equal(r.unexplainedLen, 2.828);
});

test('ドアの円弧と扉の板に載る線を開口として数える', () => {
  const r = computeCoverage({
    segs: [[1, 0, 0.866, 0.5], [0, 0, 1, 0], [3, 3, 4, 3]],
    faces: [], fixtures: [], furn: [],
    doors: [{ c: [0, 0], m: [1, 0], r: 1 }],
    open: {}, texts: [], dims: [],
  });
  assert.equal(r.byCat.opening, 1.518);
  assert.equal(r.unexplainedLen, 1);
});

test('許容差の境界：面の辺から1cm以内は載ると見なし、5cm離れれば付かないとする', () => {
  const on = computeCoverage({ ...faceInput, segs: [[0, 0.005, 2, 0.005]], layers: ['壁'] });
  assert.equal(on.byCat.face, 2);
  const off = computeCoverage({ ...faceInput, segs: [[0, 0.05, 2, 0.05]], layers: ['壁'] });
  assert.equal(off.byCat.face, 0);
  assert.equal(off.unexplainedLen, 2);
});

test('DXFの寸法線らしい線は別枠にし、分母から除く', () => {
  const r = computeCoverage({
    segs: [[0, -0.3, 2, -0.3], [0, 0, 2, 0]],
    faces: [], fixtures: [], furn: [], doors: [], open: {}, texts: [],
    dims: [{ type: 'linear', value: 2000, text: '2000', x: 1000, y: -300, p1: { x: 0, y: 0 }, p2: { x: 2000, y: 0 }, angle: 0 }],
  });
  assert.equal(r.dimLikeLen, 2);
  assert.equal(r.dimLikeSegs, 1);
  assert.equal(r.unexplainedLen, 2);
  assert.equal(r.denomLen, 2);
  assert.equal(r.explainedPct, 0);
  assert.equal(r.explainedPctTotal, 0);
});

test('JWWの寸法線らしい線は寸法値テキストのそばの線とする', () => {
  const r = computeCoverage({
    segs: [[0, 0, 2, 0], [0, 0, 0, 2]],
    faces: [], fixtures: [], furn: [], doors: [], open: {},
    texts: [{ t: '1200', x: 1, y: 0.05 }], dims: [],
  });
  assert.equal(r.dimLikeLen, 2);
  assert.equal(r.dimLikeSegs, 1);
  assert.equal(r.unexplainedLen, 2);
  assert.equal(r.denomLen, 2);
});

test('JWWで1桁の数字・文字は寸法値と見なさない', () => {
  const r = computeCoverage({
    segs: [[0, 0, 2, 0]],
    faces: [], fixtures: [], furn: [], doors: [], open: {},
    texts: [{ t: '3', x: 1, y: 0.05 }, { t: 'トイレ', x: 1, y: -0.05 }], dims: [],
  });
  assert.equal(r.dimLikeLen, 0);
  assert.equal(r.unexplainedLen, 2);
});

test('空・欠損入力でも落ちない', () => {
  for (const inp of [{}, null, undefined, { segs: 'x' }, { segs: [[0, 0, NaN, 0], [0, 0, 1, 0]] }, { segs: [[0, 0, 0, 0]] }]) {
    const r = computeCoverage(inp);
    assert.equal(typeof r.totalLen, 'number');
    assert.equal(typeof r.explainedPct, 'number');
    assert.equal(r.byColor, null);
    assert.ok(Array.isArray(r.notes));
  }
  assert.equal(computeCoverage({ segs: [[0, 0, NaN, 0], [0, 0, 1, 0]] }).totalSegs, 1);
  assert.equal(computeCoverage({}).totalLen, 0);
  assert.equal(computeCoverage({}).explainedPct, 0);
});

test('layersがnullならbyLayerはnull、あれば説明の付かない線だけを長い順に並べる', () => {
  const noLayers = computeCoverage({ segs: [[0, 0, 1, 0]] });
  assert.equal(noLayers.byLayer, null);
  assert.ok(noLayers.notes.some(n => n.includes('レイヤー')));
  const withLayers = computeCoverage({
    segs: [[0, 1, 1, 1], [0, 2, 3, 2], [0, 0, 2, 0]],
    layers: ['A', 'B', '壁'],
    faces: [{ i: 1, poly: [[0, 0], [2, 0], [2, 0.1], [0, 0.1]] }],
    fixtures: [], furn: [], doors: [], open: {}, texts: [], dims: [],
  });
  /* [0,0,2,0] は面の辺（y=0）に載るので説明が付き、レイヤー別には出ない */
  assert.deepEqual(withLayers.byLayer, [{ layer: 'B', len: 3, segs: 1 }, { layer: 'A', len: 1, segs: 1 }]);
});

/* ---- 表示関数 coverageRowsHtml（project.js から抜き出して確かめる） ---- */
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../js/project.js'), 'utf8');
const m = src.match(/function coverageRowsHtml\(d\) \{[\s\S]*?\n\}/);
assert(m, 'coverageRowsHtml の原文が見つからない');
const esc = s => String(s ?? '').replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const coverageRowsHtml = new Function('esc', `${m[0]}; return coverageRowsHtml;`)(esc);

const cov = {
  totalLen: 100, totalSegs: 10, explainedLen: 75.3, explainedPct: 0.753, explainedPctTotal: 0.7,
  byCat: { face: 50, fixture: 20, opening: 5.3 }, denomLen: 100,
  dimLikeLen: 0, dimLikeSegs: 0, furnLen: 2, furnSegs: 1,
  unexplainedLen: 24.7, unexplainedPct: 0.247,
  byLayer: [
    { layer: 'L1', len: 10, segs: 2 }, { layer: 'L2', len: 8, segs: 1 },
    { layer: 'L3', len: 3, segs: 1 }, { layer: 'L4', len: 2, segs: 1 },
    { layer: 'L5', len: 1, segs: 1 }, { layer: 'L6', len: 0.7, segs: 1 },
  ],
  byColor: null, notes: [],
};

test('coverageが無ければ表示しない', () => {
  assert.equal(coverageRowsHtml({}), '');
  assert.equal(coverageRowsHtml({ coverage: null }), '');
  assert.equal(coverageRowsHtml(null), '');
});

test('割合・内訳・説明の付かない線・家具の線を表示行で出す', () => {
  const h = coverageRowsHtml({ coverage: cov });
  assert.ok(h.includes('75.3%'), h);
  assert.ok(h.includes('24.7m'), h);
  assert.ok(h.includes('区画の面 50m'), h);
  assert.ok(h.includes('家具の線：2m'), h);
  assert.ok(!h.includes('<button'), '場所へ飛べないのでボタンにしない');
});

test('説明の付かないレイヤーは上位5件＋他の合計を出す', () => {
  const h = coverageRowsHtml({ coverage: cov });
  for (const L of ['L1', 'L2', 'L3', 'L4', 'L5']) assert.ok(h.includes(L), h);
  assert.ok(!h.includes('L6'), '6件目は上位5件に入れない');
  assert.ok(h.includes('他 1レイヤー'), h);
  assert.ok(h.includes('0.7m'), h);
});

test('レイヤー情報が無い時はその旨を出す', () => {
  const h = coverageRowsHtml({ coverage: { ...cov, byLayer: null } });
  assert.ok(h.includes('レイヤー別は出せません'), h);
});
