/* Magic Fill（sw.106・js/magicfill.js）のテスト。
 * 実行：node --test tests/review106.test.mjs
 * 合成の部屋（壁の線＋面）で測る。ラスターは5cmの格子のため、壁の1マス分だけ
 * 塗りつぶし面積は面の面積より少し小さい（4×5mの部屋で約19.55㎡／20㎡）。
 * 比率の目安はその分を織り込んで見ること。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureMagicFill, magicFillFor } from '../js/magicfill.js';

/* 壁の線：(x0,y0)-(x1,y1) の長方形の部屋。bottomGap があれば下の壁に隙間を空ける
 * （隙間の区間 [g0,g1]。ドアの開口）。sheet は部屋の周りに1mの余白を付けた箱 */
const roomSegs = (x0, y0, x1, y1, bottomGap = null) => {
  const segs = [
    [x0, y1, x1, y1], // 上
    [x0, y0, x0, y1], // 左
    [x1, y0, x1, y1], // 右
  ];
  if (!bottomGap) segs.push([x0, y0, x1, y0]);
  else {
    const [g0, g1] = bottomGap;
    if (g0 > x0) segs.push([x0, y0, g0, y0]);
    if (g1 < x1) segs.push([g1, y0, x1, y0]);
  }
  return segs;
};
const face = (x0, y0, x1, y1, name = '部屋') => ({
  i: 1, name, area: (x1 - x0) * (y1 - y0),
  poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
  cx: (x0 + x1) / 2, cy: (y0 + y1) / 2,
});
const sheet = (x0, y0, x1, y1, title = 'S1', kind = 'plan') => ({ box: [x0, y0, x1, y1], title, kind });

test('ドアの隙間 0.8m は橋で閉じて部屋の中だけ測れる（一致）', () => {
  const mf = measureMagicFill({
    segs: roomSegs(0, 0, 4, 5, [1.6, 2.4]),
    faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [sheet(-1, -1, 5, 6, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.counts.seeded, 1);
  assert.equal(mf.counts.seedFail, 0);
  assert.equal(mf.counts.regions, 1);
  assert.equal(mf.counts.match, 1);
  assert.equal(mf.counts.leak, 0);
  assert.ok(mf.bridges >= 1, `橋が1本以上あるはず（${mf.bridges}本）`);
  const r = mf.regions[0];
  assert.equal(r.status, 'match');
  assert.ok(Math.abs(r.fillArea - 19.55) < 0.5, `塗りつぶし ${r.fillArea}㎡ は約19.55㎡のはず`);
  assert.ok(Math.abs(r.ratio - 0.98) < 0.05, `比率 ${r.ratio} は約0.98のはず`);
});

test('橋は面の辺の近くの端点どうしだけ：部屋の中に浮いた線どうしはつながない', () => {
  /* ドアの隙間 0.8m（壁の端＝面の辺の上）に加え、部屋の真ん中に浮いた
   * 同じ向きの線2本（端点が 0.6m 離れている。面の辺からは遠い）を置く。
   * 橋はドアの隙間の1本だけで、浮いた線どうしはつながない */
  const segs = [
    ...roomSegs(0, 0, 4, 5, [1.6, 2.4]),
    [1, 2.5, 1.7, 2.5], [2.3, 2.5, 3, 2.5],
  ];
  const mf = measureMagicFill({
    segs, faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [sheet(-1, -1, 5, 6, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.bridges, 1, `橋はドアの隙間の1本だけのはず（${mf.bridges}本）`);
  assert.equal(mf.counts.match, 1);
});

test('ドアの隙間 1.5m は橋の上限（1.0m）を超えるため漏れになる', () => {
  const mf = measureMagicFill({
    segs: roomSegs(0, 0, 4, 5, [1.25, 2.75]),
    faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [sheet(-1, -1, 5, 6, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.bridges, 0);
  assert.equal(mf.counts.leak, 1);
  assert.equal(mf.regions[0].status, 'leak');
  /* シート全体に漏れる（箱がシートの箱とほぼ同じ） */
  const b = mf.regions[0].bbox;
  assert.ok(b[0] <= -0.9 && b[2] >= 4.9, `漏れた箱はシートいっぱいのはず：${JSON.stringify(b)}`);
});

test('横にずれた端点（斜めの隙間）は橋でつながない', () => {
  /* 下の壁の左半分 (0,0)-(2,0) と、0.5m 横・0.5m 上にずれた右半分 (2.5,0.5)-(4,0.5) */
  const segs = [
    [0, 5, 4, 5], [0, 0, 0, 5], [4, 0.5, 4, 5],
    [0, 0, 2, 0], [2.5, 0.5, 4, 0.5],
  ];
  const mf = measureMagicFill({
    segs, faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [sheet(-1, -1, 5, 6, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.bridges, 0);
  assert.equal(mf.counts.leak, 1);
});

test('中の点が小さいセルに入ると small になる（家具・ブースのセル）', () => {
  /* 10×10m の部屋。重心 (5,5) に 1×1m の閉じた箱（家具）がある */
  const segs = [
    ...roomSegs(0, 0, 10, 10),
    [4.5, 4.5, 5.5, 4.5], [5.5, 4.5, 5.5, 5.5], [5.5, 5.5, 4.5, 5.5], [4.5, 5.5, 4.5, 4.5],
  ];
  const mf = measureMagicFill({
    segs, faces: [face(0, 0, 10, 10, '事務室')],
    sheets: [sheet(-1, -1, 11, 11, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.counts.small, 1);
  assert.equal(mf.regions[0].status, 'small');
  assert.ok(mf.regions[0].fillArea < 2, `小さいセルの面積 ${mf.regions[0].fillArea}㎡ は2㎡未満のはず`);
});

test('中の点が線の上に載っても、ずらして測れる（失敗ではない）', () => {
  /* 重心 (2,2.5) から上の壁まで線のスタブがある。重心は線の端点の上 */
  const segs = [...roomSegs(0, 0, 4, 5), [2, 2.5, 2, 5]];
  const mf = measureMagicFill({
    segs, faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [sheet(-1, -1, 5, 6, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.counts.seeded, 1);
  assert.equal(mf.counts.seedFail, 0);
  assert.equal(mf.faces[0].shifted, true);
  assert.equal(mf.faces[0].status, 'match');
});

test('細すぎる面は中の点が決まらず seed-fail になる', () => {
  /* 10×0.05m の細い帯。内側の点はあるが、5cm格子のマスは上下の辺でふさがる */
  const f = {
    i: 1, name: '細い所', area: 0.5,
    poly: [[0, 0], [10, 0], [10, 0.05], [0, 0.05]], cx: 5, cy: 0.025,
  };
  const mf = measureMagicFill({
    segs: roomSegs(0, 0, 10, 0.05),
    faces: [f],
    sheets: [sheet(-1, -1, 11, 1, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.counts.seedFail, 1);
  assert.equal(mf.faces[0].status, 'seed-fail');
});

test('1部屋が3つの面に割れていても、領域では1つに束ねて一致と見る', () => {
  const segs = roomSegs(0, 0, 10, 6);
  const faces = [
    { i: 1, name: '事務スペース', area: 20, poly: [[0, 0], [3.33, 0], [3.33, 6], [0, 6]], cx: 1.66, cy: 3 },
    { i: 2, name: '事務スペース', area: 20, poly: [[3.33, 0], [6.66, 0], [6.66, 6], [3.33, 6]], cx: 5, cy: 3 },
    { i: 3, name: '事務スペース', area: 20, poly: [[6.66, 0], [10, 0], [10, 6], [6.66, 6]], cx: 8.33, cy: 3 },
  ];
  const mf = measureMagicFill({ segs, faces, sheets: [sheet(-1, -1, 11, 7, '1階平面図')] });
  assert.ok(mf);
  assert.equal(mf.counts.regions, 1);
  assert.equal(mf.counts.match, 1);
  const r = mf.regions[0];
  assert.equal(r.faceCount, 3);
  assert.equal(r.faceArea, 60);
  assert.ok(Math.abs(r.fillArea - 59.2) < 0.6, `塗りつぶし ${r.fillArea}㎡ は約59.2㎡のはず`);
  /* 面1つの比べでは漏れに見える（断片の面と部屋全体を比べているため）が、
   * 領域の比べでは一致になる（この違いが領域ごと比べる理由） */
  assert.ok(mf.faces.every(f => f.status === 'leak'), '面ごとの判定は leak');
  assert.equal(mf.byName.length, 1);
  assert.equal(mf.byName[0].name, '事務スペース');
  assert.equal(mf.byName[0].status, 'match');
});

test('同じ名前の部屋でもシートが違えば足し合わせない（試用の罠 b）', () => {
  const segs = [
    ...roomSegs(0, 0, 6, 6), ...roomSegs(20, 0, 26, 6),
  ];
  const faces = [face(0, 0, 6, 6, '会議室'), face(20, 0, 26, 6, '会議室')];
  const mf = measureMagicFill({
    segs, faces,
    sheets: [sheet(-1, -1, 7, 7, '1階平面図'), sheet(19, -1, 27, 7, '2階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.counts.regions, 2);
  assert.equal(mf.byName.length, 2);
  assert.ok(mf.byName.every(r => r.kakuArea === 36), '各行は36㎡ずつ（72㎡に足さない）');
  assert.ok(mf.byName.every(r => r.status === 'match'));
});

test('シートの箱に入らない面は測らず、シート外として数える。表のシートは除く', () => {
  const mf = measureMagicFill({
    segs: [...roomSegs(0, 0, 6, 6), ...roomSegs(20, 0, 26, 6)],
    faces: [
      face(0, 0, 6, 6, '会議室'),
      face(20, 0, 26, 6, '表の中の面'),
      face(12, 0, 18, 6, 'シートの外の面'),
    ],
    sheets: [
      sheet(-1, -1, 7, 7, '1階平面図'),
      { box: [19, -1, 27, 7], title: '仕上表', kind: 'table' },
    ],
  });
  assert.ok(mf);
  assert.equal(mf.counts.seeded, 1);
  assert.equal(mf.counts.outsideSheet, 2);
  assert.equal(mf.counts.regions, 1);
});

test('シートが表だけの時は図面全体を1枚として測る（フォールバック）', () => {
  const mf = measureMagicFill({
    segs: roomSegs(0, 0, 4, 5),
    faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [{ box: [10, 10, 20, 20], title: '仕上表', kind: 'table' }],
  });
  assert.ok(mf);
  assert.equal(mf.counts.seeded, 1);
  assert.ok(mf.notes.some(n => /図面全体を1枚/.test(n)));
});

test('測る物が無い時は null（線なし・面なし・面が小さすぎる）', () => {
  assert.equal(measureMagicFill({ segs: [], faces: [face(0, 0, 4, 5)] }), null);
  assert.equal(measureMagicFill({ segs: roomSegs(0, 0, 4, 5), faces: [] }), null);
  assert.equal(measureMagicFill({ segs: roomSegs(0, 0, 4, 5), faces: [face(0, 0, 0.4, 0.4)] }), null);
  assert.equal(measureMagicFill({}), null);
});

test('roomIds：部屋と判定された面だけ測り、他は skippedNotRoom に数える', () => {
  const faces = [
    face(0, 0, 4, 5, '事務室'),
    { ...face(10, 0, 20, 10, '廊下'), i: 2 },
    { ...face(30, 0, 40, 10, '外側の面'), i: 3 },
  ];
  const mf = measureMagicFill({
    segs: [...roomSegs(0, 0, 4, 5), ...roomSegs(10, 0, 20, 10), ...roomSegs(30, 0, 40, 10)],
    faces, roomIds: [1, 2],
    sheets: [sheet(-1, -1, 41, 11, '1階平面図')],
  });
  assert.ok(mf);
  assert.equal(mf.counts.faces, 2);
  assert.equal(mf.counts.skippedNotRoom, 1);
  assert.equal(mf.counts.regions, 2);
  assert.equal(mf.counts.match, 2);
});

test('roomIds が無ければ全部測る（単体テスト用の既定）', () => {
  const mf = measureMagicFill({
    segs: roomSegs(0, 0, 4, 5),
    faces: [face(0, 0, 4, 5, '事務室')],
    sheets: [sheet(-1, -1, 5, 6, '1階平面図')],
  });
  assert.equal(mf.counts.skippedNotRoom, 0);
  assert.equal(mf.counts.seeded, 1);
});

test('magicFillFor：読み込み時の d.magicFill があればそれを返し、無ければ null（作り直さない）', () => {
  const cached = { counts: { seeded: 3 } };
  assert.equal(magicFillFor({ magicFill: cached }), cached);
  /* plan.segs があっても作り直さない（coverage と同じ扱い。古い保存は読み直すと付く） */
  assert.equal(magicFillFor({ plan: { segs: roomSegs(0, 0, 4, 5), faces: [face(0, 0, 4, 5)] } }), null);
  assert.equal(magicFillFor(null), null);
});

/* ===== magicFillRowsHtml の抜き出し（review105 の dimSummary と同じ方式） ===== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const projSrc = readFileSync(join(here, '../js/project.js'), 'utf8');
const mfStart = projSrc.indexOf('function magicFillRowsHtml(d) {');
assert(mfStart >= 0, 'magicFillRowsHtml の原文が見つからない');
const mfEnd = projSrc.indexOf('\n/* 取り込み時の診断表示', mfStart);
assert(mfEnd > mfStart, 'magicFillRowsHtml の終わりが見つからない');
const magicFillRowsHtml = new Function('esc', 'magicFillFor',
  projSrc.slice(mfStart, mfEnd).replace(/\s+$/, '') + '; return magicFillRowsHtml;')(
  s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  magicFillFor);

test('magicFillRowsHtml：漏れ・小さいセルを要確認に出し、一致は件数だけ出す', () => {
  const mf = measureMagicFill({
    segs: [...roomSegs(0, 0, 4, 5, [1.25, 2.75]), ...roomSegs(10, 0, 20, 10)],
    faces: [face(0, 0, 4, 5, '事務所'), face(10, 0, 20, 10, '会議室')],
    sheets: [sheet(-1, -1, 21, 11, '1階平面図')],
  });
  const html = magicFillRowsHtml({ magicFill: mf });
  assert.match(html, /塗りつぶしの答え合わせ：<b>2部屋<\/b>を測りました/);
  assert.match(html, /一致 1・漏れ 1・小さいセル 0/);
  /* 漏れの行には部屋名・塗りつぶし面積・KAKU面積・倍率が出る */
  assert.match(html, /事務所/);
  assert.match(html, /塗りつぶし .* ／ KAKU 20㎡/);
  assert.match(html, /床全体に漏れている可能性/);
  /* 一致した会議室は行にならない（件数だけ） */
  assert.doesNotMatch(html, /会議室.*塗りつぶし/);
  /* KAKUの面積は変えていないことが書いてある */
  assert.match(html, /KAKUの面の面積は変えていません/);
});

test('magicFillRowsHtml：magicFill が無い古い保存では何も出さない', () => {
  assert.equal(magicFillRowsHtml({}), '');
  assert.equal(magicFillRowsHtml({ magicFill: null }), '');
});
