/* 通り芯レイヤーの壁線の救済（岡崎工場 食堂リニューアル）のテスト。
 * エンジン（js/kaku-engine.html）の rgGridRescue は HTML から取り出して評価する
 * （unitest.test.mjs と同じ流儀。コピーを作ると二重管理になるため）。
 * old/index.html の埋め込みエンジンにも同じ関数が入っていることも確かめる。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../js/kaku-engine.html', import.meta.url), 'utf8');
const fnStart = html.indexOf('/* 通り芯レイヤーの壁線の救済');
const fnEnd = html.indexOf('function rgInit(entry){');
assert.ok(fnStart >= 0 && fnEnd > fnStart, 'エンジンから救済関数のソースを取り出せる');
const fnSrc = html.slice(fnStart, fnEnd);

/* RG / gkey / rgM はエンジン側の物。座標は mm で置き、rgM は 0.001 を返す */
const make = () => new Function('RG', 'gkey', 'rgM', fnSrc + '\nreturn rgGridRescue;');
const gkey = s => s[0] + '|' + s[5] + '|' + s[6];
const seg = (ly, x1, y1, x2, y2, arc) => [ly, x1, y1, x2, y2, 7, 0, arc];
const run = segs => {
  const groups = [...new Map(segs.map(s => [gkey(s), s])).values()]
    .map(s => ({ key: gkey(s), on: !/通り芯|基準線/.test(s[0]) }));
  const RG = { segs, groups, hatch: new Set(), autoHatch: true };
  return make()(RG, gkey, () => 0.001)();
};

test('救済：通り芯の実線ペア（50mm間隔・7.4m）は両方とも境界に戻る', () => {
  const segs = [seg('0-5 通り芯', 22825, 5127, 22825, 12592),
                seg('0-5 通り芯', 22875, 5182, 22875, 12592)];
  assert.deepEqual([...run(segs)].sort(), [0, 1]);
});

test('救済：単独の通り芯線は戻らない（本物の通り芯）', () => {
  const segs = [seg('0-5 通り芯', 0, 0, 0, 20000),
                seg('0-5 通り芯', 8000, 0, 8000, 20000)];
  assert.equal(run(segs).size, 0);
});

test('救済：点線の基準線ペアは戻らない', () => {
  const segs = [seg('1-0 基準線（点線）', 0, 0, 0, 7000),
                seg('1-0 基準線（点線）', 50, 0, 50, 7000)];
  assert.equal(run(segs).size, 0);
});

test('救済：間隔が壁の厚さを超えるペア（500mm）は戻らない', () => {
  const segs = [seg('通り芯', 0, 0, 0, 7000), seg('通り芯', 500, 0, 500, 7000)];
  assert.equal(run(segs).size, 0);
});

test('救済：重なりが短いペアは戻らない', () => {
  const segs = [seg('通り芯', 0, 0, 0, 7000), seg('通り芯', 50, 6800, 50, 7500)];
  assert.equal(run(segs).size, 0);
});

test('救済：短い線（0.5m未満）のペアは戻らない', () => {
  const segs = [seg('通り芯', 0, 0, 0, 400), seg('通り芯', 50, 0, 50, 400)];
  assert.equal(run(segs).size, 0);
});

test('救済：円弧の弦のペアは戻らない', () => {
  const segs = [seg('通り芯', 0, 0, 0, 7000, 3), seg('通り芯', 50, 0, 50, 7000, 4)];
  assert.equal(run(segs).size, 0);
});

test('救済：通り芯でないレイヤーのOFFペアは戻らない', () => {
  const segs = [seg('設備', 0, 0, 0, 7000), seg('設備', 50, 0, 50, 7000)];
  /* 設備はグループON扱いになるので候補にならない。OFFでもレイヤー名で外れることは
   * 関数側の GRID_RE が担う（ここではON側の確認） */
  assert.equal(run(segs).size, 0);
});

test('救済：埋め込みエンジン（old/index.html）にも同じ関数が入っている', () => {
  const old = fs.readFileSync(new URL('../old/index.html', import.meta.url), 'utf8');
  const m = old.match(/const INLINE_ENGINE_B64='([^']+)'/);
  assert.ok(m, 'INLINE_ENGINE_B64 がある');
  const emb = Buffer.from(m[1], 'base64').toString('utf8');
  assert.ok(emb.includes(fnSrc), '埋め込み側の救済関数が js 側と同一');
  assert.ok(emb.includes('RG.gridRescue=rgGridRescue();'), '埋め込み側でも rgInit で呼ばれる');
});
