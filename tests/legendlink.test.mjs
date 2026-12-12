/* 凡例の紐付け（js/legendlink.js）と表示関数（project.js の legendRowsHtml）のテスト。
 * 合成した equip・regions・texts・layers で、確かな一致は対応付け、あいまいなものは
 * 対応付けないことを確かめる。実図面の数字はここでは見ない（コーディネーターのダンプで確認）。
 * 表示関数のテストは tests/zoneentries.test.mjs と同じく、project.js から関数ソースを
 * 抜き出して eval する方式（project.js を Node に直接 import するとハングするため禁止）。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { linkLegend } from '../js/legendlink.js';

const TABLE = [0, 0, 10, 5];
const tableRegion = { type: 'table', box: TABLE };
/* 仕様表の3行。1文字の見出し（床・壁・天井）は x を少しずらしてある：
 * x がそろうと joinTexts が縦につないで「床壁天井」1文字にしてしまうため
 * （joinTexts の既存の動き。つながった場合の動きは別テストで確かめる） */
const specTexts = [
  { t: '床', x: 1.0, y: 4.0 }, { t: 'フローリング', x: 3, y: 4.0 },
  { t: '壁', x: 1.3, y: 3.4 }, { t: 'クロス', x: 3, y: 3.4 },
  { t: '天井', x: 1.6, y: 3.15 }, { t: '石膏ボード', x: 3, y: 3.15 },
  { t: '部位', x: 2.0, y: 4.6 }, { t: '仕上げ', x: 3, y: 4.6 },
];
const layers = [
  { layer: '仕上-床-フローリング', n: 10, len: 100 },
  { layer: '壁-クロス', n: 5, len: 50 },
  { layer: '天井-石膏ボード', n: 5, len: 50 },
  { layer: '便器', n: 3, len: 9 },
  { layer: '寸法', n: 20, len: 30 },
];

test('確かな一致は対応付ける（仕様表の3行＋設備機器表の1行）', () => {
  const r = linkLegend({ equip: [{ name: '大便器', model: 'CS232B' }], regions: [tableRegion], texts: [{ t: '大便器', x: 1, y: 2.5 }, { t: 'CS232B', x: 4, y: 2.5 }, ...specTexts], layers });
  assert.equal(r.matched, 4);
  assert.equal(r.unmatched, 0);
  const eq = r.rows.find(x => x.kind === 'equip');
  assert.equal(eq.text, '大便器 CS232B');
  assert.equal(eq.match.layer, '便器');
  assert.deepEqual(eq.table, TABLE);
  const floor = r.rows.find(x => x.text.includes('フローリング'));
  assert.equal(floor.match.layer, '仕上-床-フローリング');
  assert.equal(floor.match.how, '「フローリング」がレイヤー名と共通');
  /* 見出しだけの行（部位・仕上げ）は行にならない */
  assert(!r.rows.some(x => x.text.includes('部位')));
  /* 対応の付いたレイヤーは layersUnmatched に出ない。寸法レイヤーは出る */
  assert.deepEqual(r.layersUnmatched.map(x => x.layer), ['寸法']);
});

test('あいまいな一致は対応付けない（同じキーワードが2レイヤーにある）', () => {
  const r = linkLegend({ equip: [], regions: [tableRegion], texts: specTexts, layers: [...layers, { layer: '内装-クロス', n: 2, len: 5 }] });
  const wall = r.rows.find(x => x.text.includes('クロス'));
  assert.equal(wall.match, null);
  assert.match(wall.why, /あいまい/);
  assert.match(wall.why, /壁-クロス・内装-クロス/);
  /* ほかの行は対応付いたまま */
  assert.equal(r.matched, 2);
});

test('キーワードが無い行は対応付けない（why が付く）', () => {
  const texts = [{ t: 'その他', x: 1, y: 4.0 }, { t: '別途協議', x: 3, y: 4.0 }];
  const r = linkLegend({ equip: [], regions: [tableRegion], texts, layers });
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].match, null);
  assert.match(r.rows[0].why, /読み取れない/);
});

test('設備機器表の行：大便器と小便器は取り違えない', () => {
  const texts = [{ t: '大便器', x: 1, y: 4 }, { t: 'CS232B', x: 4, y: 4 }];
  const r = linkLegend({ equip: [{ name: '大便器', model: 'CS232B' }], regions: [tableRegion], texts, layers: [{ layer: '小便器', n: 1, len: 1 }] });
  assert.equal(r.rows[0].match, null);
  assert.match(r.rows[0].why, /「大便器」を含む物がありません/);
});

test('設備機器表の行：部屋の名前のレイヤー（洗面所）は器具のレイヤーと見ない', () => {
  const texts = [{ t: '洗面器', x: 1, y: 4 }, { t: 'L210', x: 4, y: 4 }];
  const room = linkLegend({ equip: [{ name: '洗面器', model: 'L210' }], regions: [tableRegion], texts, layers: [{ layer: '洗面所', n: 1, len: 1 }] });
  assert.equal(room.rows[0].match, null);
  const fix = linkLegend({ equip: [{ name: '洗面器', model: 'L210' }], regions: [tableRegion], texts, layers: [{ layer: '洗面器', n: 1, len: 1 }] });
  assert.equal(fix.rows[0].match.layer, '洗面器');
});

test('SK の符号は DESK のような英単語の一部とは対応付けない', () => {
  const r = linkLegend({ equip: [{ name: 'SK', model: '' }], regions: [], texts: [], layers: [{ layer: 'DESK', n: 1, len: 1 }] });
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].match, null);
  const ok = linkLegend({ equip: [{ name: 'SK', model: '' }], regions: [], texts: [], layers: [{ layer: 'SK', n: 1, len: 1 }] });
  assert.equal(ok.rows[0].match.layer, 'SK');
});

test('「table?」の領域は対象外（中の文字は行にならない）', () => {
  const r = linkLegend({ equip: [], regions: [{ type: 'table?', box: TABLE }], texts: specTexts, layers });
  assert.equal(r.rows.length, 0);
  assert.match(r.notes.join(''), /「table\?」1件は対象外/);
});

test('表の外の設備機器の行は table が null（飛べない行になる）', () => {
  const r = linkLegend({ equip: [{ name: '大便器', model: 'CS232B' }], regions: [], texts: [{ t: '大便器', x: 20, y: 20 }], layers });
  assert.equal(r.rows[0].table, null);
  assert.equal(r.rows[0].match.layer, '便器');
});

test('analysis を渡せば equip・regions の代わりになる', () => {
  const r = linkLegend({ analysis: { equip: [{ name: '大便器', model: 'CS232B' }], regions: [tableRegion] }, texts: specTexts, layers });
  assert.equal(r.matched, 4); // 仕様表3行＋設備機器表1行（器具の文字が無くても equip から行ができる）
});

test('1文字の見出しが縦につながっても、材料の言葉で行は対応付く', () => {
  /* 床・壁・天井が x=1 にそろい y が等間隔だと、joinTexts が「床壁天井」に
   * つなぐ（既存の動き）。行の文は変わるが、材料の言葉での対応付けは保たれる */
  const texts = [
    { t: '床', x: 1, y: 4 }, { t: 'フローリング', x: 3, y: 4 },
    { t: '壁', x: 1, y: 3 }, { t: 'クロス', x: 3, y: 3 },
    { t: '天井', x: 1, y: 2 }, { t: '石膏ボード', x: 3, y: 2 },
  ];
  const r = linkLegend({ equip: [], regions: [tableRegion], texts, layers });
  assert.equal(r.matched, 3);
  assert.equal(r.unmatched, 0);
  assert(r.rows.some(x => x.text.includes('床壁天井')));
});

test('空・欠損入力でも落ちない', () => {
  for (const inp of [undefined, null, {}, { equip: null, regions: null, texts: null, layers: null }, { equip: [{ name: '' }], regions: [{ type: 'table' }], texts: [null, {}], layers: [null] }]) {
    const r = linkLegend(inp);
    assert.deepEqual(r.rows, []);
    assert.equal(r.matched, 0);
    assert.equal(r.unmatched, 0);
    assert.deepEqual(r.layersUnmatched, []);
    assert(Array.isArray(r.notes));
  }
  /* 文字列のレイヤー名も受け付ける。対応が付かなければ layersUnmatched に残る */
  assert.deepEqual(linkLegend({ layers: [null, 'x'] }).layersUnmatched, [{ layer: 'x' }]);
});

/* ---- 表示関数 legendRowsHtml（project.js から抜き出して eval） ---- */
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../js/project.js'), 'utf8');
const m = src.match(/function legendRowsHtml\(d\) \{[\s\S]*?\n\}/);
assert(m, 'legendRowsHtml の原文が見つからない');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const legendRowsHtml = new Function('esc', `${m[0]}; return legendRowsHtml;`)(esc);

test('表示：legendLinks が無ければ空文字', () => {
  assert.equal(legendRowsHtml(null), '');
  assert.equal(legendRowsHtml({}), '');
  assert.equal(legendRowsHtml({ legendLinks: null }), '');
});

test('表示：全部対応が付いていれば行は出ない', () => {
  const L = linkLegend({ equip: [{ name: '大便器', model: 'CS232B' }], regions: [tableRegion], texts: [{ t: '大便器', x: 1, y: 2.5 }, { t: 'CS232B', x: 4, y: 2.5 }], layers });
  assert.equal(legendRowsHtml({ legendLinks: L }), '');
});

test('表示：対応の付かない行は出す。表がある行はボタン、無い行は表示行', () => {
  const L = linkLegend({ equip: [{ name: '大便器', model: 'CS232B' }], regions: [tableRegion], texts: [{ t: '大便器', x: 1, y: 4 }, { t: 'CS232B', x: 4, y: 4 }, { t: 'その他', x: 1, y: 3 }, { t: '別途協議', x: 3, y: 3 }], layers: [{ layer: '寸法', n: 1, len: 1 }] });
  assert.equal(L.unmatched, 2);
  const html = legendRowsHtml({ legendLinks: L });
  assert.match(html, /凡例の紐付け：対応 0件／未対応 2件/);
  /* 設備機器表の行（表あり）はボタン */
  assert.match(html, /<button[^>]*data-legendlink="0"/);
  assert.match(html, /大便器 CS232B/);
  /* 仕様表の行（表あり）もボタン */
  assert.match(html, /<button[^>]*data-legendlink="1"/);
  assert.match(html, /別途協議/);
  /* 対応の付かなかったレイヤーの行 */
  assert.match(html, /対応の付かなかったレイヤー：寸法/);
  /* 表の無い行はボタンではなく表示行 */
  const L2 = { rows: [{ text: 'SK', kind: 'equip', table: null, match: null, why: 'レイヤー名に「SK」を含む物がありません' }], matched: 0, unmatched: 1, layersUnmatched: [], notes: [] };
  const html2 = legendRowsHtml({ legendLinks: L2 });
  assert(!/<button/.test(html2));
  assert.match(html2, /SK/);
});

test('表示：対応の付かなかったレイヤーが多い時は 8件で切って「ほかN件」', () => {
  const L = { rows: [{ text: 'その他', kind: 'spec', table: TABLE, match: null, why: 'x' }], matched: 0, unmatched: 1, layersUnmatched: Array.from({ length: 10 }, (_, i) => ({ layer: `L${i}` })), notes: [] };
  const html = legendRowsHtml({ legendLinks: L });
  assert.match(html, /L7/);
  assert(!/L8/.test(html));
  assert.match(html, /ほか2件/);
});
