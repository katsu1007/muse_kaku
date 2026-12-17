/* 壁面積の束（2026-12-17）：窓の控除（ty 'w'）と引き戸・自動ドア・開口の候補出し。
 * 形は難しめ図面（upload-636881ac.dxf）の実測を m 単位で再現した物：
 * 引き戸＝壁の切れ目の中の薄い扉矩形 0.95×0.04、自動ドア＝小口線で区切られた
 * 壁区間 1.6m＋扉矩形2枚、開口＝小口線で区切られた壁区間 1.2m のみ。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomGeom, WIN_H_DEFAULT } from '../js/calc.js';
import { detectOpenings } from '../js/openings.js';

const rect = (i, x0, y0, x1, y1) => ({ i, poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const room = openRuns => ({ shape: 'free', area: 20, perim: 20, h: 2.4, qty: 1, doors: 0, winCount: 0, windows: [], openRuns });

/* ===== 窓の控除（calc.js） ===== */

test('窓ラン（ty w）は幅×既定の窓高で引き、巾木は引かない', () => {
  const g = roomGeom(room([{ ty: 'w', len: 2 }]));
  assert.equal(g.openings, 2 * WIN_H_DEFAULT);
  assert.equal(g.wall, 20 * 2.4 - 2 * WIN_H_DEFAULT);
  assert.equal(g.base, 20);
  assert.equal(g.openAuto.windows, 1);
  assert.equal(g.openAuto.gaps, 0);
});

test('窓ランに winH があれば幅×winH で引く（天井高で頭打ち）', () => {
  assert.equal(roomGeom(room([{ ty: 'w', len: 2, winH: 1.8 }])).openings, 3.6);
  assert.equal(roomGeom(room([{ ty: 'w', len: 2, winH: 3 }])).openings, 4.8);
});

test('winH の付いた切れ目ランも窓として扱い、巾木は引かない', () => {
  const g = roomGeom(room([{ ty: 'g', len: 1.8, winH: 1.2 }]));
  assert.equal(g.openings, 2.16);
  assert.equal(g.base, 20);
});

test('切れ目ラン（winH 無し）は従来どおり全高で引き、巾木も引く', () => {
  const g = roomGeom(room([{ ty: 'g', len: 1 }]));
  assert.equal(g.openings, 2.4);
  assert.equal(g.base, 19);
});

test('窓ランがある部屋は手動窓（数・寸法）を使わない（二重控除防止）', () => {
  const base = { shape: 'free', area: 20, perim: 20, h: 2.4, qty: 1, doors: 0 };
  const a = roomGeom({ ...base, winCount: 1, windows: [], openRuns: [{ ty: 'w', len: 1.8 }] });
  assert.equal(a.openings, 2.16); /* 窓ラン 1.8×1.2 のみ。winCount の 1.6㎡ は足さない */
  const b = roomGeom({ ...base, winCount: 0, windows: [{ w: 1800, h: 1200, n: 1 }], openRuns: [{ ty: 'g', len: 1.8, winH: 1.2 }] });
  assert.equal(b.openings, 2.16); /* 寸法窓も足さない */
  const c = roomGeom({ ...base, winCount: 1, windows: [], openRuns: [{ ty: 'd', len: 0.9 }] });
  assert.equal(c.openings, 3.4); /* 窓ランが無ければ手動窓は従来どおり */
});

/* ===== 引き戸・自動ドア・開口の候補（openings.js） ===== */

test('引き戸：壁の切れ目の中の薄い扉矩形がドア候補になる（控除にはしない）', () => {
  /* 書庫の形：壁 y=4.45/4.55、切れ目 x=9.5〜10.4、扉矩形 x=9.5〜10.45・y=4.47〜4.51 */
  const segs = [
    [8, 4.45, 9.5, 4.45], [10.4, 4.45, 12, 4.45],
    [8, 4.55, 9.5, 4.55], [10.4, 4.55, 12, 4.55],
    [9.5, 4.47, 10.45, 4.47], [9.5, 4.51, 10.45, 4.51],
    [9.5, 4.47, 9.5, 4.51], [10.45, 4.47, 10.45, 4.51],
    [8, 4.45, 8, 6.5], [12, 4.45, 12, 6.5], [8, 6.5, 12, 6.5],
    [8, 2.5, 12, 2.5], [8, 2.5, 8, 4.45], [12, 2.5, 12, 4.45],
  ];
  const faces = [rect(0, 8, 4.56, 12, 6.44), rect(1, 8, 2.56, 12, 4.44)];
  const { runs, candidates } = detectOpenings({ segs, faces, open: {}, doors: [] });
  assert.deepEqual(runs, {});
  const d = candidates.filter(c => c.ev === 'slide');
  assert.equal(d.length, 1);
  assert.equal(d[0].kind, 'door');
  assert.equal(d[0].len, 0.95);
});

test('自動ドア：小口線で区切られた壁区間＋扉矩形はドア候補（窓候補に化けない）', () => {
  /* エントランス南壁の形：壁 y=±0.08、区間 x=1.2〜2.8、扉矩形2枚が重なる */
  const segs = [
    [0, -0.08, 1.2, -0.08], [1.2, -0.08, 2.8, -0.08], [2.8, -0.08, 4, -0.08],
    [0, 0.08, 1.2, 0.08], [1.2, 0.08, 2.8, 0.08], [2.8, 0.08, 4, 0.08],
    [1.2, -0.08, 1.2, 0.08], [2.8, -0.08, 2.8, 0.08],
    [0.9, 0.005, 2.02, 0.005], [0.9, 0.035, 2.02, 0.035], [0.9, 0.005, 0.9, 0.035], [2.02, 0.005, 2.02, 0.035],
    [1.98, -0.035, 3.1, -0.035], [1.98, -0.005, 3.1, -0.005], [1.98, -0.035, 1.98, -0.005], [3.1, -0.035, 3.1, -0.005],
    [0, 0.08, 0, 4], [4, 0.08, 4, 4], [0, 4, 4, 4],
  ];
  const faces = [rect(0, 0.1, 0.1, 3.9, 4.4)];
  const { runs, candidates } = detectOpenings({ segs, faces, open: {}, doors: [] });
  assert.deepEqual(runs, {});
  const d = candidates.filter(c => c.ev === 'auto');
  assert.equal(d.length, 1);
  assert.equal(d[0].kind, 'door');
  assert.equal(d[0].len, 1.6);
  assert.equal(candidates.filter(c => c.kind === 'window').length, 0);
});

test('開口：小口線で区切られた壁区間だけの物は切れ目候補になる', () => {
  /* エントランス東壁の形：壁 x=3.95/4.05、区間 y=3.15〜4.35、扉の線は無い */
  const segs = [
    [3.95, 0, 3.95, 3.15], [3.95, 3.15, 3.95, 4.35], [3.95, 4.35, 3.95, 4.45],
    [4.05, 0, 4.05, 3.15], [4.05, 3.15, 4.05, 4.35], [4.05, 4.35, 4.05, 4.45],
    [3.95, 3.15, 4.05, 3.15], [3.95, 4.35, 4.05, 4.35],
    [0, 0, 3.95, 0], [0, 0, 0, 4.45], [0, 4.45, 3.95, 4.45],
    [4.05, 3.05, 8, 3.05], [4.05, 4.45, 8, 4.45], [8, 3.05, 8, 4.45],
  ];
  const faces = [rect(0, 0.1, 0.1, 3.94, 4.44), rect(1, 4.06, 3.06, 7.94, 4.44)];
  const { runs, candidates } = detectOpenings({ segs, faces, open: {}, doors: [] });
  assert.deepEqual(runs, {});
  const g = candidates.filter(c => c.ev === 'capgap');
  assert.equal(g.length, 1);
  assert.equal(g[0].kind, 'gap');
  assert.equal(g[0].len, 1.2);
});

test('既に半分引かれている引き戸は候補に二重に出さない', () => {
  const segs = [
    [8, 4.45, 9.5, 4.45], [10.4, 4.45, 12, 4.45],
    [8, 4.55, 9.5, 4.55], [10.4, 4.55, 12, 4.55],
    [9.5, 4.47, 10.45, 4.47], [9.5, 4.51, 10.45, 4.51],
    [9.5, 4.47, 9.5, 4.51], [10.45, 4.47, 10.45, 4.51],
    [8, 4.45, 8, 6.5], [12, 4.45, 12, 6.5], [8, 6.5, 12, 6.5],
  ];
  const faces = [rect(0, 8, 4.56, 12, 6.44)];
  const open = { 0: [{ ty: 'g', len: 0.5, a: [9.6, 4.5], b: [10.1, 4.5], n: [0, -1] }] };
  const { candidates } = detectOpenings({ segs, faces, open, doors: [] });
  assert.equal(candidates.filter(c => c.ev === 'slide').length, 0);
});

test('面の内側の薄い矩形（家具の縁）は引き戸候補にしない', () => {
  const segs = [
    [0, 0, 8, 0], [8, 0, 8, 5], [8, 5, 0, 5], [0, 5, 0, 0],
    [2, 2, 2.95, 2], [2, 2.04, 2.95, 2.04], [2, 2, 2, 2.04], [2.95, 2, 2.95, 2.04],
  ];
  const faces = [rect(0, 0, 0, 8, 5)];
  const { candidates } = detectOpenings({ segs, faces, open: {}, doors: [] });
  assert.equal(candidates.filter(c => c.ev === 'slide').length, 0);
});
