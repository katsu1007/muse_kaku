/* 図面情報（読み取り前チェック）— 図面1枚について「何が入っているか」を
 * 報告だけする純粋関数。DOMに触らない。区画・器具・部屋・面積・見積の
 * 数字には一切使わない（表示専用の覚え書き）。
 *
 * 寸法オブジェクトの数え方：
 *   DXF は extractDxfDims の結果（DIMENSIONエンティティ）の件数。
 *   JWW は形式上0件。JWW では寸法は普通の線と文字で描かれるので、
 *   DIMENSIONエンティティは存在しない。
 *   読み取りエンジンが拾う寸法オブジェクトは10図面すべて0件（寸法線は
 *   普通の線として扱われる）。DXFファイル内のDIMENSIONエンティティは
 *   別に数える（実測：sample3＝25件、sample4＝33件）。
 * 縮尺の根拠ははっきり分ける：
 *   dims    … 寸法の答え合わせ（dimCheck）が根拠。寸法の値÷定義点の距離。
 *   symbols … 便器の大きさからの推定（symScale）。寸法の答え合わせは無いので
 *             「検証済み」ではない（scaleCheck と同じ扱い）。
 *   none    … どちらも無く、係数 1 は仮置き。
 *   user    … 人の手入力（symScale.source === 'user' の時）。
 *
 * 入力（project.js の読み取りフローから組む。どれも無くてよい）:
 *   { fileName, fileType // 'jww'|'dxf', layers // [{layer,n,len}],
 *     texts // つなぎ済み文字 [{t,x,y}], textsRaw // 生文字,
 *     allSegCount // 図面の全線の本数（legacy.js の allSegs。無ければ plan.segs に落ちる）,
 *     dims // extractDxfDimsの結果（JWWは[]）,
 *     dimCheck // {n,median,outliers,edited}|null,
 *     symScale // {factor,source,n,spread,why}|null,
 *     plan, fixtures, furn, analysis // |null }
 * 出力:
 *   { fileName, fileType, layers, layerCount,
 *     segCount, planSegCount, textCount, textJoined, faceCount, fixtureCount, furnCount,
 *     dims: { count, checked, median, outliers },
 *     scale: { factor, source, n, why },
 *     tables, notes: [] }
 *   tables は analysis.regions の type:'table' の数。analysis が無い時
 *   （古い保存など）は null。読み取りフローでは analysis の後に呼ぶので数える。
 *   notes には「数えていない物・根拠の弱さ」を文で残す。 */

const num = (v, dflt = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : dflt);

export function buildDrawInfo(input = {}) {
  const inp = (input && typeof input === 'object') ? input : {};
  const notes = [];

  const fileName = typeof inp.fileName === 'string' ? inp.fileName : '';
  const fileType = inp.fileType === 'dxf' ? 'dxf' : 'jww';

  /* レイヤー一覧：legacy.js の lyr.stats（{layer,n,len}）をそのまま写す。
   * 表示側で上位N件に切る。取れなければ空（注記を残す） */
  const layers = Array.isArray(inp.layers)
    ? inp.layers.filter(l => l && typeof l.layer === 'string').map(l => ({ layer: l.layer, n: num(l.n), len: num(l.len) }))
    : [];
  if (!layers.length) notes.push('レイヤー別の集計が取れませんでした');

  /* 線・面：線の本数は図面の全線（allSegs。ハッチングの線を除く）が取れれば
   * それを使う。長さ0の線も含むため、coverage の totalSegs（長さ0を除いて
   * 数える）とは一致しない（例：sample1は全線25957本・coverageは17342本）。
   * 取れない時（古い保存・読み取り直前）は区画探しの線プール
   * plan.segs に落ちる（注記に残す）。dsegs（破線などの別プール）は
   * plan.segs とは別物なので、ここでは数えない（注記に残す）。
   * plan.segs だけだと大きくずれる（例：sample1は530本だが全線は17342本） */
  const plan = (inp.plan && typeof inp.plan === 'object') ? inp.plan : {};
  const segs = Array.isArray(plan.segs) ? plan.segs : [];
  const faces = Array.isArray(plan.faces) ? plan.faces : [];
  const allSegCount = (typeof inp.allSegCount === 'number' && Number.isFinite(inp.allSegCount) && inp.allSegCount > 0) ? Math.floor(inp.allSegCount) : null;
  const segCount = allSegCount !== null ? allSegCount : segs.length;
  const planSegCount = segs.length;
  if (allSegCount === null) notes.push('全線の本数が取れないため、区画探しの線プールの本数を表示しています');
  const faceCount = faces.length;
  if (Array.isArray(plan.dsegs) && plan.dsegs.length) notes.push(`破線などの別プールの線 ${plan.dsegs.length}本は線の件数に入れていません`);

  /* 文字：つなぎ済み文字の件数と、つないだ文字列そのもの。
   * 生文字（textsRaw）があれば件数も見る。どちらも無ければ「文字なし」 */
  const texts = Array.isArray(inp.texts) ? inp.texts : [];
  const textCount = texts.length;
  const textJoined = texts.map(t => (t && typeof t.t === 'string') ? t.t : '').join('').slice(0, 4000);
  const rawCount = Array.isArray(inp.textsRaw) ? inp.textsRaw.length : null;
  if (!textCount && rawCount === null) notes.push('文字が取れませんでした');
  else if (!textCount) notes.push('つなぎ済みの文字がありません（生文字のみ）');

  /* 器具・家具：読み取り済みの件数だけ（判定の正しさはここでは見ない） */
  const fixtureCount = Array.isArray(inp.fixtures) ? inp.fixtures.length : 0;
  const furnCount = Array.isArray(inp.furn) ? inp.furn.length : 0;

  /* 寸法オブジェクト：DXFは dims.length、JWWは形式上0件。
   * checked は答え合わせに使えた寸法の件数（dimCheck.n）。
   * outliers は中央値から1%超外れた寸法の件数 */
  const dims = Array.isArray(inp.dims) ? inp.dims : [];
  const dimCheck = (inp.dimCheck && typeof inp.dimCheck === 'object') ? inp.dimCheck : null;
  const dimsOut = {
    count: dims.length,
    checked: dimCheck ? num(dimCheck.n) : 0,
    median: dimCheck && typeof dimCheck.median === 'number' ? dimCheck.median : null,
    outliers: dimCheck && Array.isArray(dimCheck.outliers) ? dimCheck.outliers.length : 0,
  };
  if (fileType === 'jww') notes.push('寸法オブジェクトなし（JWWは寸法が線と文字で描かれるため、DIMENSIONエンティティは形式上0件）');
  else if (!dims.length) notes.push('DXFに寸法オブジェクト（DIMENSION）がありませんでした');
  if (dimCheck && dimsOut.checked === 0 && dims.length) notes.push('寸法はありますが、答え合わせに使える物（定義点つきの線形・平行寸法）がありませんでした');

  /* 縮尺の根拠：dimCheck か symScale かをはっきり分ける。
   * symScale.source が 'dims' の時は寸法の答え合わせが根拠。
   * 'symbols' は便器の大きさからの推定（検証済みではない）。
   * null は根拠なし（係数1は仮置き）。'user' は人の手入力 */
  const ss = (inp.symScale && typeof inp.symScale === 'object') ? inp.symScale : null;
  const factor = ss && typeof ss.factor === 'number' && Number.isFinite(ss.factor) && ss.factor > 0 ? ss.factor : 1;
  let source = 'none';
  if (ss && ss.source === 'dims') source = 'dims';
  else if (ss && ss.source === 'symbols') source = 'symbols';
  else if (ss && ss.source === 'user') source = 'user';
  const scale = {
    factor,
    source,
    n: ss ? num(ss.n) : 0,
    why: ss && typeof ss.why === 'string' ? ss.why : '',
  };
  if (source === 'symbols') notes.push('縮尺は便器の大きさからの推定だけで、寸法の答え合わせはできていません（検証済みではありません）');
  else if (source === 'none') notes.push('縮尺の根拠がありません。係数 1（実寸どおり）は仮置きです');

  /* 表の数：analysis.regions の type:'table' の数。analysis が無い時
   * （読み取りフローでは symScale の直後はまだ analysis が無い）は null */
  let tables = null;
  const analysis = (inp.analysis && typeof inp.analysis === 'object') ? inp.analysis : null;
  if (analysis && Array.isArray(analysis.regions)) {
    tables = analysis.regions.filter(r => r && r.type === 'table').length;
  } else {
    notes.push('表の数はまだ数えていません（解析がこの時点では未作成のため）');
  }

  return {
    fileName, fileType, layers, layerCount: layers.length,
    segCount, planSegCount, textCount, textJoined, faceCount, fixtureCount, furnCount,
    dims: dimsOut, scale, tables, notes,
  };
}
