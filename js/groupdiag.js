/* 取り込み時の診断表示（ezjww発想。画面に触らない。tests/groupdiag.test.mjs でテスト）。
 *   読み込み時に「隠れた情報」と「読み込み時に起きた問題」だけを報告する。
 *   読み取りの既定は変えない。OFFグループを勝手に読まない。名前の自動付与もしない。
 *   要確認・提案止まり。仕上げの割り当てもしない。
 *
 * 2つの報告：
 * (1) 表示OFFのグループ：JWWのレイヤグループ（groups）のうち on が false で、
 *     中に文字や線がある物。KAKUは groups[].on を尊重して読まないのが正しい挙動
 *     （js/reader2/lines.js）なので、ここでは「隠れているよ」と知らせるだけ。
 *     実測（大天 sample10_office_layout.jww）：group1（state=0）に TEXT 327件。
 *     家具レイアウトの重ね図で、部屋名14種＋収納量表＋家具の文字がある。
 *     KAKUのsample10は zones 58のうち名前なし34のため、部屋名は命名の材料になりうるが、
 *     文字と区画面の対応付けは未検証なので「名前が付く」とは言わない。
 * (2) 読み込み時の問題：legacy.js が読み込みの各段階で拾った問題（文字・全線・
 *     レイヤー集計・救済材料・ドアのペア化の取り出し失敗など）。空なら何も出さない。
 *     健康な図面では何も出ないのが正しい。
 *     未解決のブロック参照は KAKU のパーサー（old/index.html の KE_parseJWW）が
 *     欠けた定義を黙って飛ばす（if(!L) return）ため、今の配管では数えられない。
 *     ezjwwの試し読みでは sample8・sample9 の参照は 573/573・318/318 で全解決だった。
 *     パース層の診断として出せるのは、今のところ読み込み段階の問題だけ。
 *
 * 部屋名らしい文字の決め方（js/reader2/frame.js の ROOMISH_RE を土台に、OFFグループの
 * 通知のために広げた物。frame.js 側は変えない）：
 *   ・長さ16文字以内（frame.js・text.js と同じ guard。部屋名は短い）。
 *   ・ROOMISH_RE に「部$」（総務部・経理部などの部署名）と「ルーム$」
 *     （ミーティングルームなどのカタカナ部屋名）を足した物に当たる。
 *   ・ただし物の名前で終わる物（ロッカー・ハンガー・書棚など）は部屋名にしない。
 *     「土木倉庫ロッカー」は家具（ロッカーそのもの）で、「女子ロッカールーム」は
 *     部屋（ルームで終わる）という区別。終わり方で見る。
 *   ・「倉庫」は「倉庫（経理）」のように後ろに注記が付くため、含むだけで見る。
 * 表らしい文字：収納量・一覧・集計・合計のいずれかを含む物。収納量があれば
 * tableLabel は「収納量表」。
 * 家具らしい文字：ハンガー・書棚・ロッカー・TEL台などの物の言葉を含む物。
 *   数えるだけで、家具の判定には使わない。16文字以内（部屋名と同じ guard。
 *   「※ダストボックス・トレイは収納量に含みません。」のような注記文は
 *   家具の名前ではないので落とす）。
 * 図形の件数：geomCounts（{gi: 件数}。legacy.js の jwwRead 取り出しで数えた
 *   OFFグループの sen・enko の件数。RG.segs には OFFグループの線が入らないため、
 *   線の本数は groupStats では取れず、ここで数える。sample10 group1は705件）。
 *   segCount・segLen（groupStats 由来）は OFFグループでは常に0になる。
 *
 * 入力：{ fileType（'jww'|'dxf'）, groups（[{layer, on}]。JWWのレイヤグループ
 *         （glay）。legacy.js の jwwRead 取り出しで作る。layer は glay 名
 *         （「ｸﾞﾙｰﾌﾟ-2」など）。gi＝glay 番号。
 *         regroup の raw.groups（RG.groups）はレイヤ単位のグループなので
 *         ここには使わない。RG.texts には表示ONの物の文字しか無い（sample10は
 *         448件＝group0だけ）ため、OFFグループの文字も jwwRead から取る）,
 *         groupStats（[{gi, n, tot}]。glay 単位の線の集計。
 *         aggregateGroupStatsByGlay（下）が regroup の groupStats を glay 別に
 *         合算した物。n＝線の本数、tot＝長さ（m）。無ければ線の本数は0）,
 *         texts（[{t, x, y, g?}]。g＝glay 番号。legacy.js の glayDiag.texts
 *         （OFFグループの文字だけ）が g を持つ。res.texts（表示ONの文字）は
 *         g が無く、グループ別の文字数には入らない）,
 *         counts（{gi: 件数}。OFFグループの文字の正確な件数。texts が4000件で
 *         切れていても件数だけは正確。無ければ texts の件数を使う）,
 *         geomCounts（{gi: 件数}。OFFグループの図形（sen・enko）の件数。
 *         legacy.js の glayDiag.geom。無ければ0）,
 *         diagnostics（[string]。legacy.js の out.diag。空なら何も出さない） }
 * 出力：{ offGroups: [{ gi, layer, textCount（g が無い時は null）, segCount, segLen,
 *                        geomCount（図形の件数。groupStats では取れない OFFグループの線の代わり）,
 *                        roomNames（表示用に最大8件）, roomNameCount,
 *                        tableLabel（'収納量表' または null）, tableHints（最大3件）,
 *                        furnNames（表示用に最大8件）, furnCount }],
 *         diagnostics: [...], notes: [] }
 *   offGroups は内容のある OFF グループだけ（文字も線も無い物は出さない）。
 *   DXF など groups が無い時は offGroups は空。 */

const num = (v, dflt = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : dflt);

/* 部屋名らしい文字：ROOMISH_RE（frame.js）に 部$・ルーム$ を足した物。
 * 倉庫は注記付き（「倉庫（経理）」）のため含むだけで見る。課$・室$ などは末尾で見る */
const ROOM_NAME_RE = /室$|部$|課$|トイレ$|WC$|ＷＣ$|廊下$|ホール$|ロビー$|玄関$|階段$|倉庫|物入|厨房|食堂|事務|受付|更衣|浴$|洗面|脱衣|機械$|スペース$|ブース$|店舗|売場|居間|台所|和室|洋室|LDK$|ＬＤＫ$|キッチン|リビング|ルーム$/;
/* 物の名前で終わる文字：家具・機器そのものの名前であって部屋名ではない。
 * 「土木倉庫ロッカー」はここで落とす。「女子ロッカールーム」はルームで終わるので残る */
const FURN_END_RE = /ロッカー$|ハンガー$|書棚$|本棚$|ボード$|パネル$|テーブル$|ダストボックス$|TEL台$|電話台$|コピー機$|複合機$|下駄箱$|靴箱$|傘立$|自販機$|自動販売機$/;
/* 表らしい文字：収納量・一覧・集計・合計のいずれかを含む物 */
const TABLE_RE = /収納量|一覧|集計|合計/;
/* 家具らしい文字：物の言葉を含む物（数えるだけ。家具の判定には使わない） */
const FURN_RE = /ハンガー|書棚|本棚|ロッカー|TEL台|電話台|コピー|複合機|傘立|下駄箱|靴箱|自販機|ダスト|パネル|テーブル|ボード|デスク|ソファ|ベッド|椅子|机/;

const norm = s => String(s ?? '').normalize('NFKC').trim();

/* regroup の groupStats（RG.groups＝レイヤ単位）を glay 単位に合算する。
 * RG.groups の layer は「G-L 名」（G＝glay、L＝レイヤの16進）。G で合算する。
 * 帰属できない物（layer が「G-L 名」でない物）は落とす。gi は glay 番号 */
export function aggregateGroupStatsByGlay(groups, stats) {
  const gs = Array.isArray(groups) ? groups : [];
  const ss = Array.isArray(stats) ? stats : [];
  const byGlay = new Map();
  ss.forEach(s => {
    if (!s || typeof s.gi !== 'number') return;
    const g = gs[s.gi];
    const layer = (g && typeof g.layer === 'string') ? g.layer : '';
    const m = layer.match(/^([0-9A-Fa-f]+)-/);
    if (!m) return;
    const glay = parseInt(m[1], 16);
    const a = byGlay.get(glay) || { gi: glay, n: 0, tot: 0 };
    a.n += num(s.n);
    a.tot += num(s.tot);
    byGlay.set(glay, a);
  });
  return [...byGlay.values()].sort((a, b) => a.gi - b.gi);
}

const isRoomName = t => {
  const n = norm(t);
  if (!n || n.length > 16) return false;
  if (FURN_END_RE.test(n)) return false;
  return ROOM_NAME_RE.test(n);
};

export function buildGroupDiag(input = {}) {
  const inp = (input && typeof input === 'object') ? input : {};
  const notes = [];
  const diagnostics = (Array.isArray(inp.diagnostics) ? inp.diagnostics : [])
    .map(d => String(d ?? '').trim()).filter(Boolean);
  const groups = Array.isArray(inp.groups) ? inp.groups : [];
  const stats = Array.isArray(inp.groupStats) ? inp.groupStats : [];
  const texts = Array.isArray(inp.texts) ? inp.texts : [];
  /* OFFグループの文字の正確な件数（texts が4000件で切れていても件数だけは正確）。
   * 無ければ texts の件数を使う。部屋名の判定は texts（切れた分は除く）で行う */
  const counts = (inp.counts && typeof inp.counts === 'object' && !Array.isArray(inp.counts)) ? inp.counts : null;
  /* OFFグループの図形の件数（sen・enko）。groupStats では OFFグループの線が
   * 取れない（RG.segs に入らない）ため、legacy.js の jwwRead 取り出しで数えた物を使う */
  const geomCounts = (inp.geomCounts && typeof inp.geomCounts === 'object' && !Array.isArray(inp.geomCounts)) ? inp.geomCounts : null;
  if (!groups.length && !stats.length) notes.push('グループの情報が取れませんでした（OFFグループの有無は分かりません）');

  /* グループ別の文字数：texts の g（グループ番号）で数える。g が無い文字は
   * どのグループにも数えない（DXFのつなぎ済み文字など）。g が1件も無ければ
   * 文字数は数えられない（注記に残す） */
  const textByGroup = new Map();
  let hasG = false;
  texts.forEach(t => {
    if (!t || typeof t.t !== 'string') return;
    const g = (typeof t.g === 'number' && Number.isFinite(t.g)) ? t.g : -1;
    if (g < 0) return;
    hasG = true;
    const a = textByGroup.get(g) || [];
    a.push(t.t);
    textByGroup.set(g, a);
  });

  /* 線の本数・長さは groupStats（reader2/lines.js）から。gi で groups と突き合わせる */
  const statByGi = new Map();
  stats.forEach(s => { if (s && typeof s.gi === 'number') statByGi.set(s.gi, s); });

  const offGroups = [];
  groups.forEach((g, gi) => {
    if (!g || g.on !== false) return;
    const st = statByGi.get(gi);
    const segCount = st ? num(st.n) : 0;
    const segLen = st ? num(st.tot) : 0;
    /* OFFグループの図形の件数（groupStats では取れないため jwwRead 取り出しから） */
    const geomCount = (geomCounts && typeof geomCounts[gi] === 'number') ? geomCounts[gi] : 0;
    const gTexts = textByGroup.get(gi) || [];
    /* 文字が0件の時は textCount=0 が確定。文字はあるのにグループ番号が無い時だけ
     * null（分からない）。空の texts で null にしないこと。
     * counts（正確な件数）があればそちらを優先（texts が4000件で切れた時用） */
    const textCount = (hasG || texts.length === 0)
      ? ((counts && typeof counts[gi] === 'number') ? counts[gi] : gTexts.length)
      : null;
    /* 内容が無い OFF グループ（文字も線も図形も無し）は出さない */
    if (textCount !== null && textCount === 0 && segCount === 0 && geomCount === 0) return;
    if (textCount === null && segCount === 0 && geomCount === 0) return;
    /* 部屋名らしい文字（重複なし。表示用に最大8件） */
    const roomSeen = new Set(), roomNames = [];
    gTexts.forEach(t => { const n = norm(t); if (n && isRoomName(n) && !roomSeen.has(n)) { roomSeen.add(n); if (roomNames.length < 8) roomNames.push(n); } });
    /* 表らしい文字（重複なし。表示用に最大3件） */
    const tableSeen = new Set(), tableHints = [];
    gTexts.forEach(t => { const n = norm(t); if (n && TABLE_RE.test(n) && !tableSeen.has(n)) { tableSeen.add(n); if (tableHints.length < 3) tableHints.push(n); } });
    const tableLabel = tableHints.some(h => h.includes('収納量')) ? '収納量表' : null;
    /* 家具らしい文字（重複なし。表示用に最大8件）。部屋名と判定した文字は
     * 除く（「女子ロッカールーム」は部屋名であって家具の文字ではない）。
     * 16文字以内の物だけ（注記文は家具の名前ではない） */
    const furnSeen = new Set(), furnNames = [];
    gTexts.forEach(t => { const n = norm(t); if (n && n.length <= 16 && !roomSeen.has(n) && FURN_RE.test(n) && !furnSeen.has(n)) { furnSeen.add(n); if (furnNames.length < 8) furnNames.push(n); } });
    offGroups.push({
      gi,
      layer: typeof g.layer === 'string' ? g.layer : '',
      textCount, segCount, segLen: Math.round(segLen * 100) / 100, geomCount,
      roomNames, roomNameCount: roomSeen.size,
      tableLabel, tableHints,
      furnNames, furnCount: furnSeen.size,
    });
  });

  /* 文字のグループが取れない注記は、textCount が null の OFFグループがある時だけ
   * 残す。健康な図面（OFFグループ無し）では出さない */
  if (offGroups.some(o => o.textCount === null)) notes.push('文字のグループが取れないため、グループ別の文字数は数えていません');

  return { offGroups, diagnostics, notes };
}
