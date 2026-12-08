/* 単価マスターのメーカー名・品名・品番伏せ（2026-12-08）の回帰テスト。
 * 実行：node --test tests/mastermask.test.mjs
 * 方針：販売版にメーカーの名前・品番・商品検索URLを同梱しない。単価・単位・id はそのまま。
 * 元の名前は work/master_mask_2026-12-08/master_backup_2026-12-08.csv にある（村中さんが自分のデータとしてCSV取り込みで戻す用）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_ITEMS } from '../js/master-data.js';
import { specOf } from '../js/calc.js';

/* 品目名・規格に入ってはいけない文字列（メーカー名・ブランド名・品番・検索URL）。 */
const FORBIDDEN = [
  'サンゲツ', '東リ', 'TOLI', 'パナソニック', 'TOTO', 'アイホン', 'クボタ', '前澤',
  'LIXIL', 'リクシル', 'ダイキン', '三菱', 'INAX',
  'ジプトーン', 'ソーラトン', 'ベリティス', 'アンパンマン',
  'toli.co.jp', 'sangetsu', 'SP（', 'リザーブ',
  'WTP', 'WTF', 'WN1', 'LGD', 'LGB', 'XFX', 'NNFB', 'FA1', 'FY-17', 'FJ-', 'SHK', 'YHR', 'YH5', 'RES1',
];

test('単価マスター：品目名・規格にメーカー名・品番・ブランド名が無い', () => {
  assert.equal(BUILTIN_ITEMS.length, 794);
  for (const it of BUILTIN_ITEMS) {
    for (const k of FORBIDDEN) {
      assert.ok(!String(it.name).includes(k), `${it.id} の品目名に ${k} が残っている：${it.name}`);
      assert.ok(!String(it.spec || '').includes(k), `${it.id} の規格に ${k} が残っている：${it.spec}`);
    }
    assert.ok(!it.url && !it.src && !it.asOf, `${it.id} に url/src/asOf が残っている`);
  }
});

test('単価マスター：伏せた品目の id・単価・単位・区分は変わらない', () => {
  const byId = new Map(BUILTIN_ITEMS.map(i => [i.id, i]));
  // 伏せた62品目のうち代表的な物の単価・単位が元のまま
  const keep = [
    ['c-cloth', 652, '㎡'], ['wl-cloth', 652, '㎡'], ['wl-cloth1k', 1090, '㎡'],
    ['fx-grab', 31800, '本'], ['fx-paper', 2950, '個'],
    ['f-fl', 7818, '㎡'],
    ['f-toli-1040', 3000, '㎡'], ['f-toli-253', 18300, '㎡'], ['f-toli-261', 4700, '㎡'],
    ['e-sw1', 1280, '個'], ['e-dl100', 7400, '台'], ['e-dl150', 11700, '台'],
    ['e-bl', 42500, '台'], ['e-emg', 54900, '台'], ['e-exit', 42800, '台'],
    ['e-hwh', 79300, '台'], ['e-call', 29678, '個'],
    ['p-el', 98, '個'], ['p-dvl', 560, '個'],
    ['c-gyp33', 727, '㎡'], ['c-sol12', 1290, '㎡'],
    ['w-dC-gyp', 2200, '㎡'], ['w-fGyp', 1300, '㎡'],
  ];
  for (const [id, price, unit] of keep) {
    const it = byId.get(id);
    assert.ok(it, `${id} が無くなっている`);
    assert.equal(it.price, price, `${id} の単価が変わっている`);
    assert.equal(it.unit, unit, `${id} の単位が変わっている`);
  }
  // 伏せた品目の数が62（東リ22＋サンゲツ3＋TOTO3＋パナソニック21＋アイホン1＋クボタ5＋ブランド7）
  const maskedIds = ['c-cloth', 'wl-cloth', 'wl-cloth1k', 'fx-grab', 'fx-paper', 'e-hwh', 'f-fl',
    'e-sw1', 'e-swh', 'e-sw3', 'e-con', 'e-con2', 'e-cone', 'e-dl100', 'e-dl100s', 'e-dl125', 'e-dl150',
    'e-bl', 'e-base', 'e-foot', 'e-emg', 'e-exit', 'e-swpir', 'e-con200', 'e-dryer', 'e-fanc', 'e-smoke',
    'e-call', 'p-el', 'p-ch', 'p-so', 'p-dvl', 'p-dvy',
    'w-dC-gyp', 'w-fGyp', 'c-gyp33', 'c-gypL', 'c-gypUL', 'c-sol9', 'c-sol12',
    ...BUILTIN_ITEMS.filter(i => i.id.startsWith('f-toli-')).map(i => i.id)];
  assert.equal(new Set(maskedIds).size, 62);
  for (const id of maskedIds) assert.ok(byId.has(id), `${id} が無くなっている`);
});

test('単価マスター：伏せた後の一般名が入っている', () => {
  const byId = new Map(BUILTIN_ITEMS.map(i => [i.id, i]));
  assert.equal(byId.get('wl-cloth').spec, '量産 600円/m・巾92cm');
  assert.equal(byId.get('wl-cloth1k').spec, '1,000円/m・1,090円/㎡');
  assert.equal(byId.get('f-toli-1040').name, 'クッションフロア');
  assert.equal(byId.get('f-toli-1040').spec, '');
  assert.equal(byId.get('f-toli-237').name, '長尺シート');
  assert.equal(byId.get('e-dl100').spec, 'φ100');
  assert.equal(byId.get('e-dl100s').spec, 'φ100（単価は要確認）');
  assert.equal(byId.get('e-bl').spec, '1260mm・Hf32形相当');
  assert.equal(byId.get('e-con200').spec, '15A・20A兼用 アースターミナル付');
  assert.equal(byId.get('c-gyp33').name, '化粧石膏ボード 910×910');
  assert.equal(byId.get('c-gypL').name, '化粧石膏ボード 455×910');
  assert.equal(byId.get('c-sol9').name, '岩綿吸音板');
  assert.equal(byId.get('p-el').spec, 'TSエルボ 13');
});

test('出力時の名前変更：明細の名前・規格・品番を変えると、書類の規格欄には変えた後の物が出る', () => {
  // マスターから作った行（伏せた後の一般名）。明細の編集画面（data-lk="name"/"spec"/"code"）で
  // 名前・規格・品番を書き換えると、そのまま見積書・内訳書に載る（js/docs.js の estimateHtml は l.name と specOf(l) を出す）。
  const l = { name: 'ダウンライト', spec: 'φ100', cat: 'elec', kind: 'mat', price: 7400, qty: 2 };
  assert.equal(specOf(l), 'φ100');
  l.name = 'ダウンライト φ100';
  l.spec = 'メーカー名・品番は出力時に手で入れる';
  l.code = 'AB-1234';
  assert.equal(l.name, 'ダウンライト φ100');
  assert.equal(specOf(l), 'メーカー名・品番は出力時に手で入れる　品番 AB-1234');
});
