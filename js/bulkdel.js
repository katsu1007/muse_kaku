/* 案件のまとめて削除：画面の流れで使う、ブラウザに頼らない純粋な決まりだけ。
 * app.js・home.js から使う。node のテストからも読めるよう、他のモジュールは読まない。 */

/* 確認の文面：件数と名前を出す（6件目からは「ほか N件」にまとめる） */
export function bulkDeleteText(ps) {
  const names = ps.slice(0, 5).map(p => '・' + (p.name || '名前のない案件'));
  if (ps.length > 5) names.push(`ほか ${ps.length - 5}件`);
  return `${ps.length}件の案件を削除します。\n${names.join('\n')}`;
}

/* 復元は先頭に1件ずつ足す（restoreProject は unshift）ため、逆順で戻すと並びが元通りになる */
export function restoreOrder(ps) {
  return [...ps].reverse();
}
