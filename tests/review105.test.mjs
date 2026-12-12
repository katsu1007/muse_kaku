/* シートごとのDXF寸法の答え合わせ（sw.105・js/dimsheet.js・js/project.js の配線）のテスト。
 * 実行：node --test tests/review105.test.mjs
 * dimsheet.js は純粋モジュールなので直接 import する。dimSummary は project.js を
 * Node に直接 import するとハングするため、tests/review104.test.mjs と同じく
 * 対象の関数ソースを抜き出して eval する方式（scaleBlock・symScaleLine は stub）。
 * 変更前の木：~/workspace/kaku/work/pdf2dim_2026-12-12/before_js（sw.104 の状態）。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { checkDimsBySheet, dimSheetsFor } from '../js/dimsheet.js';
import { checkDimensions } from '../js/dxf-dims.js';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../js/project.js'), 'utf8');

/* ===== dimSummary の抜き出し ===== */

const start = src.indexOf('function dimSummary(d) {');
assert(start >= 0, 'dimSummary の原文が見つからない');
const endMark = src.indexOf('\n/* ゾーンの名前を付ける', start);
assert(endMark > start, 'dimSummary の終わりが見つからない');
const dimSummarySrc = src.slice(start, endMark).replace(/\s+$/, '');
const dimSummary = new Function('esc', 'scaleBlock', 'symScaleLine', 'fmtFactor', 'dimCheckFor', 'dimSheetsFor',
  dimSummarySrc + '; return dimSummary;')(
  s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  () => '', () => '', v => String(v),
  (await import('../js/dxf-dims.js')).dimCheckFor, dimSheetsFor);

/* ===== 合成データ ===== */

/* 寸法1件：p1→p2 の長さが value と一致する（比率1.0）。中点が (mx,my)[m] に来るよう置く。
 * value は mm、長さは m に直してから定義点を作る（単位の混ぜに注意） */
const dimAt = (value, mx, my, ratio = 1) => {
  const lenM = value / 1000 / ratio;
  return {
    type: 'linear', value, text: String(value),
    x: mx * 1000, y: my * 1000,
    p1: { x: (mx - lenM / 2) * 1000, y: my * 1000 },
    p2: { x: (mx + lenM / 2) * 1000, y: my * 1000 },
    angle: 0,
  };
};
const sheets2 = [
  { box: [0, 0, 10, 10], title: '1階平面図', kind: 'plan' },
  { box: [20, 0, 30, 10], title: '2階平面図', kind: 'plan' },
];
const sheets1 = [sheets2[0]];

/* ===== checkDimsBySheet ===== */

test('checkDimsBySheet：シートごとに件数・中央値・合意件数を分け、シート外も数える', () => {
  const dims = [
    dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5),
    dimAt(1500, 25, 5), dimAt(2500, 25, 5), dimAt(3500, 25, 5), dimAt(4500, 25, 5),
    dimAt(1000, 15, 5), // どのシートにも入らない（シート外）
  ];
  const ds = checkDimsBySheet({ dims, sheets: sheets2 });
  assert.equal(ds.total, 8);
  assert.equal(ds.outside, 1);
  assert.equal(ds.rows.length, 2);
  assert.equal(ds.rows[0].title, '1階平面図');
  assert.equal(ds.rows[0].n, 3);
  assert.equal(ds.rows[0].median, 1);
  assert.equal(ds.rows[0].agreed, 3);
  assert.deepEqual(ds.rows[0].outliers, []);
  assert.equal(ds.rows[1].n, 4);
  assert.equal(ds.rows[1].median, 1);
  assert.equal(ds.rows[1].agreed, 4);
});

test('checkDimsBySheet：比率の数学は checkDimensions と同じ（中央値・件数が一致）', () => {
  const dims = [
    dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 25, 5),
    dimAt(1200, 25, 5, 1.2), // 比率1.2の寸法（全体の中央値をずらす）
    { type: 'angular', value: 90, text: '90°', x: 5000, y: 5000, p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 } },
    { type: 'linear', value: 1000, text: '1000', x: 5000, y: 5000, p1: null, p2: null }, // 定義点なし
  ];
  const ds = checkDimsBySheet({ dims, sheets: sheets2 });
  const chk = checkDimensions(dims);
  /* 使える寸法は4件（角度・定義点なしは対象外）。全体の中央値は [1,1,1,1.2] の 1.0 */
  assert.equal(ds.total, 4);
  assert.equal(chk.n, 4);
  assert.equal(chk.median, 1);
  assert.equal(ds.rows[0].n + ds.rows[1].n + ds.outside, ds.total);
});

test('checkDimsBySheet：外れ値は中央値から1%超の物だけ。合意は n−外れ値', () => {
  const dims = [
    dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5),
    dimAt(4000, 5, 5, 1.05), // 比率1.05（中央値1.0から5%外れ）
  ];
  const ds = checkDimsBySheet({ dims, sheets: sheets2 });
  assert.equal(ds.rows[0].n, 4);
  assert.equal(ds.rows[0].median, 1);
  assert.equal(ds.rows[0].outliers.length, 1);
  assert.equal(ds.rows[0].outliers[0].text, '4000');
  assert.equal(ds.rows[0].agreed, 3);
  /* 1%以内のずれは外れ値にならない（1%超だけ。ちょうど1%は浮動小数点の丸めに
   * 左右されるため、境界の内側 0.5% で確かめる） */
  const ds2 = checkDimsBySheet({ dims: [dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5), dimAt(4000, 5, 5, 1.005)], sheets: sheets2 });
  assert.equal(ds2.rows[0].outliers.length, 0);
  assert.equal(ds2.rows[0].agreed, 4);
});

test('checkDimsBySheet：シートが2枚未満・寸法が無い時は null（表示しない）', () => {
  const dims = [dimAt(1000, 5, 5)];
  assert.equal(checkDimsBySheet({ dims, sheets: sheets1 }), null);
  assert.equal(checkDimsBySheet({ dims, sheets: [] }), null);
  assert.equal(checkDimsBySheet({ dims: [], sheets: sheets2 }), null);
  assert.equal(checkDimsBySheet({ dims: null, sheets: sheets2 }), null);
});

test('checkDimsBySheet：境界を共有するシートでは先に並んだシートを優先する', () => {
  const over = [
    { box: [0, 0, 10, 10], title: 'A', kind: 'plan' },
    { box: [10, 0, 20, 10], title: 'B', kind: 'plan' },
  ];
  const ds = checkDimsBySheet({ dims: [dimAt(1000, 10, 5)], sheets: over });
  assert.equal(ds.rows[0].n, 1);
  assert.equal(ds.rows[1].n, 0);
});

test('dimSheetsFor：読み込み時の d.dimSheets があればそれを返し、無ければ作り直す', () => {
  const dims = [dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5)];
  const cached = { rows: [], outside: 0, total: 3 };
  assert.equal(dimSheetsFor({ dims, dimSheets: cached }), cached);
  const d = { dims, analysis: { sheets: sheets2 } };
  const ds = dimSheetsFor(d);
  assert.equal(ds.rows[0].n, 3);
  assert.equal(d.dimSheets, ds); // 作り直した物を覚える
  /* JWW（dims 無し）・シート無しは null */
  assert.equal(dimSheetsFor({ dims: [], analysis: { sheets: sheets2 } }), null);
  assert.equal(dimSheetsFor({ dims, analysis: { sheets: [] } }), null);
  assert.equal(dimSheetsFor({ dims }), null);
});

/* ===== dimSummary のシート行 ===== */

test('dimSummary：合意3件以上のシートは「確認済み」、1〜2件は「件数が足りません」', () => {
  const dims = [
    dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5),
    dimAt(1500, 25, 5), dimAt(2500, 25, 5),
  ];
  const d = { dims, analysis: { sheets: sheets2 } };
  const html = dimSummary(d);
  assert.match(html, /1階平面図：寸法で縮尺を確認済み（3件で照合）/);
  assert.match(html, /2階平面図：寸法 2件（うち合意 2件）・件数が足りません（確かではありません）/);
  /* 全体の行（n≥1で「確認済み」）は今までどおり */
  assert.match(html, /寸法で縮尺を確認済み（5件で照合）/);
});

test('dimSummary：寸法の無いシート・シート外の件数・外れた寸法の文字を出す', () => {
  const dims = [
    dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5),
    dimAt(4000, 5, 5, 1.05),
    dimAt(1000, 15, 5), dimAt(2000, 15, 5), dimAt(3000, 15, 5),
  ];
  const d = { dims, analysis: { sheets: sheets2 } };
  const html = dimSummary(d);
  /* 1階は合意3件で確認済み＋外れた寸法4000の文字付き。2階は0件 */
  assert.match(html, /1階平面図：寸法で縮尺を確認済み（3件で照合）/);
  assert.match(html, /1階平面図の外れた寸法/);
  assert.match(html, /4000/);
  assert.match(html, /2階平面図：寸法がありません/);
  assert.match(html, /シート外の寸法：3件/);
});

test('dimSummary：同じ名前のシートには「（1つ目）」「（2つ目）」を付ける', () => {
  const dup = [
    { box: [0, 0, 10, 10], title: '本館1階', kind: 'plan' },
    { box: [0, 20, 10, 30], title: '本館1階', kind: 'plan' },
  ];
  const dims = [
    dimAt(1000, 5, 25), dimAt(2000, 5, 25), dimAt(3000, 5, 25),
    dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5),
  ];
  const html = dimSummary({ dims, analysis: { sheets: dup } });
  /* 上のシート（yが大きい方）が先に並び、（1つ目）になる（sheetsOf と同じ順） */
  assert.match(html, /本館1階（1つ目）：寸法で縮尺を確認済み（3件で照合）/);
  assert.match(html, /本館1階（2つ目）：寸法で縮尺を確認済み（3件で照合）/);
});

test('dimSummary：シートが2枚未満・JWWではシート行を出さない（今までと同じ表示）', () => {
  const dims = [dimAt(1000, 5, 5), dimAt(2000, 5, 5), dimAt(3000, 5, 5)];
  const one = dimSummary({ dims, analysis: { sheets: sheets1 } });
  assert.match(one, /寸法で縮尺を確認済み（3件で照合）/);
  assert.doesNotMatch(one, /件数が足りません/);
  assert.doesNotMatch(one, /シート外/);
  /* JWW（dims 無し）は寸法カードそのものが出ない */
  assert.equal(dimSummary({ dims: [], analysis: { sheets: sheets2 } }), '');
});
