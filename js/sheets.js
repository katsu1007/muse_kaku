/* シート別集計（sw.87）。reader2 の splitBands が分けたシート（現況・プラン③・
 * プラン⑤など）ごとに器具を振り分け、シート別の件数を出す。
 * 考え方は Codex の fixture-takeoff.js と同じ：器具の中心が使用中のシート
 * 1つにだけ含まれる場合のみそのシートに集計し、どのシートにも入らない物や
 * 2つ以上に跨る物は「シート外」とする。図面全体の合計は変えない。
 * シートが2つ未満の図面では、シート別の内訳を出しても意味が無いため null を返す。 */

/* 器具の箱の中心が入るシートの番号。ちょうど1つのシートにだけ入る時にその番号、
 * 入らない・2つ以上に入る時は -1（シート外）を返す */
export function sheetOfBox(b, sheets) {
  if (!b || b.length < 4 || !sheets || !sheets.length) return -1;
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  let found = -1, n = 0;
  for (let i = 0; i < sheets.length; i++) {
    const box = sheets[i] && sheets[i].box;
    if (!box || box.length < 4) continue;
    if (cx >= box[0] && cx <= box[2] && cy >= box[1] && cy <= box[3]) { found = i; n++; }
  }
  return n === 1 ? found : -1;
}

/* 器具をシート別に数える。
 * fx: 器具の配列（.b を持つ物）。effT: 表示する種類の配列（null は却下・数えない）。
 * effT を渡さない時は x.t をそのまま使う。sheets: [{title, box}]。
 * シートが2つ未満・器具が無い時は null。
 * 返すのは { rows: [{title, counts, total}]（器具が1つ以上あるシートだけ）,
 * unassigned: {counts, total} }。counts の鍵は種類、値は件数 */
export function sheetFixtureCounts(fx, effT, sheets) {
  if (!sheets || sheets.length < 2 || !fx || !fx.length) return null;
  const rows = sheets.map(s => ({ title: (s && s.title) || 'シート', counts: {}, total: 0 }));
  const unassigned = { counts: {}, total: 0 };
  fx.forEach((x, k) => {
    const t = effT ? effT[k] : (x && x.t);
    if (!t) return;
    const i = sheetOfBox(x && x.b, sheets);
    const row = i >= 0 ? rows[i] : unassigned;
    row.counts[t] = (row.counts[t] || 0) + 1;
    row.total++;
  });
  return { rows: rows.filter(r => r.total > 0), unassigned };
}
