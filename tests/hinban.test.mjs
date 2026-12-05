/* 品番の通り道（js/hinban.js）：マスターの品番→明細の行→3Dの表示。
 * 大事なのは「品番を写してよいのは仕上げ材だけ」「行の品番がマスターより優先」「無い時は ''（＝品番未設定）」。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_CATS, codeOfItem, lineCodeFor, finCode } from '../js/hinban.js';

test('マスター項目の品番：前後の空白を取り、無ければ空', () => {
  assert.equal(codeOfItem({ code: ' SP-2801 ' }), 'SP-2801');
  assert.equal(codeOfItem({ code: '' }), '');
  assert.equal(codeOfItem({}), '');
  assert.equal(codeOfItem(null), '');
  assert.equal(codeOfItem(undefined), '');
});

test('行に写してよい品番：材料で仕上げの区分（床・壁・天井・巾木）だけ', () => {
  for (const cat of CODE_CATS) assert.equal(lineCodeFor({ kind: 'mat', cat, code: 'X1' }), 'X1', cat);
  /* 手間・下地・解体などは写さない（品番の欄を出せる行の決まり＝hasCode と同じ） */
  assert.equal(lineCodeFor({ kind: 'labor', cat: 'floor', code: 'X1' }), '');
  assert.equal(lineCodeFor({ kind: 'mat', cat: 'board', code: 'X1' }), '');
  assert.equal(lineCodeFor({ kind: 'mat', cat: 'demoF', code: 'X1' }), '');
  assert.equal(lineCodeFor({ kind: 'mat', cat: 'custom', code: 'X1' }), '');
  assert.equal(lineCodeFor({ kind: 'mat', cat: 'floor' }), '');
  assert.equal(lineCodeFor(null), '');
});

test('3Dに出す品番：行の品番が優先、無ければマスター、どちらも無ければ空（品番未設定）', () => {
  assert.equal(finCode({ code: 'RE-55001' }, { code: 'SP-2801' }), 'RE-55001');
  assert.equal(finCode({ code: '  ' }, { code: 'SP-2801' }), 'SP-2801');
  assert.equal(finCode({}, { code: 'SP-2801' }), 'SP-2801');
  assert.equal(finCode(null, { code: 'SP-2801' }), 'SP-2801');
  assert.equal(finCode({ code: '' }, { code: '' }), '');
  assert.equal(finCode(null, null), '');
  assert.equal(finCode(undefined, undefined), '');
});
