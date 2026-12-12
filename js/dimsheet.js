/* シートごとのDXF寸法の答え合わせ（sw.105・pdf2takeoff発想の切り出し）。
 * pdf2takeoff の dimensionScale の設計にならう：印刷寸法値と描画線長の比から
 * 縮尺に投票する。賛成3件以上で確定する。こちらはシートごとに分けて集計する。
 *   - 使える寸法は線形・平行で定義点つきの物だけ。比率の数学は js/dxf-dims.js の
 *     checkDimensions と同じ（線形は寸法線方向への射影、平行は2点の距離）。
 *     dxf-dims.js には手を入れない（重複は小さい。tests/review105.test.mjs で
 *     checkDimensions との一致を確かめる）。
 *   - 寸法はファイルの生の mm、シートの box はエンジンの m 座標。mm÷1000 で m に
 *     直してから、定義点の中点（無ければ文字位置）でシートの box に振り分ける。
 *     回転・単位推定のある図面では座標が合わないことがある。その時は無理に
 *     振り分けず、呼び出し側で使わないこと（座標の合わせは coord_probe.mjs で
 *     確かめる。sample3・sample4 は回転なし・単位推定なしで全件入った）。
 *   - 返すのは表示だけの集計で、区画・器具・部屋・見積の数字には一切使わない。
 *     比率がずれても警告だけ（自動補正はしない）。タイトル欄の縮尺は掛けない。
 *   checkDimsBySheet({ dims, sheets })
 *     dims   extractDxfDims の結果 [{ type, value, text, x, y, p1, p2, angle }]
 *     sheets analysis.sheets [{ box: [x0,y0,x1,y1] (m), title, kind }]
 *     戻り値 null … シートが2枚未満（分ける意味が無い）か、寸法が無い時
 *     戻り値 { rows, outside, total }
 *       rows    シートごとの { title, kind, box, n, median, outliers, agreed }
 *               n … 比率を計算できた寸法の件数
 *               median … 比率の中央値（n=0 の時は null）
 *               outliers … 比率が中央値から 1% を超えて外れた寸法（寸法オブジェクトそのもの）
 *               agreed … 中央値から 1% 以内の寸法の件数（n − outliers.length）。
 *                        シートが「確認済み」を名乗れるのは agreed が 3件以上の時だけ
 *       outside … どのシートの box にも入らなかった、使える寸法の件数
 *       total   … 使える寸法の件数（rows の n の合計＋outside と等しい）
 * dimSheetsFor(d)
 *   図面の覚え書きからシートごとの答え合わせを用意する。読み込みの時に付けた
 *   d.dimSheets があればそれを返し、無ければ d.dims と d.analysis.sheets から
 *   作り直して d.dimSheets に覚える（dimCheckFor と同じ形）。 */

const r3 = v => Math.round(v * 1000) / 1000;

/* 寸法1件の比率（値÷定義点間距離）。計算できない時は null。
 * dxf-dims.js の checkDimensions と同じ数学 */
function dimRatio(d) {
  if (!d || (d.type !== 'linear' && d.type !== 'aligned')) return null;
  if (!Number.isFinite(d.value) || d.value <= 0 || !d.p1 || !d.p2) return null;
  const dx = d.p2.x - d.p1.x, dy = d.p2.y - d.p1.y;
  let dist;
  if (d.type === 'linear' && typeof d.angle === 'number' && Number.isFinite(d.angle)) {
    const t = d.angle * Math.PI / 180;
    dist = Math.abs(dx * Math.cos(t) + dy * Math.sin(t));
  } else dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist === 0) return null;
  const ratio = d.value / dist;
  if (!Number.isFinite(ratio) || ratio <= 0) return null;
  return ratio;
}

function medianOf(sorted) {
  if (!sorted.length) return null;
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

export function checkDimsBySheet({ dims, sheets }) {
  const list = Array.isArray(dims) ? dims : [];
  const sh = Array.isArray(sheets) ? sheets.filter(x => x && Array.isArray(x.box) && x.box.length === 4) : [];
  if (sh.length < 2 || !list.length) return null;
  const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  /* シートごとの比率の集まり。境界を共有するシートでは先に並んだシートを優先する
   * （sheetsOf と同じく、重なりは先勝ち。sample3・sample4 のシートは重ならない） */
  const buckets = sh.map(() => []);
  let outside = 0, total = 0;
  for (const d of list) {
    const ratio = dimRatio(d);
    if (ratio === null) continue;
    total++;
    /* 振り分けの点：定義点の中点（mm→m）。比率を出せる寸法は定義点つきなので
     * 中点は必ず取れる（文字位置はプローブでの突き合わせ用で、ここでは使わない。
     * sample3・sample4 では中点と文字位置の振り分けは 25件・33件とも完全一致） */
    const mx = (d.p1.x + d.p2.x) / 2 / 1000, my = (d.p1.y + d.p2.y) / 2 / 1000;
    const si = sh.findIndex(s => inBox(mx, my, s.box));
    if (si >= 0) buckets[si].push({ d, ratio });
    else outside++;
  }
  const rows = sh.map((s, i) => {
    const items = buckets[i];
    const ratios = items.map(w => w.ratio).sort((a, b) => a - b);
    const median = medianOf(ratios);
    const outliers = median === null ? [] : items.filter(w => Math.abs(w.ratio / median - 1) > 0.01).map(w => w.d);
    return {
      title: s.title || '', kind: s.kind || '', box: s.box.slice(),
      n: items.length, median: median === null ? null : r3(median),
      outliers, agreed: items.length - outliers.length,
    };
  });
  return { rows, outside, total };
}

export function dimSheetsFor(d) {
  if (!d || !Array.isArray(d.dims) || !d.dims.length) return null;
  if (d.dimSheets) return d.dimSheets;
  const sheets = (d.analysis && d.analysis.sheets) || [];
  if (!sheets.length) return null;
  const ds = checkDimsBySheet({ dims: d.dims, sheets });
  if (ds) d.dimSheets = ds;
  return ds;
}
