/* vectorScan — 形の一致で器具を数える答え合わせ（sw.107・pdf2takeoff発想の切り出し）。
 * pdf2takeoff の vectorScan（クリック下のパス群をテンプレートに、シャンファー距離で
 * 同形を判定。回転・反転に不変。サイズ帯で絞る。ブロック名では数えず、展開後の
 * 形状で数える）の考え方を、KAKUの線と器具に合う形で独自コードで書いたもの。
 * pdf2takeoff のコードは読まない・コピーしない・実行しない・インストールしない
 * （TRIAL_2026-12-12.md §11.3 の実測だけを比べの基準にする）。
 *
 * 測り方（試用の実測から決めた物）：
 *   1) 種はKAKUの器具（d.fixtures の各件）。種の輪郭は、箱の近くの線（中点が
 *      箱＋0.16m の中）から、端点の近さ（45mm）でつないだ集まりのうち、箱を
 *      85%以上覆う物（tier1）・箱の中で支配的な物（tier2）を抜く（js/fixshape.js
 *      の pickComponent と同じ考え方・簡易版）。呼ぶ側が fixshape の
 *      outlineFor を渡す時はそれを第一に使い（tier3 の箱を広げての再試行まで
 *      含むため、便所ブースの中の便器のように内部の取り出しだけでは抜けない
 *      物も測れる。辞書の特徴と同じ集まりになる）、outlineFor が null の時
 *      だけ内部の取り出しに落ちる。どちらも抜けない時は、箱の中点の線を
 *      そのまま輪郭にする（box-clipped。ブースの中の便器のように、箱の周りの
 *      壁の線が混ざって集まりが受理されない物の最後の頼り。壁の断片が混ざる
 *      ため、辞書の突き合わせとシャンファー距離でふるい落とす）。
 *      輪郭が抜けない種は測れない（noOutline。輪郭の無い箱の物は数え直さない）。
 *   2) 候補の場所は、器具の箱と家具クラスタの箱（js/furndetect.js が切り出した
 *      形の集まりの箱）。図面全体の線を大域の連結成分にすると、器具の輪郭が壁の
 *      ネットワークに呑まれて箱が巨大になる（sample3のカウンターF31は1371本の
 *      成分に呑まれた。実測）ため、大域の成分は候補にしない。候補の場所の線も
 *      1) と同じプールで抜く（箱が場所のヒントで、形はその場所の線で決める）。
 *   3) サイズ帯：候補の輪郭の箱が、種の輪郭の箱の各辺の 0.8〜1.25倍（回転可。
 *      試用：sample4のカウンターF3 500×1200 に対し 485×1228＝0.97／1.02倍・
 *      1012×550＝回転して1.10／0.84倍が入る）・アスペクト比 0.7〜1.43倍の時だけ
 *      形を比べる。ぴったり同じ寸法だけでは数えない（寸法の帯の許容）。
 *   4) 形の比べ：輪郭を20mm刻みで点にし、候補を種の箱に合わせて拡縮してから、
 *      対称シャンファー距離（両方向の平均。種の長辺で割った比）を、回転
 *      0/90/180/270°×反転の8通りで測り、一番小さい物を取る。内側の線（ボウルの
 *      楕円・水栓など）も点に含めるため、ただの四角は内側の点が遠くなって落ちる。
 *      形の比べは、辞書の種類が種と同じ候補だけに掛ける（辞書の突き合わせが
 *      安く、形の比べが高いため。両方通ることが判定で、順番は結果を変えない）。
 *      検証（opts.debug）の時だけ、辞書で落ちた候補のシャンファー距離も測って
 *      記録する（しきい値の調整のため）。
 *   5) 辞書との突き合わせ：候補の形の特徴（箱の寸法・弧率・閉じ具合・内側の
 *      閉曲線・分割線）を classify（呼ぶ側が js/symdict.js の
 *      classifyFixtureShape／classifyBox で作る関数）に渡し、判定が hit
 *      （スコア0.90以上・2位との差0.05以上＝SYM_THRESHOLD＋接戦ルール）で、
 *      種類が種と同じ（カテゴリ→器具の種類の対応で比べる）物だけを通す。
 *      合わない物・接戦の物は通さない（要確認に回す）。
 *   6) 文脈の絞り込み（拾い漏れの候補＝KAKUが数えていない場所の物だけに掛ける。
 *      種その物の確認には掛けない。KAKUが数えた物を文脈で落とす理由が無いため）：
 *      - 表・表題欄の中の候補は落とす（excludeBoxes。仕上表のセルは形だけでは
 *        器具と同じになるため）。
 *      - 部屋の種類：候補の中心を含む最小の面の部屋名が、種の種類の部屋の
 *        言葉（ROOM_WORDS）に1つも当たらなければ落とす。部屋名が無ければ落とさない
 *        （分からない物は落とさない）。部屋名が無い面・面の外も落とさない。
 *      - 格子のセル：辺を共有して接する隣の箱が3つ以上ある候補は、表の格子や
 *        繰り返しの列のセルと見て落とす（js/symdict.js の bareClusterFlags と
 *        同じ「辺の共有」の考え方。隙間0.02m以内・重なりが短い方の辺の8割以上）。
 *      - 近くの文字は絞り込みには使わず、ヒットに添える証拠だけにする（寸法文字が
 *        近くにあることが多く、文字の不一致で本物を落とすおそれがあるため）。
 *   7) 同じ物の2回数え：中心が 0.1m 以内のヒットは1つにまとめる（一番シャンファー
 *      距離の小さい物を残す。試用：sample3の机F0で6.8pt離れた2件が同じ机の
 *      疑いだったため）。
 *
 * 判定（第二の意見だけ。KAKUの器具の検出・数えを置き換えない。見積の数量には使わない）：
 *   - confirmed：種の箱その物が、サイズ帯・形・辞書を全部通った（種の形の裏付けがある）。
 *   - supported：種の箱その物は辞書で確定しなかったが、形の裏付けがある（種の形が
 *     辞書で種類が確かめられた別の場所にもある、または種その物の辞書が接戦で同じ
 *     種類。接戦は「確かでない」だけで「違う」ではないため、疑いにしない）。
 *   - suspect（数えすぎの疑い）：種の形の一致が1つも無く辞書も種類を確かめられない、
 *     または種その物の辞書が別の種類で確定した（形と種類が食い違う）。
 *     勝手に直さない・要確認に出す。
 *   - missed（拾い漏れの候補）：種の形に当たるのに、中心 0.1m 以内に器具が無い
 *     場所（KAKUが器具として拾っていない物。要確認に出す。種をまたいで同じ場所は
 *     1つにまとめる）。
 *   - unmeasured：輪郭が抜けない種（noOutline）・種類が決まらない種（noKind＝
 *     種類が other／unknown で辞書の種類も無い物）。測れなかっただけで、疑いではない。
 *
 * 返すのは表示・報告だけの集計で、区画・器具・部屋・見積の数字には一切使わない。
 * 食い違いは要確認に出すだけで、勝手に直さない（自動補正はしない）。
 *
 * measureVectorScan({ segs, seeds, clusters, texts, faces, excludeBoxes, classify, featuresFor, outlineFor, typeOf }, opts)
 *   segs   図面の線 [[x1,y1,x2,y2],...]（m）。plan.segs を渡すこと
 *   seeds  KAKUの器具 [{ box:[x0,y0,x1,y1], type, category, index }]
 *          type は器具の表示の種類（typefix の shown。'counter' 等）。
 *          表示の種類が 'other'／'unknown' で辞書の種類がある時は、その辞書の
 *          種類を category に入れる（'机・デスク' 等）。それ以外の時は category
 *          は空でよい。種類のキーは category があればそれ、無ければ type。
 *          形の特徴は、候補の輪郭からその場で測る（種の保存してある特徴は
 *          使わない）。index は器具の並びの添字（無ければ並び順）
 *   clusters 家具クラスタ [{ b:[x0,y0,x1,y1], ... }]（候補の場所のヒント。d.furn）
 *   texts  つないだ文字 [{ t, x, y }]（近くの文字の証拠用。無ければ空）
 *   faces  部屋の面 [{ poly:[[x,y],...], name }]（部屋の種類の絞り込み用。無ければ空）
 *   excludeBoxes 表・表題欄の箱 [[x0,y0,x1,y1],...]（無ければ空）
 *   classify (box, feat, src, hintBox) => { verdict, category, score, secondScore } | null
 *          呼ぶ側が symdict で作る関数。box は輪郭の箱、feat は輪郭の形の特徴、
 *          src は候補の輪郭の出どころ（'fixshape'／'pool'／'clipped'。
 *          box-clipped の輪郭は壁の断片が混ざるため、形の特徴の辞書は当てに
 *          ならず、寸法だけの辞書で確かめるのがよい）、hintBox は候補の場所の
 *          ヒントの箱（器具の箱その物。寸法だけの辞書はこちらの箱で確かめる）。
 *          無ければ辞書の突き合わせをしない（notes に書く）
 *   featuresFor (box) => feat | null（js/fixshape.js の createShapeIndex の物。
 *          無ければ内部の取り出しで特徴を測る）
 *   outlineFor (box) => [[x0,y0,x1,y1],...] | null（js/fixshape.js の
 *          createShapeIndex の outlineFor。ある時は箱の輪郭はこれを第一に使い、
 *          null の時だけ内部の取り出しに落ちる。無ければ内部の取り出しだけ）
 *   typeOf (category) => 器具の種類（js/review.js の CATEGORY_TYPE。無ければそのまま比べる）
 *   opts.debug true の時、種ごとに帯に入った候補の行（candRows）を付ける（検証用）
 *   戻り値 null … 線が無い・種が無い時
 *   戻り値 { seeds:[{ index, type, key, sizeMm, templateSegs, templateBox,
 *             hits:[{ box, centre, sizeMm, chamfer, transform, dictCategory, dictScore,
 *                     room, textHit, isFixture, fixtureIndex, missed }],
 *             hitCount, missedCount, confirmed, supported, supportedWhy,
 *             suspect, suspectWhy, selfDict, unmeasured, unmeasuredWhy }],
 *             missedAll:[{ centre, box, sizeMm, chamfer, dictCategory, dictScore,
 *                     room, textHit, seed, key, seeds, keys }],
 *             counts:{ seeds, withTemplate, noOutline, noKind, hints, candidates,
 *               band, chamferOk, dictOk, missed, confirmed, supported, suspects,
 *               merged, dictReject, roomReject, tableReject, gridReject },
 *             notes:[], ms, timings:{ outline, feat, classify, match, context } }
 * vectorScanFor(d)
 *   図面の覚え書きから形の一致の答え合わせを用意する。読み込みの時に付けた
 *   d.vectorScan があればそれを返し、無ければ null（作り直さない。古い保存では
 *   付かない。magicFillFor と同じ扱い）。 */

const TOL = 0.045;        /* 端点のつながり（m、fixshape・furndetect と同じ） */
const CELL = 0.05;        /* 端点グリッドの一辺（m） */
const MCELL = 0.25;       /* 中点グリッドの一辺（m） */
const SHORT_SEG = 0.08;   /* これより短い線は「曲線の近似」と見る長さ（m） */
const POOL_EXPAND = 0.16; /* 輪郭を抜く時の箱の余白（m、fixshape と同じ） */
const CORE_EXPAND = 0.10; /* つながりを調べる線を集める範囲の広げ量（m、fixshape と同じ） */
const SPILL1 = 0.06;      /* tier1: 集まりの外形が箱からはみ出してよい量（m） */
const SPILL2 = 0.03;      /* tier2: 同上 */
const COVER1 = 0.85;      /* tier1: 集まりの外形が箱を覆う割合（幅・高さとも） */
const DOM_SHARE = 0.60;   /* tier2: 本体の集まりが箱の中の線に占める割合 */
const DOM_RATIO = 0.40;   /* tier2: 2番目の集まりが本体のこの割合以下 */
const MIN_SEGS = 3;       /* 集まりと見る最小の線数 */
const MIN_LEN = 0.8;      /* 集まりの線の長さ合計の下限（m） */
const BAND_LO = 0.8;      /* サイズ帯：各辺の比の下限 */
const BAND_HI = 1.25;     /* サイズ帯：各辺の比の上限 */
const ASP_LO = 0.7;       /* アスペクト比の比の下限 */
const ASP_HI = 1.43;      /* アスペクト比の比の上限 */
const CHAMFER_MAX = 0.08; /* 形の一致と見るシャンファー距離の上限（種の長辺に対する比） */
const SAMPLE_STEP = 0.02; /* 輪郭を点にする刻み（m） */
const GRID_CELL = 0.05;   /* シャンファーの最近傍グリッドの一辺（m） */
const GRID_RINGS = 4;     /* 最近傍を探す輪の数（4輪＝0.2m まで。見つからなければ上限値にする） */
const GRID_CAP = 0.25;    /* 最近傍が見つからない点の距離の上限値（m） */
const DEDUP_DIST = 0.1;   /* 同じ物と見る中心の距離（m） */
const LABEL_MARGIN = 0.5; /* 近くの文字を探す余白（m、symdict の LABEL_MARGIN と同じ） */
const EDGE_GAP = 0.02;    /* 辺が接していると見る隙間の上限（m、bareClusterFlags と同じ） */
const EDGE_OVL = 0.8;     /* 辺の重なりが短い方の辺のこの割合以上で「共有」 */
const GRID_MIN_NEIGHBORS = 3; /* 格子のセルと見る、辺を共有する隣の箱の数 */

/* 種の種類ごとの、部屋の名前の言葉（部屋の種類の絞り込み用）。部屋名に1つでも
 * 当たれば通す。種類がここに無い時は部屋の絞り込みをしない */
const ROOM_WORDS = {
  counter: ['トイレ', '洗面', '手洗', 'WC', '便所', '化粧', '給湯', 'キッチン', '台所', '流し', '水回', '洗濯'],
  sink: ['トイレ', '洗面', '手洗', '給湯', 'キッチン', '台所', '流し'],
  toilet: ['トイレ', 'WC', '便所'],
  urinal: ['トイレ', 'WC', '便所', '男子'],
  bath: ['浴室', '風呂', '湯', 'バス'],
  kitchen: ['キッチン', '台所', '給湯'],
  slop: ['清掃', '掃除', '湯', '給湯', 'SK', '洗濯'],
  '机・デスク': ['事務', '事務所', '会議', '受付', '教室', '応接', '執務', 'オフィス', '作業', '控室', '休憩', '書庫', '図書'],
  '椅子': ['事務', '事務所', '会議', '受付', '教室', '応接', '食堂', '休憩', '待合', 'ロビー'],
  'ソファ': ['応接', '受付', '待合', 'ロビー', '休憩'],
  'ベッド': ['寝室', '仮眠', '宿直', '病室'],
  'ロッカー': ['更衣', 'ロッカー'],
  '収納（棚・キャビネット）': ['倉庫', '収納', '書庫', '物置'],
};

const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const boxOf = segs => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of segs) { x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]); }
  return [x0, y0, x1, y1];
};
const ctrOf = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const segLen = s => Math.hypot(s[2] - s[0], s[3] - s[1]);
const cellKey = (x, y, c) => Math.floor(x / c) + ':' + Math.floor(y / c);

/* 点が多角形の内側か（境界の上は外側） */
function pipPt(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/* 箱の中の線から、箱の輪郭の集まりを抜く（fixshape の pickComponent と同じ考え方・
 * 簡易版。tier1＝箱を85%以上覆い、はみ出し60mm以内。tier2＝箱の中で支配的で、
 * はみ出し30mm以内。tier3（箱を広げての再試行）は無い）。
 * 戻り値：{ segs, box, len, inLen } または null。segs は線の配列（[x1,y1,x2,y2]）。 */
function extractOutline(allSegs, midGrid, box) {
  const bx0 = Math.min(box[0], box[2]), bx1 = Math.max(box[0], box[2]);
  const by0 = Math.min(box[1], box[3]), by1 = Math.max(box[1], box[3]);
  if (!((bx1 - bx0) > 0.05) || !((by1 - by0) > 0.05)) return null;
  /* プール：中点が箱＋0.16m の中の線。つながりは箱＋0.10m の中の線で調べる */
  const poolIdx = [];
  {
    const gx0 = Math.floor((bx0 - POOL_EXPAND) / MCELL), gx1 = Math.floor((bx1 + POOL_EXPAND) / MCELL);
    const gy0 = Math.floor((by0 - POOL_EXPAND) / MCELL), gy1 = Math.floor((by1 + POOL_EXPAND) / MCELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      for (const i of midGrid.get(gx + ':' + gy) || []) {
        const s = allSegs[i], mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
        if (mx >= bx0 - POOL_EXPAND && mx <= bx1 + POOL_EXPAND && my >= by0 - POOL_EXPAND && my <= by1 + POOL_EXPAND) poolIdx.push(i);
      }
    }
  }
  if (poolIdx.length < MIN_SEGS) return null;
  const coreIdx = poolIdx.filter(i => {
    const s = allSegs[i], mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
    return mx >= bx0 - CORE_EXPAND && mx <= bx1 + CORE_EXPAND && my >= by0 - CORE_EXPAND && my <= by1 + CORE_EXPAND;
  });
  if (coreIdx.length < MIN_SEGS) return null;
  /* 端点の近さでつなぐ（union-find） */
  const pos = new Map(coreIdx.map((v, j) => [v, j]));
  const par = new Int32Array(coreIdx.length);
  for (let j = 0; j < coreIdx.length; j++) par[j] = j;
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  {
    const grid = new Map();
    coreIdx.forEach((si, j) => {
      const s = allSegs[si];
      [[s[0], s[1]], [s[2], s[3]]].forEach(([x, y]) => {
        const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          for (const o of grid.get(gx + ':' + gy) || []) {
            const dx = o.x - x, dy = o.y - y;
            if (dx * dx + dy * dy <= TOL * TOL) { const a = find(j), b = find(o.j); if (a !== b) par[a] = b; }
          }
        }
        const k = cellKey(x, y, CELL);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push({ x, y, j });
      });
    });
  }
  /* 集まりごとに外形と長さを出す。inLen は「中点が箱＋20mm の中」の線だけの長さ */
  const comps = new Map();
  let totalInLen = 0;
  coreIdx.forEach((si, j) => {
    const s = allSegs[si], mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
    const inside = mx >= bx0 - 0.02 && mx <= bx1 + 0.02 && my >= by0 - 0.02 && my <= by1 + 0.02;
    if (inside) totalInLen += segLen(s);
    const r = find(j);
    let c = comps.get(r);
    if (!c) { c = { idxs: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, len: 0, inLen: 0 }; comps.set(r, c); }
    c.idxs.push(si);
    c.x0 = Math.min(c.x0, s[0], s[2]); c.x1 = Math.max(c.x1, s[0], s[2]);
    c.y0 = Math.min(c.y0, s[1], s[3]); c.y1 = Math.max(c.y1, s[1], s[3]);
    c.len += segLen(s);
    if (inside) c.inLen += segLen(s);
  });
  if (!(totalInLen > 0)) return null;
  const rw = bx1 - bx0, rh = by1 - by0;
  const spill = c => Math.max(bx0 - c.x0, c.x1 - bx1, by0 - c.y0, c.y1 - by1);
  const sorted = [...comps.values()].filter(c => c.idxs.length >= MIN_SEGS && c.len >= MIN_LEN).sort((a, b) => b.inLen - a.inLen);
  const toOut = c => ({ segs: c.idxs.map(i => allSegs[i].slice()), idxs: c.idxs.slice(), box: [c.x0, c.y0, c.x1, c.y1], len: c.len, inLen: c.inLen, poolIdx });
  for (const c of sorted) {
    const cw = c.x1 - c.x0, ch = c.y1 - c.y0;
    if (spill(c) <= SPILL1 && cw >= rw * COVER1 && ch >= rh * COVER1) return toOut(c);
  }
  if (sorted.length) {
    const c = sorted[0];
    const second = sorted.length > 1 ? sorted[1].inLen : 0;
    if (spill(c) <= SPILL2 && c.inLen >= totalInLen * DOM_SHARE && second <= c.inLen * DOM_RATIO) return toOut(c);
  }
  return null;
}

/* 輪郭の線から形の特徴を測る（fixshape の featuresFor と同じ定義。featuresFor が
 * 無い時に使う内部の取り出し。tankBand は測れないので null）。
 * 戻り値：{ short, long, arcShare, closed, innerClosed, innerShapes, dividers, tankBand, n } */
function outlineFeatures(out, allSegs, midGrid) {
  const segs = out.segs;
  const [x0, y0, x1, y1] = out.box;
  let len = 0, shortLen = 0;
  for (const s of segs) { const L = segLen(s); len += L; if (L < SHORT_SEG) shortLen += L; }
  /* 端点のつながり（プールの中で数える。fixshape と同じ。輪郭の線の所属は
   * 添字で見る。segs は slice のコピーのため参照比較はできない） */
  const paired = new Set();
  {
    const grid = new Map();
    for (const i of out.poolIdx) {
      const s = allSegs[i];
      [[s[0], s[1], 0], [s[2], s[3], 1]].forEach(([x, y, e]) => {
        const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          for (const o of grid.get(gx + ':' + gy) || []) {
            const dx = o.x - x, dy = o.y - y;
            if (dx * dx + dy * dy <= TOL * TOL) { paired.add(i * 2 + e); paired.add(o.seg * 2 + o.e); }
          }
        }
        const k = cellKey(x, y, CELL);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push({ x, y, seg: i, e });
      });
    }
  }
  let pairedN = 0;
  const outSet = new Set(out.idxs || []);
  for (const i of outSet) { if (paired.has(i * 2)) pairedN++; if (paired.has(i * 2 + 1)) pairedN++; }
  const pairRatio = outSet.size ? pairedN / (outSet.size * 2) : 0;
  /* 内側の線（分割線）：輪郭の外形の中にすっぽり入る、輪郭以外の線を数える */
  const inset = 0.02;
  let dividers = 0;
  {
    const gx0 = Math.floor(x0 / MCELL), gx1 = Math.floor(x1 / MCELL), gy0 = Math.floor(y0 / MCELL), gy1 = Math.floor(y1 / MCELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      for (const i of midGrid.get(gx + ':' + gy) || []) {
        if (outSet.has(i)) continue;
        const s = allSegs[i];
        if (s[0] > x0 + inset && s[0] < x1 - inset && s[2] > x0 + inset && s[2] < x1 - inset &&
            s[1] > y0 + inset && s[1] < y1 - inset && s[3] > y0 + inset && s[3] < y1 - inset) dividers++;
      }
    }
  }
  /* 内側の閉曲線（ボウルの楕円など）。fixshape の closedInnerShapes と同じ決め方
   * （6本以上・端点のつながり割合 0.9 以上・両辺 80mm 以上） */
  const innerShapes = (() => {
    const M = 0.045;
    const inner = out.poolIdx.filter(i => {
      const s = allSegs[i];
      return s[0] >= x0 + M && s[0] <= x1 - M && s[2] >= x0 + M && s[2] <= x1 - M &&
             s[1] >= y0 + M && s[1] <= y1 - M && s[3] >= y0 + M && s[3] <= y1 - M;
    });
    if (inner.length < 6) return [];
    const par2 = new Int32Array(inner.length);
    for (let j = 0; j < inner.length; j++) par2[j] = j;
    const find2 = a => { while (par2[a] !== a) { par2[a] = par2[par2[a]]; a = par2[a]; } return a; };
    const pairedIn = new Set();
    const grid = new Map();
    inner.forEach((segIdx, j) => {
      const s = allSegs[segIdx];
      [[s[0], s[1], 0], [s[2], s[3], 1]].forEach(([x, y, e]) => {
        const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          for (const o of grid.get(gx + ':' + gy) || []) {
            const dx = o.x - x, dy = o.y - y;
            if (dx * dx + dy * dy <= TOL * TOL) {
              const ra = find2(j), rb = find2(o.j); if (ra !== rb) par2[ra] = rb;
              pairedIn.add(j * 2 + e); pairedIn.add(o.j * 2 + o.e);
            }
          }
        }
        const k = cellKey(x, y, CELL);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push({ x, y, j, e });
      });
    });
    const subs = new Map();
    inner.forEach((segIdx, j) => { const r = find2(j); if (!subs.has(r)) subs.set(r, []); subs.get(r).push(j); });
    const shapes = [];
    for (const js of subs.values()) {
      if (js.length < 6) continue;
      let pr = 0, sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity, sl = 0, tl = 0;
      for (const j of js) {
        if (pairedIn.has(j * 2)) pr++;
        if (pairedIn.has(j * 2 + 1)) pr++;
        const s = allSegs[inner[j]];
        sx0 = Math.min(sx0, s[0], s[2]); sx1 = Math.max(sx1, s[0], s[2]);
        sy0 = Math.min(sy0, s[1], s[3]); sy1 = Math.max(sy1, s[1], s[3]);
        const L = segLen(s); tl += L; if (L < SHORT_SEG) sl += L;
      }
      if (pr / (js.length * 2) < 0.9) continue;
      const w2 = sx1 - sx0, h2 = sy1 - sy0;
      if (w2 >= 0.08 && h2 >= 0.08) shapes.push({
        short: Math.round(Math.min(w2, h2) * 1000), long: Math.round(Math.max(w2, h2) * 1000),
        arcShare: tl > 0 ? Math.round(sl / tl * 100) / 100 : 0, n: js.length,
      });
    }
    shapes.sort((a, b) => (b.short * b.long) - (a.short * a.long));
    return shapes;
  })();
  const w = x1 - x0, h = y1 - y0;
  return {
    short: Math.round(Math.min(w, h) * 1000), long: Math.round(Math.max(w, h) * 1000),
    arcShare: len > 0 ? Math.round(Math.min(1, shortLen / len) * 100) / 100 : 0,
    closed: pairRatio >= 0.75,
    innerClosed: innerShapes.length > 0,
    innerShapes,
    dividers: Math.min(99, dividers),
    tankBand: null,
    n: segs.length,
  };
}

/* 線を点列に刻む（刻み 20mm）。戻り値：中心を原点にした [x, y]（m）の配列 */
function samplePts(segs, cx, cy, step = SAMPLE_STEP) {
  const pts = [];
  for (const s of segs) {
    const L = segLen(s);
    const n = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i <= n; i++) pts.push([s[0] + (s[2] - s[0]) * i / n - cx, s[1] + (s[3] - s[1]) * i / n - cy]);
  }
  return pts;
}
/* 対称シャンファー距離（両方向の平均。m）。b の点は 5cm の格子に入れ、最近傍を
 * 輪を広げて探す（4輪＝0.2m まで。見つからなければ上限値 0.25m にする）。
 * 格子は平らな配列（文字列のキーを使わない）で、limit を渡すと、途中の平均が
 * limit を超えた時点で打ち切る（残りの点の距離は 0 以上なので、最終の平均は
 * 途中の平均を下回らない。打ち切った時の戻り値は limit より大きい下限値）。
 * limit が Infinity の時は正確な値を返す（検証用） */
function chamfer(a, b, limit = Infinity) {
  if (!a.length || !b.length) return Infinity;
  const build = pts => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const gx0 = Math.floor(x0 / GRID_CELL), gy0 = Math.floor(y0 / GRID_CELL);
    const cols = Math.floor(x1 / GRID_CELL) - gx0 + 1, rows = Math.floor(y1 / GRID_CELL) - gy0 + 1;
    const cells = new Array(cols * rows);
    for (const p of pts) {
      const ix = (Math.floor(p[1] / GRID_CELL) - gy0) * cols + (Math.floor(p[0] / GRID_CELL) - gx0);
      (cells[ix] || (cells[ix] = [])).push(p);
    }
    return { cells, cols, rows, gx0, gy0 };
  };
  const nearest = (g, p) => {
    const gx = Math.floor(p[0] / GRID_CELL) - g.gx0, gy = Math.floor(p[1] / GRID_CELL) - g.gy0;
    for (let ring = 0; ring <= GRID_RINGS; ring++) {
      let best = Infinity;
      for (let ax = gx - ring; ax <= gx + ring; ax++) {
        if (ax < 0 || ax >= g.cols) continue;
        for (let ay = gy - ring; ay <= gy + ring; ay++) {
          if (ay < 0 || ay >= g.rows) continue;
          if (Math.max(Math.abs(ax - gx), Math.abs(ay - gy)) !== ring) continue;
          const cell = g.cells[ay * g.cols + ax];
          if (!cell) continue;
          for (const q of cell) {
            const dx = p[0] - q[0], dy = p[1] - q[1];
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < best) best = d;
          }
        }
      }
      if (Number.isFinite(best)) return best;
    }
    return GRID_CAP;
  };
  const gb = build(b);
  let s1 = 0;
  for (const p of a) {
    s1 += nearest(gb, p);
    /* 打ち切りは「最終の平均（両方向の平均）が limit を超える」ことが確かな時だけ。
     * 方向1の途中の平均は最終の平均の下限ではない（方向2が引き下げるため）。
     * 最終の平均は方向1の平均の半分以上なので、方向1の途中の平均が 2×limit を
     * 超えた時だけ打ち切る（戻り値は最終の平均の下限値＝途中の平均の半分） */
    if (s1 / a.length > 2 * limit) return s1 / a.length / 2;
  }
  const d1 = s1 / a.length;
  if (d1 / 2 > limit) return d1 / 2;
  const ga = build(a);
  let s2 = 0;
  for (const p of b) {
    s2 += nearest(ga, p);
    if ((d1 + s2 / b.length) / 2 > limit) return (d1 + s2 / b.length) / 2;
  }
  return (d1 + s2 / b.length) / 2;
}
/* 形の比べ（回転・反転に不変）。tplPts は種の点列（種の輪郭の中心が原点）。
 * candPts は候補の点列（候補の輪郭の中心が原点）。candBox・seedBox は輪郭の箱。
 * 候補を種の箱に合わせて拡縮（回転 90/270°の時は幅・高さを入れ替え）してから、
 * テンプレートを 8通り（回転×反転）に動かして一番小さい対称シャンファー距離を返す。
 * exact が偽の時は、しきい値（CHAMFER_MAX×種の長辺）と今までの最小値で打ち切る
 * （それ以上は判定に要らないため。exact の時は正確な値を返す＝検証用）。
 * 最小値がほぼ 0 になったら残りの変換は試さない（同じ形が見つかったため）。
 * 戻り値：{ d（m）, ratio（種の長辺に対する比）, transform } */
function matchShape(tplPts, candPts, candBox, seedBox, exact = false) {
  const cw = candBox[2] - candBox[0], ch = candBox[3] - candBox[1];
  const sw = seedBox[2] - seedBox[0], sh = seedBox[3] - seedBox[1];
  const longSide = Math.max(sw, sh) || 1;
  const cap = CHAMFER_MAX * longSide;
  let best = { d: Infinity, ratio: Infinity, transform: '' };
  outer: for (const rot of [0, 90, 180, 270]) {
    const swap = rot === 90 || rot === 270;
    const sx = (swap ? sh : sw) / cw, sy = (swap ? sw : sh) / ch;
    const scaled = candPts.map(([x, y]) => [x * sx, y * sy]);
    const th = rot * Math.PI / 180, co = Math.cos(th), si = Math.sin(th);
    for (const flip of [false, true]) {
      const tp = tplPts.map(([x, y]) => {
        const px = flip ? -x : x, py = y;
        return [px * co - py * si, px * si + py * co];
      });
      const limit = exact ? Infinity : Math.min(best.d, cap);
      const d = chamfer(tp, scaled, limit);
      if (d < best.d) best = { d, ratio: d / longSide, transform: `${rot}${flip ? 'F' : ''}` };
      if (!exact && best.d < 0.005) break outer;
    }
  }
  return best;
}

/* サイズ帯：候補の輪郭の箱が種の輪郭の箱の各辺の 0.8〜1.25倍（回転可）・
 * アスペクト比 0.7〜1.43倍の時だけ通す */
function inBand(candBox, seedBox) {
  const cw = Math.abs(candBox[2] - candBox[0]), ch = Math.abs(candBox[3] - candBox[1]);
  const sw = Math.abs(seedBox[2] - seedBox[0]), sh = Math.abs(seedBox[3] - seedBox[1]);
  if (!(cw > 0) || !(ch > 0) || !(sw > 0) || !(sh > 0)) return false;
  const ok = (a, b) => a / b >= BAND_LO && a / b <= BAND_HI;
  if (!((ok(cw, sw) && ok(ch, sh)) || (ok(cw, sh) && ok(ch, sw)))) return false;
  const asp = (w, h) => Math.max(w, h) / Math.min(w, h);
  const r = asp(cw, ch) / asp(sw, sh);
  return r >= ASP_LO && r <= ASP_HI;
}

export function measureVectorScan(input = {}, opts = {}) {
  const t0 = Date.now();
  const tim = { outline: 0, feat: 0, classify: 0, match: 0, context: 0 };
  const notes = [];
  const segs = (Array.isArray(input.segs) ? input.segs : [])
    .filter(s => s && s.length >= 4 && (Math.abs(s[2] - s[0]) > 1e-9 || Math.abs(s[3] - s[1]) > 1e-9));
  const rawSeeds = Array.isArray(input.seeds) ? input.seeds : [];
  if (!segs.length || !rawSeeds.length) return null;
  const classify = typeof input.classify === 'function' ? input.classify : null;
  const featuresFor = typeof input.featuresFor === 'function' ? input.featuresFor : null;
  const outlineForIn = typeof input.outlineFor === 'function' ? input.outlineFor : null;
  const typeOf = typeof input.typeOf === 'function' ? input.typeOf : (c => c);
  if (!classify) notes.push('辞書の突き合わせをしなかった（classify が無いため。形だけの比べ）');
  const texts = (Array.isArray(input.texts) ? input.texts : [])
    .map(t => ({ t: String((t && (t.t ?? t.s)) || ''), x: Number((t && (t.x ?? (t.c && t.c[0]))) || 0), y: Number((t && (t.y ?? (t.c && t.c[1]))) || 0) }))
    .filter(t => t.t && Number.isFinite(t.x) && Number.isFinite(t.y));
  const faces = (Array.isArray(input.faces) ? input.faces : [])
    .map(f => ({ poly: (f && Array.isArray(f.poly)) ? f.poly.filter(p => Array.isArray(p) && p.length >= 2) : [], name: (f && (f.name || '')) || '' }))
    .filter(f => f.poly.length >= 3);
  const excludeBoxes = (Array.isArray(input.excludeBoxes) ? input.excludeBoxes : [])
    .filter(b => Array.isArray(b) && b.length >= 4 && b.every(Number.isFinite));

  /* 中点グリッド（輪郭の抜き出し用） */
  const midGrid = new Map();
  segs.forEach((s, i) => {
    const k = cellKey((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, MCELL);
    if (!midGrid.has(k)) midGrid.set(k, []);
    midGrid.get(k).push(i);
  });

  /* 種の正規化：種類のキー（辞書の種類があればそれ、無ければ器具の種類）と輪郭 */
  const seeds = rawSeeds.map((x, k) => {
    const raw = (x && (x.box || x.b)) || null;
    const b = (raw && Array.isArray(raw)) ? raw.slice(0, 4).map(Number) : null;
    const ok = b && b.every(Number.isFinite) && Math.abs(b[2] - b[0]) > 0.05 && Math.abs(b[3] - b[1]) > 0.05;
    const category = (x && x.category) || null;
    const type = (x && x.type) || null;
    const key = category || type || null;
    return {
      index: (x && Number.isInteger(x.index)) ? x.index : k,
      box: ok ? b : null, type, category, key,
      outline: null, templatePts: null, templateBox: null,
    };
  }).filter(s => s.box);
  if (!seeds.length) return null;
  const seedByCentre = seeds.map(s => ({ s, c: ctrOf(s.box) }));

  /* 候補の場所のヒント：器具の箱＋家具クラスタの箱（中心 0.05m 以内で重なる物は
   * 器具の方を残して1つにする） */
  const hints = [];
  const hintNear = (cx, cy) => hints.find(h => Math.hypot(h.c[0] - cx, h.c[1] - cy) < 0.05);
  seeds.forEach(s => {
    const c = ctrOf(s.box);
    if (!hintNear(c[0], c[1])) hints.push({ box: s.box.slice(), c, fixtureIndex: s.index });
  });
  (Array.isArray(input.clusters) ? input.clusters : []).forEach(cl => {
    const b = (cl && Array.isArray(cl.b)) ? cl.b.slice(0, 4).map(Number) : null;
    if (!b || !b.every(Number.isFinite) || !(Math.abs(b[2] - b[0]) > 0.05) || !(Math.abs(b[3] - b[1]) > 0.05)) return;
    const c = ctrOf(b);
    if (!hintNear(c[0], c[1])) hints.push({ box: b, c, fixtureIndex: null });
  });

  /* 部屋名：候補の中心を含む最小の面の名前 */
  const roomAt = (x, y) => {
    let best = null, bestA = Infinity;
    for (const f of faces) {
      if (!pipPt(x, y, f.poly)) continue;
      let a = 0;
      for (let k = 0, j = f.poly.length - 1; k < f.poly.length; j = k++) a += (f.poly[j][0] + f.poly[k][0]) * (f.poly[j][1] - f.poly[k][1]);
      a = Math.abs(a / 2);
      if (a < bestA) { bestA = a; best = f.name; }
    }
    return best || '';
  };
  /* 近くの文字：箱の縁から 0.5m 以内の文字（証拠用。絞り込みには使わない） */
  const nearTexts = box => {
    const [x0, y0, x1, y1] = [Math.min(box[0], box[2]) - LABEL_MARGIN, Math.min(box[1], box[3]) - LABEL_MARGIN, Math.max(box[0], box[2]) + LABEL_MARGIN, Math.max(box[1], box[3]) + LABEL_MARGIN];
    return texts.filter(t => t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1).map(t => t.t);
  };
  /* 格子のセル：辺を共有して接する隣のヒントの箱の数 */
  const edgeShared = (a, b) => {
    const ax0 = Math.min(a[0], a[2]), ax1 = Math.max(a[0], a[2]), ay0 = Math.min(a[1], a[3]), ay1 = Math.max(a[1], a[3]);
    const bx0 = Math.min(b[0], b[2]), bx1 = Math.max(b[0], b[2]), by0 = Math.min(b[1], b[3]), by1 = Math.max(b[1], b[3]);
    const ovlX = Math.min(ax1, bx1) - Math.max(ax0, bx0);
    const ovlY = Math.min(ay1, by1) - Math.max(ay0, by0);
    const gapX = Math.max(bx0 - ax1, ax0 - bx1), gapY = Math.max(by0 - ay1, ay0 - by1);
    /* 左右に並ぶ（縦の辺を共有）・上下に並ぶ（横の辺を共有）のどちらか */
    if (gapX <= EDGE_GAP && gapX >= -EDGE_GAP && ovlY >= Math.min(ay1 - ay0, by1 - by0) * EDGE_OVL) return true;
    if (gapY <= EDGE_GAP && gapY >= -EDGE_GAP && ovlX >= Math.min(ax1 - ax0, bx1 - bx0) * EDGE_OVL) return true;
    return false;
  };
  const gridNeighbors = box => {
    let n = 0;
    for (const h of hints) {
      if (h.box === box) continue;
      if (edgeShared(box, h.box)) n++;
    }
    return n;
  };

  /* ヒントの場所の輪郭を抜く（種の輪郭と同じ抜き方。抜けない場所は候補にならない）。
   * 呼ぶ側が fixshape の outlineFor を渡した時はそれを第一に使う（tier3 まで含む
   * ため、便所ブースの中の便器のように内部の取り出しだけでは抜けない物も測れる。
   * 辞書の特徴と同じ集まりになる）。outlineFor が null の時だけ内部の取り出しに
   * 落ちる。どちらも抜けない時は、箱の中点の線をそのまま輪郭にする
   * （box-clipped。最後の頼り）。戻り値には輪郭の出どころ（src）を付ける
   * （'fixshape'／'pool'／'clipped'。検証用） */
  const outlineCache = new Map();
  let segIndex = null;
  const segKey = s => s.map(v => Math.round(v * 1000)).join(',');
  const outlineForBox = box => {
    const key = box.map(v => Math.round(v * 1000)).join(',');
    if (outlineCache.has(key)) return outlineCache.get(key);
    const tA = Date.now();
    let out = null;
    if (outlineForIn) {
      try {
        const r = outlineForIn(box);
        const lines = Array.isArray(r) ? r : (r && Array.isArray(r.segs) ? r.segs : null);
        if (lines && lines.length >= MIN_SEGS) out = { segs: lines, box: boxOf(lines), len: 0, inLen: 0, src: 'fixshape' };
      } catch (e) { out = null; }
    }
    if (!out) {
      const p = extractOutline(segs, midGrid, box);
      if (p) out = { ...p, src: 'pool' };
    }
    if (!out) {
      /* box-clipped：中点が箱の中の線をそのまま輪郭にする。集まりの受理を
       * 通さないため、ブースの壁の断片が混ざる。辞書とシャンファーでふるう。
       * 箱を横切る壁の線を外す案も試したが、同じブースの繰り返しでは壁の
       * 線も形の一部になっており、外すと拾い漏れが減った（sample3 で 32→27件、
       * sample10 で 37→29件。実測 2026-12-12）。そのため外さない */
      const bx0 = Math.min(box[0], box[2]), bx1 = Math.max(box[0], box[2]);
      const by0 = Math.min(box[1], box[3]), by1 = Math.max(box[1], box[3]);
      const lines = segs.filter(s => {
        const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
        return mx >= bx0 && mx <= bx1 && my >= by0 && my <= by1;
      });
      if (lines.length >= MIN_SEGS) out = { segs: lines, box: boxOf(lines), len: 0, inLen: 0, src: 'clipped' };
    }
    if (out && !out.poolIdx) {
      /* outlineFeatures は線を添字で見るため、座標から添字に戻す（fixshape の
       * 線はコピー、box-clipped の線は元の配列その物で、座標は同じ）。
       * プール（箱＋0.16m の中点の線）も同じ決め方で付ける */
      if (!segIndex) {
        segIndex = new Map();
        segs.forEach((s, i) => {
          const k = segKey(s);
          if (!segIndex.has(k)) segIndex.set(k, i);
          const kr = segKey([s[2], s[3], s[0], s[1]]);
          if (!segIndex.has(kr)) segIndex.set(kr, i);
        });
      }
      const idxs = [];
      for (const s of out.segs) { const i = segIndex.get(segKey(s)); if (i != null) idxs.push(i); }
      const bx0 = Math.min(box[0], box[2]), bx1 = Math.max(box[0], box[2]);
      const by0 = Math.min(box[1], box[3]), by1 = Math.max(box[1], box[3]);
      const poolIdx = [];
      {
        const gx0 = Math.floor((bx0 - POOL_EXPAND) / MCELL), gx1 = Math.floor((bx1 + POOL_EXPAND) / MCELL);
        const gy0 = Math.floor((by0 - POOL_EXPAND) / MCELL), gy1 = Math.floor((by1 + POOL_EXPAND) / MCELL);
        for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
          for (const i of midGrid.get(gx + ':' + gy) || []) {
            const s = segs[i], mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
            if (mx >= bx0 - POOL_EXPAND && mx <= bx1 + POOL_EXPAND && my >= by0 - POOL_EXPAND && my <= by1 + POOL_EXPAND) poolIdx.push(i);
          }
        }
      }
      out = { ...out, idxs, poolIdx };
    }
    tim.outline += Date.now() - tA;
    outlineCache.set(key, out);
    return out;
  };
  const candOutlines = [];
  let noOutlineHints = 0;
  for (const h of hints) {
    const out = outlineForBox(h.box);
    if (!out) { noOutlineHints++; continue; }
    const c = ctrOf(out.box);
    candOutlines.push({ hint: h, out, box: out.box, centre: c, pts: samplePts(out.segs, c[0], c[1]), feat: null, dict: null });
  }
  /* 候補の形の特徴と辞書の判定は、場所ごとに1回だけ測る（種ごとに繰り返さない。
   * 種の数×候補の数だけ featuresFor／classify を呼ぶと、10図面で数十秒になるため） */
  for (const cand of candOutlines) {
    const tA = Date.now();
    let feat = null;
    if (featuresFor) { try { feat = featuresFor(cand.box); } catch (e) { feat = null; } }
    if (!feat) feat = outlineFeatures(cand.out, segs, midGrid);
    cand.feat = feat;
    tim.feat += Date.now() - tA;
    const tB = Date.now();
    /* classify には、輪郭の箱（形の大きさ）と、ヒントの箱（器具の箱その物。
     * box-clipped の輪郭は壁の断片が混ざって箱が大きくなるため、寸法だけの
     * 辞書はヒントの箱で確かめる）の両方を渡す */
    if (classify) { try { cand.dict = classify(cand.box, feat, cand.out.src || null, cand.hint.box); } catch (e) { cand.dict = null; } }
    tim.classify += Date.now() - tB;
  }

  const counts = {
    seeds: seeds.length, withTemplate: 0, noOutline: 0, noKind: 0,
    hints: hints.length, candidates: candOutlines.length, noOutlineHints,
    band: 0, chamferOk: 0, dictOk: 0, missed: 0, confirmed: 0, supported: 0, suspects: 0,
    merged: 0, dictReject: 0, roomReject: 0, tableReject: 0, gridReject: 0,
  };
  const seedOut = [];
  for (const s of seeds) {
    const sizeMm = [Math.round(Math.abs(s.box[2] - s.box[0]) * 1000), Math.round(Math.abs(s.box[3] - s.box[1]) * 1000)];
    const rec = {
      index: s.index, type: s.type, key: s.key, sizeMm,
      templateSegs: 0, templateBox: null, outlineSrc: null, hits: [], hitCount: 0, missedCount: 0,
      confirmed: false, supported: false, supportedWhy: null, suspect: false, suspectWhy: null,
      selfDict: null,
      unmeasured: false, unmeasuredWhy: null,
    };
    if (!s.key || s.key === 'other' || s.key === 'unknown') {
      rec.unmeasured = true; rec.unmeasuredWhy = 'noKind';
      counts.noKind++;
      seedOut.push(rec);
      continue;
    }
    const tpl = outlineForBox(s.box);
    if (!tpl) {
      rec.unmeasured = true; rec.unmeasuredWhy = 'noOutline';
      counts.noOutline++;
      seedOut.push(rec);
      continue;
    }
    counts.withTemplate++;
    s.outline = tpl;
    s.templateBox = tpl.box;
    const tc = ctrOf(tpl.box);
    s.templatePts = samplePts(tpl.segs, tc[0], tc[1]);
    rec.templateSegs = tpl.segs.length;
    rec.templateBox = tpl.box.map(v => r3(v));
    rec.outlineSrc = tpl.src || null;
    if (tpl.src) counts['src_' + tpl.src] = (counts['src_' + tpl.src] || 0) + 1;
    if (opts.debug) rec.templatePts = s.templatePts.length;
    const words = ROOM_WORDS[s.key] || ROOM_WORDS[typeOf(s.key)] || null;
    const candRows = [];
    const hits = [];
    for (const cand of candOutlines) {
      const row = { box: cand.box.map(v => r3(v)), centre: cand.centre.map(v => r3(v)), sizeMm: [Math.round(Math.abs(cand.box[2] - cand.box[0]) * 1000), Math.round(Math.abs(cand.box[3] - cand.box[1]) * 1000)], band: false, chamfer: null, dict: null, room: '', textHit: false, reject: null, isFixture: cand.hint.fixtureIndex != null, fixtureIndex: cand.hint.fixtureIndex, missed: false, pts: cand.pts.length };
      if (!inBand(cand.box, tpl.box)) { row.reject = 'band'; candRows.push(row); continue; }
      row.band = true;
      counts.band++;
      /* 辞書の突き合わせ：候補の形の特徴で種類を確かめる（特徴・判定は場所ごとに
       * 1回だけ測ってある。ここでは種の種類と比べるだけ。安いので先にやる。
       * 検証（debug）の時だけ、辞書で落ちた候補のシャンファー距離も測って記録する） */
      const dres = cand.dict;
      if (dres) {
        row.dict = { verdict: dres.verdict, category: dres.category || null, score: dres.score != null ? r2(dres.score) : null };
      }
      /* 種その物の辞書の判定は、確認・裏付けの決め手にするため覚えておく
       * （種の箱その物から来た候補だけ。近くにある別の候補では上書きしない） */
      if (cand.hint.fixtureIndex === s.index && dres) {
        rec.selfDict = { verdict: dres.verdict, category: dres.category || null, score: dres.score != null ? r2(dres.score) : null };
      }
      const dictOk = !classify || (dres && dres.verdict === 'hit' && typeOf(dres.category) === typeOf(s.key));
      if (dictOk) counts.dictOk++;
      if (opts.debug) {
        const tM = Date.now();
        const mDbg = matchShape(s.templatePts, cand.pts, cand.box, tpl.box, true);
        tim.match += Date.now() - tM;
        row.chamfer = r3(mDbg.ratio);
        row.transform = mDbg.transform;
        if (!dictOk) { row.reject = 'dict'; counts.dictReject++; candRows.push(row); continue; }
        if (!(mDbg.ratio <= CHAMFER_MAX)) { row.reject = 'chamfer'; candRows.push(row); continue; }
        counts.chamferOk++;
        row.chamferAbs = r3(mDbg.d);
        var m = mDbg;
      } else {
        if (!dictOk) { row.reject = 'dict'; counts.dictReject++; candRows.push(row); continue; }
        const tM = Date.now();
        var m = matchShape(s.templatePts, cand.pts, cand.box, tpl.box, false);
        tim.match += Date.now() - tM;
        row.chamfer = r3(m.ratio);
        row.transform = m.transform;
        if (!(m.ratio <= CHAMFER_MAX)) { row.reject = 'chamfer'; candRows.push(row); continue; }
        counts.chamferOk++;
        row.chamferAbs = r3(m.d);
      }
      row.dictCategory = dres ? dres.category : null;
      row.dictScore = dres && dres.score != null ? r2(dres.score) : null;
      const nearFixture = seedByCentre.find(o => Math.hypot(o.c[0] - cand.centre[0], o.c[1] - cand.centre[1]) < DEDUP_DIST);
      row.missed = !nearFixture;
      /* 文脈の絞り込みは、KAKUが数えていない場所の候補だけに掛ける */
      const tC = Date.now();
      if (!nearFixture) {
        const inTable = excludeBoxes.some(b => cand.centre[0] >= b[0] && cand.centre[0] <= b[2] && cand.centre[1] >= b[1] && cand.centre[1] <= b[3]);
        if (inTable) { row.reject = 'table'; counts.tableReject++; tim.context += Date.now() - tC; candRows.push(row); continue; }
        const room = roomAt(cand.centre[0], cand.centre[1]);
        row.room = room;
        if (room && words && !words.some(w => room.includes(w))) { row.reject = 'room'; counts.roomReject++; tim.context += Date.now() - tC; candRows.push(row); continue; }
        if (gridNeighbors(cand.box) >= GRID_MIN_NEIGHBORS) { row.reject = 'grid'; counts.gridReject++; tim.context += Date.now() - tC; candRows.push(row); continue; }
      } else {
        row.room = roomAt(cand.centre[0], cand.centre[1]);
      }
      const nts = nearTexts(cand.box);
      tim.context += Date.now() - tC;
      row.textHit = !!(words && nts.some(t => words.some(w => t.includes(w))));
      row.texts = nts.slice(0, 3);
      hits.push({
        box: row.box, centre: row.centre, sizeMm: row.sizeMm, chamfer: row.chamfer,
        transform: m.transform, dictCategory: row.dictCategory, dictScore: row.dictScore,
        room: row.room, textHit: row.textHit, isFixture: row.isFixture,
        fixtureIndex: row.fixtureIndex, missed: row.missed,
      });
      candRows.push(row);
    }
    /* 同じ物の2回数え：中心が 0.1m 以内のヒットは1つにまとめる */
    hits.sort((a, b) => a.chamfer - b.chamfer);
    const deduped = [];
    for (const h of hits) {
      if (deduped.some(d => Math.hypot(d.centre[0] - h.centre[0], d.centre[1] - h.centre[1]) < DEDUP_DIST)) { counts.merged++; continue; }
      deduped.push(h);
    }
    rec.hits = deduped;
    rec.hitCount = deduped.length;
    rec.missedCount = deduped.filter(h => h.missed).length;
    /* 種その物の確認：種の中心 0.1m 以内のヒット（形＋辞書の両方を通った物）があるか。
     * 無い時は、形の裏付けの強さで「裏付けあり（supported）」と「疑い（suspect）」に分ける。
     * - supported：種の形が、辞書で種類が確かめられた別の場所にもある（形の裏付けが
     *   あり、種その物の辞書が接戦なだけ）。または種その物の辞書が接戦で同じ種類。
     *   接戦は「確かでない」だけで「違う」ではないため、疑いにしない。
     * - suspect：種その物の辞書が別の種類で確定した（形と種類が食い違う）。
     *   または、形の一致が1つも無く辞書も種類を確かめられない（裏付けが無い）。
     *   どちらも要確認に出すだけで、勝手に直さない */
    const selfHit = deduped.find(h => Math.hypot(h.centre[0] - tc[0], h.centre[1] - tc[1]) < DEDUP_DIST);
    if (selfHit) { rec.confirmed = true; counts.confirmed++; }
    else if (!classify) { rec.supported = true; rec.supportedWhy = 'no-dict'; counts.supported++; }
    else if (deduped.length > 0) { rec.supported = true; rec.supportedWhy = 'shape-elsewhere'; counts.supported++; }
    else if (rec.selfDict && rec.selfDict.verdict === 'near' && typeOf(rec.selfDict.category) === typeOf(s.key)) {
      rec.supported = true; rec.supportedWhy = 'dict-near'; counts.supported++;
    } else {
      rec.suspect = true;
      rec.suspectWhy = (rec.selfDict && rec.selfDict.verdict === 'hit') ? 'dict-hit-other' : 'dict-unknown';
      counts.suspects++;
    }
    if (opts.debug) rec.candRows = candRows;
    seedOut.push(rec);
  }
  /* 拾い漏れの候補は、種をまたいで同じ場所を1つにまとめる（同じ物を種ごとに
   * 数えないため。中心 0.1m 以内は同じ物。一番シャンファー距離の小さい物を残し、
   * 見つけた種を全部覚える） */
  const missedAll = [];
  const missedSeen = [];
  for (const rec of seedOut) {
    for (const h of rec.hits) {
      if (!h.missed) continue;
      const prev = missedSeen.find(m => Math.hypot(m.centre[0] - h.centre[0], m.centre[1] - h.centre[1]) < DEDUP_DIST);
      if (prev) {
        if (!prev.seeds.includes(rec.index)) prev.seeds.push(rec.index);
        if (!prev.keys.includes(rec.key)) prev.keys.push(rec.key);
        if (h.chamfer < prev.chamfer) {
          prev.chamfer = h.chamfer; prev.box = h.box; prev.sizeMm = h.sizeMm;
          prev.dictCategory = h.dictCategory; prev.dictScore = h.dictScore;
          prev.room = h.room; prev.textHit = h.textHit; prev.seed = rec.index; prev.key = rec.key;
        }
        continue;
      }
      const m = {
        centre: h.centre, box: h.box, sizeMm: h.sizeMm, chamfer: h.chamfer,
        dictCategory: h.dictCategory, dictScore: h.dictScore, room: h.room, textHit: h.textHit,
        seed: rec.index, key: rec.key, seeds: [rec.index], keys: [rec.key],
      };
      missedSeen.push(m);
      missedAll.push(m);
    }
  }
  missedAll.sort((a, b) => a.chamfer - b.chamfer);
  counts.missed = missedAll.length;
  return { seeds: seedOut, missedAll, counts, notes, ms: Date.now() - t0, timings: tim };
}

export function vectorScanFor(d) {
  if (!d) return null;
  /* 読み込み時に付けた d.vectorScan があればそれを返し、無ければ null（作り直さない。
   * coverage・magicFill と同じ扱い。古い保存は読み直すと付く） */
  return d.vectorScan || null;
}
