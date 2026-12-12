/* 取り込み時の診断表示（js/groupdiag.js）と表示関数（project.js の
 * groupDiagRowsHtml・groupDiagInfoLine）のテスト。
 * 合成した groups・groupStats・texts で、OFFグループの通知と診断の表示を確かめる。
 * 実図面の数字はここでは見ない（コーディネーターのダンプで確認）。
 * 表示関数のテストは tests/zoneentries.test.mjs と同じく、project.js から関数ソースを
 * 抜き出して eval する方式（project.js を Node に直接 import するとハングするため禁止）。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildGroupDiag, aggregateGroupStatsByGlay } from '../js/groupdiag.js';

/* 大天 sample10 group1 の実測（GROUP1_2026-12-12.md）から取った文字。
 * 部屋名14種・収納量表の文字4件・家具の文字8件・部屋名でない文字2件 */
const ROOM14 = ['社長室', '総務部', '施工管理課', 'ミーティングルーム', '休憩室', '経理部', '女子ロッカールーム', '工事課', '営業課', '事務', '小会議室', 'トイレ', '倉庫（経理）', '倉庫（アイサン）'];
const TABLE4 = ['■収納量（レイアウト）', '■収納量（現状）', '収納量 合計', '１人あたりの収納量'];
const FURN8 = ['コートハンガー', 'サイドボード', '書棚', 'デスクパネル', 'ハイテーブル', 'TEL台', 'ダストボックス', '土木倉庫ロッカー'];
const OTHER2 = ['123', 'A-1'];
const G0TEXTS = ['便所', '廊下', '階段室'];

const group1Input = () => ({
  fileType: 'jww',
  /* groups は glay（JWWのレイヤグループ）。layer は glay 名。gi＝glay 番号 */
  groups: [
    { layer: 'ｸﾞﾙｰﾌﾟ-1', on: true },
    { layer: 'ｸﾞﾙｰﾌﾟ-2', on: false },
    { layer: 'ｸﾞﾙｰﾌﾟ-3', on: true },
  ],
  groupStats: [
    { gi: 0, on: true, n: 5000, tot: 8000 },
    { gi: 1, on: false, n: 693, tot: 1234.5 },
  ],
  texts: [
    ...ROOM14.map(t => ({ t, x: 1, y: 1, g: 1 })),
    ...TABLE4.map(t => ({ t, x: 2, y: 2, g: 1 })),
    ...FURN8.map(t => ({ t, x: 3, y: 3, g: 1 })),
    ...OTHER2.map(t => ({ t, x: 4, y: 4, g: 1 })),
    ...G0TEXTS.map(t => ({ t, x: 1, y: 1, g: 0 })),
  ],
  diagnostics: [],
});

test('sample10 group1の形：OFFグループ1件、文字28件、部屋名14種、収納量表、家具8種', () => {
  const r = buildGroupDiag(group1Input());
  assert.equal(r.offGroups.length, 1);
  const o = r.offGroups[0];
  assert.equal(o.gi, 1);
  assert.equal(o.textCount, 28);
  assert.equal(o.segCount, 693);
  assert.equal(o.segLen, 1234.5);
  assert.equal(o.roomNameCount, 14);
  /* 部屋名は表示用に8件まで。残りは件数だけ */
  assert.equal(o.roomNames.length, 8);
  assert(o.roomNames.includes('社長室'));
  assert(o.roomNames.includes('総務部'));
  assert(o.roomNames.includes('ミーティングルーム'));
  assert.equal(o.tableLabel, '収納量表');
  assert.equal(o.tableHints.length, 3);
  assert.equal(o.furnCount, 8);
  assert.equal(o.furnNames.length, 8);
  /* ONグループ（group0）の文字は入らない */
  assert(!o.roomNames.includes('便所'));
  assert.deepEqual(r.diagnostics, []);
});

test('部屋名の区別：女子ロッカールームは部屋名、土木倉庫ロッカーは家具', () => {
  const r = buildGroupDiag(group1Input());
  const o = r.offGroups[0];
  assert(o.roomNames.includes('女子ロッカールーム'));
  assert(!o.roomNames.includes('土木倉庫ロッカー'));
  assert(o.furnNames.includes('土木倉庫ロッカー'));
});

test('部屋名の区別：部署名（部）とカタカナ部屋名（ルーム）も部屋名にする', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'g0', on: false }],
    groupStats: [{ gi: 0, on: false, n: 1, tot: 1 }],
    texts: [
      { t: '総務部', x: 0, y: 0, g: 0 },
      { t: 'ミーティングルーム', x: 0, y: 0, g: 0 },
      { t: 'リフレッシュルーム', x: 0, y: 0, g: 0 },
    ],
    diagnostics: [],
  });
  assert.equal(r.offGroups[0].roomNameCount, 3);
});

test('部屋名の区別：17文字以上の部屋らしい文字は部屋名にしない', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'g0', on: false }],
    groupStats: [{ gi: 0, on: false, n: 1, tot: 1 }],
    texts: [{ t: 'とても長い会議室の名前ですよ', x: 0, y: 0, g: 0 }],
    diagnostics: [],
  });
  assert.equal(r.offGroups[0].roomNameCount, 0);
});

test('内容の無いOFFグループは出さない。ONグループも出さない', () => {
  const r = buildGroupDiag({
    groups: [
      { layer: 'g0', on: true },
      { layer: 'g1', on: false },
      { layer: 'g2', on: false },
    ],
    groupStats: [
      { gi: 0, on: true, n: 10, tot: 5 },
      { gi: 2, on: false, n: 0, tot: 0 },
    ],
    texts: [{ t: '便所', x: 0, y: 0, g: 0 }],
    diagnostics: [],
  });
  assert.deepEqual(r.offGroups, []);
});

test('線だけのOFFグループは線の本数で出す（文字数が取れなくても）', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'g0', on: false }],
    groupStats: [{ gi: 0, on: false, n: 120, tot: 88.5 }],
    texts: [],
    diagnostics: [],
  });
  assert.equal(r.offGroups.length, 1);
  assert.equal(r.offGroups[0].textCount, 0);
  assert.equal(r.offGroups[0].segCount, 120);
});

test('文字にグループ番号が無ければ文字数は null（注記つき）。線は数える', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'g0', on: false }],
    groupStats: [{ gi: 0, on: false, n: 50, tot: 20 }],
    texts: [{ t: '社長室', x: 0, y: 0 }],
    diagnostics: [],
  });
  assert.equal(r.offGroups.length, 1);
  assert.equal(r.offGroups[0].textCount, null);
  assert.equal(r.offGroups[0].roomNameCount, 0);
  assert(r.notes.some(n => /グループ別の文字数/.test(n)));
});

test('グループ情報が無ければ OFFグループは空。診断だけは通す', () => {
  const r = buildGroupDiag({ texts: [], diagnostics: ['文字の取り出しに失敗'] });
  assert.deepEqual(r.offGroups, []);
  assert.deepEqual(r.diagnostics, ['文字の取り出しに失敗']);
  assert(r.notes.some(n => /グループの情報/.test(n)));
});

test('診断が無ければ diagnostics は空（健康な図面では何も出ない）', () => {
  const r = buildGroupDiag(group1Input());
  assert.deepEqual(r.diagnostics, []);
});

/* ---- 表示関数 groupDiagRowsHtml・groupDiagInfoLine（project.js から抜き出して eval） ---- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../js/project.js'), 'utf8');
const mRows = src.match(/function groupDiagRowsHtml\(d\) \{[\s\S]*?\n\}/);
assert(mRows, 'groupDiagRowsHtml の原文が見つからない');
const groupDiagRowsHtml = new Function('esc', `${mRows[0]}; return groupDiagRowsHtml;`)(esc);
const mInfo = src.match(/function groupDiagInfoLine\(d\) \{[\s\S]*?\n\}/);
assert(mInfo, 'groupDiagInfoLine の原文が見つからない');
const groupDiagInfoLine = new Function('esc', `${mInfo[0]}; return groupDiagInfoLine;`)(esc);

test('表示：groupDiag が無ければ出さない。空なら出さない', () => {
  assert.equal(groupDiagRowsHtml(null), '');
  assert.equal(groupDiagRowsHtml({}), '');
  assert.equal(groupDiagRowsHtml({ groupDiag: null }), '');
  assert.equal(groupDiagRowsHtml({ groupDiag: { offGroups: [], diagnostics: [], notes: [] } }), '');
  assert.equal(groupDiagInfoLine(null), '');
  assert.equal(groupDiagInfoLine({ groupDiag: { offGroups: [], diagnostics: [], notes: [] } }), '');
});

test('表示：OFFグループの通知は「327文字」ではなく合成した28文字で出る', () => {
  const G = buildGroupDiag(group1Input());
  const html = groupDiagRowsHtml({ groupDiag: G });
  assert.match(html, /表示OFFのグループに28文字があります/);
  assert.match(html, /部屋名らしい文字 14種/);
  assert.match(html, /社長室/);
  assert.match(html, /ほか6種/);
  assert.match(html, /収納量表/);
  assert.match(html, /家具らしい文字 8種/);
  assert.match(html, /名前の自動付与はしません/);
  assert.match(html, /線 693本（1234.5m）も隠れています/);
  const line = groupDiagInfoLine({ groupDiag: G });
  assert.match(line, /表示OFFのグループ 28文字・部屋名14種/);
});

test('表示：読み込み時の問題だけの時は問題の行だけ出す', () => {
  const G = buildGroupDiag({ texts: [], diagnostics: ['文字の取り出しに失敗'] });
  const html = groupDiagRowsHtml({ groupDiag: G });
  assert.match(html, /読み込み時の問題：文字の取り出しに失敗/);
  assert(!/表示OFFのグループ/.test(html));
  const line = groupDiagInfoLine({ groupDiag: G });
  assert.match(line, /読み込み時の問題 1件/);
});

test('合算：regroup の groupStats（レイヤ単位）を glay 単位に合算する', () => {
  /* RG.groups の layer は「G-L 名」。G（glay）で合算する */
  const groups = [
    { layer: '0-1 データ 002', on: true },
    { layer: '1-B 書院', on: false },
    { layer: '1-0 耐力壁', on: false },
    { layer: '0-A 柱', on: true },
    { layer: '名前だけのレイヤ', on: false },
  ];
  const stats = [
    { gi: 0, on: true, n: 100, tot: 50 },
    { gi: 1, on: false, n: 214, tot: 300 },
    { gi: 2, on: false, n: 85, tot: 120.5 },
    { gi: 3, on: true, n: 10, tot: 5 },
    { gi: 4, on: false, n: 999, tot: 999 },
  ];
  const r = aggregateGroupStatsByGlay(groups, stats);
  assert.deepEqual(r, [
    { gi: 0, n: 110, tot: 55 },
    { gi: 1, n: 299, tot: 420.5 },
  ]);
  /* 「G-L 名」でないレイヤ（gi 4）は帰属できず落とす */
  assert(!r.some(x => x.n === 999));
  assert.deepEqual(aggregateGroupStatsByGlay([], []), []);
  assert.deepEqual(aggregateGroupStatsByGlay(null, null), []);
});

test('件数：counts があれば texts が切れていても件数は正確な方を使う', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'ｸﾞﾙｰﾌﾟ-2', on: false }],
    groupStats: [{ gi: 0, n: 10, tot: 5 }],
    /* texts は2件だけ（4000件で切れた想定）。counts は正確な327件 */
    texts: [
      { t: '社長室', x: 0, y: 0, g: 0 },
      { t: '総務部', x: 0, y: 0, g: 0 },
    ],
    counts: { 0: 327 },
    diagnostics: [],
  });
  assert.equal(r.offGroups.length, 1);
  assert.equal(r.offGroups[0].textCount, 327);
  /* 部屋名は texts（2件）から数えるので2種 */
  assert.equal(r.offGroups[0].roomNameCount, 2);
});

test('glayの形：jwwRead の取り出し（groups＝glay名・counts）がそのまま通る', () => {
  const r = buildGroupDiag({
    fileType: 'jww',
    groups: [
      { layer: 'ｸﾞﾙｰﾌﾟ-1', on: true },
      { layer: 'ｸﾞﾙｰﾌﾟ-2', on: false },
    ],
    groupStats: [{ gi: 1, n: 705, tot: 400 }],
    texts: [{ t: '社長室', x: 0, y: 0, g: 1 }],
    counts: { 1: 327 },
    diagnostics: [],
  });
  assert.equal(r.offGroups.length, 1);
  assert.equal(r.offGroups[0].gi, 1);
  assert.equal(r.offGroups[0].textCount, 327);
  assert.equal(r.offGroups[0].segCount, 705);
});

test('図形：OFFグループの図形の件数（geomCounts）が入る。線の本数が0でも出る', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'ｸﾞﾙｰﾌﾟ-2', on: false }],
    groupStats: [],
    texts: [{ t: '社長室', x: 0, y: 0, g: 0 }],
    counts: { 0: 1 },
    geomCounts: { 0: 705 },
    diagnostics: [],
  });
  assert.equal(r.offGroups.length, 1);
  assert.equal(r.offGroups[0].geomCount, 705);
  /* groupStats が無いので線の本数は0のまま */
  assert.equal(r.offGroups[0].segCount, 0);
  const html = groupDiagRowsHtml({ groupDiag: r });
  assert.match(html, /図形 705件（線・円・円弧）も隠れています/);
  const line = groupDiagInfoLine({ groupDiag: r });
  assert.match(line, /表示OFFのグループ 1文字・部屋名1種・図形705件/);
});

test('図形だけのOFFグループ（文字も線も無し）は図形の件数で出す', () => {
  const r = buildGroupDiag({
    groups: [{ layer: 'ｸﾞﾙｰﾌﾟ-2', on: false }],
    groupStats: [],
    texts: [],
    geomCounts: { 0: 12 },
    diagnostics: [],
  });
  assert.equal(r.offGroups.length, 1);
  assert.equal(r.offGroups[0].textCount, 0);
  assert.equal(r.offGroups[0].geomCount, 12);
});

test('家具：注記文（16文字超）は家具の文字に数えない。表の注記としては残る', () => {
  const inp = group1Input();
  /* 収納量表の注記（23文字）。家具の言葉「ダストボックス」を含むが注記文 */
  inp.texts.push({ t: '※ダストボックス・トレイは収納量に含みません。', x: 5, y: 5, g: 1 });
  const r = buildGroupDiag(inp);
  const o = r.offGroups[0];
  assert.equal(o.furnCount, 8);
  assert(!o.furnNames.includes('※ダストボックス・トレイは収納量に含みません。'));
  /* 表の注記としては数える（収納量を含むため。tableHints は表示用に3件まで
   * なので、この注記は4件目以降に回ることがある。tableLabel で確かめる） */
  assert.equal(o.tableLabel, '収納量表');
  const r2 = buildGroupDiag({
    groups: [{ layer: 'g0', on: false }],
    groupStats: [{ gi: 0, n: 1, tot: 1 }],
    texts: [{ t: '※ダストボックス・トレイは収納量に含みません。', x: 0, y: 0, g: 0 }],
    diagnostics: [],
  });
  assert.equal(r2.offGroups[0].tableLabel, '収納量表');
  assert(r2.offGroups[0].tableHints.includes('※ダストボックス・トレイは収納量に含みません。'));
  assert.equal(r2.offGroups[0].furnCount, 0);
});

test('実測の部屋名：group1の文字は17種（手数えの14種に倉庫・応接室・営業課・事務が加わる）', () => {
  /* GROUP1_2026-12-12.md の手数え14種には入っていないが、部屋の名前として
   * 正しい物： bare の「倉庫」、応接室、複合ラベル「営業課・事務」。
   * 14種に合わせるために部屋名を落とすことはしない。17種が正しい数 */
  const names17 = ['倉庫', '応接室', '営業課・事務', ...ROOM14];
  const r = buildGroupDiag({
    groups: [
      { layer: 'ｸﾞﾙｰﾌﾟ-1', on: true },
      { layer: 'ｸﾞﾙｰﾌﾟ-2', on: false },
    ],
    groupStats: [{ gi: 1, n: 0, tot: 0 }],
    texts: names17.map(t => ({ t, x: 0, y: 0, g: 1 })),
    counts: { 1: 327 },
    geomCounts: { 1: 705 },
    diagnostics: [],
  });
  const o = r.offGroups[0];
  assert.equal(o.roomNameCount, 17);
  assert.equal(o.textCount, 327);
  assert.equal(o.geomCount, 705);
  assert(o.roomNames.includes('倉庫'));
  assert(o.roomNames.includes('応接室'));
  assert(o.roomNames.includes('営業課・事務'));
});

test('注記：OFFグループが無ければ「文字のグループが取れない」注記は出さない', () => {
  /* 健康な図面（ONの文字だけで OFFグループ無し）では注記は空 */
  const r = buildGroupDiag({
    groups: [{ layer: 'ｸﾞﾙｰﾌﾟ-1', on: true }],
    groupStats: [{ gi: 0, n: 10, tot: 5 }],
    texts: [{ t: '便所', x: 0, y: 0 }],
    diagnostics: [],
  });
  assert.deepEqual(r.offGroups, []);
  assert(!r.notes.some(n => /グループ別の文字数/.test(n)));
});
