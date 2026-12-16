/* 天井高のカンマ誤読（CH=2,700→2.0m）の修正テスト。
 * エンジン（js/kaku-engine.html）の CH_RE を HTML から取り出して評価する
 * （gridrescue.test.mjs と同じ流儀。コピーを作ると二重管理になるため）。
 * old/index.html の埋め込みエンジンにも同じ CH_RE が入っていることも確かめる。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../js/kaku-engine.html', import.meta.url), 'utf8');
const oldHtml = fs.readFileSync(new URL('../old/index.html', import.meta.url), 'utf8');
const emb = Buffer.from(oldHtml.match(/const INLINE_ENGINE_B64='([^']+)'/)[1], 'base64').toString('utf8');

const chReOf = src => {
  const m = src.match(/const CH_RE=(\/.+?\/i);/);
  assert.ok(m, 'CH_RE を取り出せる');
  return m[1];
};
const CH_RE = eval(chReOf(html));
/* エンジンの換算と同じ式（カンマを除く→100超はmm→1.5〜5mだけ採用） */
const conv = s => {
  const m = s.match(CH_RE);
  if (!m) return null;
  let v = +m[1].replace(/,/g, '');
  v = v > 100 ? v / 1000 : v;
  return (v >= 1.5 && v <= 5) ? Math.round(v * 100) / 100 : null;
};

test('CHカンマ：CH=2,700 は 2.7m（2.0mにしない）', () => {
  assert.equal(conv('CH=2,700'), 2.7);
  assert.equal(conv('CH=2,500'), 2.5);
  assert.equal(conv('CH：2,700'), 2.7);
  assert.equal(conv('CH≒2,400'), 2.4);
  assert.equal(conv('特記なき天井高CH=2,500／建具高さH=2,000'), 2.5);
});

test('CHカンマ：既存の読み方は壊れない', () => {
  assert.equal(conv('CH=2700'), 2.7);
  assert.equal(conv('CH=2.7'), 2.7);
  assert.equal(conv('CH=2400'), 2.4);
  assert.equal(conv('CH=12,000'), null); /* 12mはガードで弾く */
});

test('CHカンマ：部屋名からCH表記を消す置換もカンマ込みで消える', () => {
  const pat = /CH\s*[=＝:：]?\s*[≒≈]?\s*[\d,]+(?:\.\d+)?/i;
  assert.ok(html.includes(pat.source), 'jsエンジンにカンマ込みの置換がある');
  assert.ok(emb.includes(pat.source), '埋め込みエンジンにカンマ込みの置換がある');
  assert.equal('会議室 CH=2,700'.replace(pat, '').trim(), '会議室');
});

test('CHカンマ：埋め込みエンジンの CH_RE は js エンジンと同じ', () => {
  assert.equal(chReOf(emb), chReOf(html));
  assert.ok(emb.includes('m[1].replace(/,/g,"")'), '埋め込み側も換算前にカンマを除く');
});
