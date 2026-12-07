/* 案件のまとめて削除：確認の文面と復元の並び */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bulkDeleteText, restoreOrder } from '../js/bulkdel.js';

test('確認の文面：件数と名前を出す', () => {
  assert.equal(bulkDeleteText([{ name: '○○ビル' }]), '1件の案件を削除します。\n・○○ビル');
  assert.equal(bulkDeleteText([{ name: 'A' }, { name: 'B' }, {}]), '3件の案件を削除します。\n・A\n・B\n・名前のない案件');
});

test('確認の文面：6件目からは「ほか N件」にまとめる', () => {
  const ps = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(name => ({ name }));
  assert.equal(bulkDeleteText(ps), '7件の案件を削除します。\n・A\n・B\n・C\n・D\n・E\nほか 2件');
  assert.equal(bulkDeleteText(ps.slice(0, 5)), '5件の案件を削除します。\n・A\n・B\n・C\n・D\n・E');
});

test('復元は逆順で戻すと並びが元通りになる（restoreProject は先頭に足す）', () => {
  const ps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(restoreOrder(ps).map(p => p.id), ['c', 'b', 'a']);
  assert.deepEqual(ps.map(p => p.id), ['a', 'b', 'c']); // 元の並びは変えない
  assert.deepEqual(restoreOrder([]), []);
});
