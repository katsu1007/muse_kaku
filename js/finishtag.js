/* 仕上げタグ別の床面積（OpenTakeoff設計4。画面に触らない純粋な関数だけ）。
 * 設計：~/workspace/kaku/work/adopt_trial_2026-12-12/opentakeoff-design/DESIGN_2026-12-12.md の §5（設計4）と §6（共通の決め）。
 * 仕上げタグは { 名称, 部位（まず床だけ）, 出どころ（仕上表の行／人の選択）, 状態（確定／類似／要確認） } を持つ。
 * room.finishTag は部屋1件ごとの床の仕上げタグ { タグ名, 出どころ, 状態 }。
 *
 * 決め（設計書どおり＋ここで決めた所）：
 * ・人の選択は、選んだ時点で確定（状態 'confirmed'）。選ぶこと自体が人の承認なので、
 *   review.fin の記録は要らない。タグ名は選んだ品目の名前。
 * ・仕上表から読んだ物は提案（状態 'near'＝類似）で、drawing.review.fin での承認が
 *   要る。承認のキー：タグ名（設計1「仕上げタグ1件ごとの判断。採用時はタグ名を記録する」）。
 *   却下された提案は、合計にも承認待ちにも入らず、その部屋は「仕上げ未定」になる。
 * ・タグ名が同じで出どころが違う物は、別々のタグにせず1つのタグにまとめる。
 *   出どころは両方残す。まとめたタグは、人の選択が1つでもあれば承認済み。
 * ・仕上表の行と部屋の結び付けは、行の文に部屋の名前がちょうど1つだけ含まれ、
 *   床の仕上げの言葉がちょうど1つだけ含まれる時だけ提案にする。0件・2件以上・
 *   下地の行は提案にしない（不確かな対応は要確認止まり。sw.100の凡例の紐付けと同じ決め）。
 *   提案にならなかった仕上げの行は unmatched として返す（部屋に結び付けられなかった行）。
 * ・読み直し時の引き継ぎ：人のタグは部屋（p.rooms）と仕上げの行（p.lines）に残るため
 *   そのまま残る。表の提案は drawing.legendLinks からその場で作り直すため、
 *   表が変われば提案も変わる。review.fin は drawing.review と一緒に読み直しで
 *   リセットされる（project.js の引き継ぎは fin を移さない）。 */
import { finDecision } from './review.js';
import { KEYWORDS } from './legendlink.js';

export const FIN_SRC_LABEL = { human: '人の選択', table: '仕上表の行' };
export const FIN_STATE_LABEL = { confirmed: '確定', near: '類似', check: '要確認' };

/* 床の仕上げとして確かな材料の言葉（提案に使う物だけ。短い符号は入れない。
 * 壁・天井にも出る物（タイル・モルタル・コンクリート・塗装・石膏ボード）は入れない：
 * 床の列か確かめられないため、提案の材料にはしない。タイルは壁・床の両方に出る） */
export const FLOOR_KEYWORDS = ['フローリング', 'フロアタイル', '塩ビタイル', '畳', 'カーペット', 'クッションフロア', '長尺シート', '塩ビシート'];
/* 仕上げの行かどうかを見る部位の言葉（提案の材料にはしない。unmatched の数え方に使う） */
const PART_WORDS = ['床', '壁', '天井', '巾木'];
/* 仕上げの言葉（legendlink のキーワード表。提案の材料にはしない。unmatched の数え方に使う） */
const FINISH_WORDS = KEYWORDS.flatMap(k => k.words);

/* 正規化：全角→半角・小文字化・区切り類の除去（legendlink の norm と同じ） */
const norm = s => String(s ?? '')
  .normalize('NFKC')
  .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .toLowerCase()
  .replace(/[\s　・_‐‑―—/()（）［］\[\]。．、,]+/g, '');
const contains = (hay, word) => !!hay && !!word && hay.includes(word);
const round2 = v => Math.round(v * 100) / 100;

/* 人の選択によるタグ（床の仕上げを選んだ時に付く。状態は確定）。名前が無ければ null */
export function humanFinishTag(name) {
  const n = String(name || '').trim();
  return n ? { name: n, src: 'human', state: 'confirmed' } : null;
}

/* 仕上表の行（legendlink の spec 行）から、部屋への提案を作る。
 * 入力：{ legendRows: [{ text, kind, table }], roomNames: [{ id, name }] }
 *   legendRows は drawing.legendLinks.rows（kind 'spec' の行だけを見る）。
 *   roomNames は部屋の一覧（id と名前）。ゾーンの名前は部屋ではないので使わない。
 * 戻り値：{ proposals: [{ roomId, roomName, tagName, src: 'table', state: 'near', why, legendIdx }],
 *           unmatched: [{ text, why, legendIdx, table }] }
 *   proposals は、行の文に部屋の名前がちょうど1つだけ含まれ、床の仕上げの言葉が
 *   ちょうど1つだけ含まれ、「下地」を含まない行だけ。状態は 'near'（類似）：
 *   床の列か確かめていないため、確定にはしない。
 *   unmatched は、仕上げの行（部位の言葉か仕上げの言葉を含む行）のうち提案に
 *   ならなかった物。部屋名が無い・2つ以上ある・床の仕上げの言葉が無い・2つ以上ある・
 *   下地の行・同じ部屋に別のタグの提案がすでにある、のどれかを why に書く。
 *   同じ部屋・同じタグ名の提案は1つにする（表の行が2つ同じことを言っている時）。
 *   同じ部屋に違うタグ名の提案が2つある時は、後の物は提案にしない（1つの部屋の
 *   面積を2つのタグに二重に数えないため。先に読んだ行の提案が勝つ）。
 *   仕上げの行でない行（見出し・設備機器の行など）は unmatched にも入れない。 */
export function proposeTableTags({ legendRows = [], roomNames = [] } = {}) {
  const rooms = (roomNames || []).filter(r => r && r.id != null && String(r.name || '').trim());
  const byName = new Map();
  rooms.forEach(r => { const n = norm(r.name); if (!byName.has(n)) byName.set(n, []); byName.get(n).push(r); });
  const proposals = [], unmatched = [];
  const proposedByRoom = new Map();   // roomId -> 先に提案したタグ名
  (legendRows || []).forEach((row, legendIdx) => {
    if (!row || row.kind !== 'spec' || !String(row.text || '').trim()) return;
    const text = String(row.text);
    const ntext = norm(text);
    const floorKws = FLOOR_KEYWORDS.filter(w => contains(ntext, norm(w)));
    const isFinishRow = PART_WORDS.some(w => contains(ntext, norm(w))) || FINISH_WORDS.some(w => contains(ntext, norm(w)));
    if (!isFinishRow) return;
    /* 行の文に含まれる部屋の名前（正規化して部分一致。同じ名前の部屋が2つあれば曖昧） */
    const hitNames = [...byName.keys()].filter(n => contains(ntext, n));
    const hitRooms = hitNames.flatMap(n => byName.get(n));
    const hasBase = contains(ntext, '下地');
    if (hitRooms.length === 1 && floorKws.length === 1 && !hasBase) {
      const room = hitRooms[0];
      const prev = proposedByRoom.get(room.id);
      if (prev && prev !== floorKws[0]) {
        unmatched.push({ text, why: `「${room.name}」にはすでに「${prev}」の提案があるため、2つ目の提案にはしませんでした`, legendIdx, table: row.table || null });
        return;
      }
      if (prev) return;   // 同じタグの提案は1つにする
      proposedByRoom.set(room.id, floorKws[0]);
      proposals.push({
        roomId: room.id, roomName: room.name, tagName: floorKws[0], src: 'table', state: 'near', legendIdx,
        why: `仕上表の行「${text}」に「${room.name}」と「${floorKws[0]}」があります（床の列かは確かめていません）`,
      });
      return;
    }
    let why;
    if (!hitRooms.length) why = '行に部屋の名前が無いため、どの部屋の仕上げか決められませんでした';
    else if (hitRooms.length > 1) why = `行に部屋の名前が ${hitRooms.length} つ（${hitNames.join('・')}）あり、どの部屋か決められませんでした`;
    else if (hasBase) why = '下地の行のため、仕上げの提案にはしませんでした';
    else if (!floorKws.length) why = '行に床の仕上げの言葉が無いため、床のタグを作れませんでした';
    else why = `行に床の仕上げの言葉が ${floorKws.length} つ（${floorKws.join('・')}）あり、どれか決められませんでした`;
    unmatched.push({ text, why, legendIdx, table: row.table || null });
  });
  return { proposals, unmatched };
}

/* 仕上げタグ別の床面積の集計（純粋関数）。
 * 入力：{ rooms: [{ id, name, finishTag }], geomOf: room => ({ floor }),
 *         review, proposals: [{ roomId, tagName, src: 'table', state }] }
 *   rooms: finishTag が無い部屋・提案が却下された部屋は「仕上げ未定」。
 *   geomOf: 部屋の床面積（roomGeom の floor。そのまま使うので、集計は部屋の
 *     面積そのものは変えない。qty込みの floor と一致する）。
 *   review: drawing.review。表のタグは fin[タグ名] が { d: 'adopt' } の時だけ承認済み。
 *   proposals: proposeTableTags の proposals。人のタグがある部屋の提案は、
 *     人の選択が勝つので集計には入れない（承認待ちにも数えない）。
 * 戻り値：{ rows, pending, untagged }
 *   rows: [{ name, sources: ['human'|'table'], count, area, rooms: [{ id, name, area }] }]
 *     承認済みのタグだけ。面積の降順・同値は名前順。面積は 0.01㎡ に丸める。
 *   pending: { tags, rooms, area, detail: [{ name, rooms, area }] }
 *     未承認（判断が無い）のタグの件数・部屋数・床面積の合計。却下された物は含まない。
 *   untagged: { rooms, area, list: [{ id, name, area }] }
 *     タグが無い部屋（提案が却下された部屋を含む）。 */
export function summarizeFinishTags({ rooms = [], geomOf, review, proposals = [] } = {}) {
  const areaOf = r => {
    let a = 0;
    try { const g = geomOf ? geomOf(r) : null; a = g ? (typeof g.floor === 'number' ? g.floor : 0) : 0; } catch (e) { a = 0; }
    return round2(Math.max(0, a) || 0);
  };
  /* 部屋ごとの提案。同じ部屋に違うタグの提案が2つある時は、先の1つだけを見る
   * （1つの部屋の面積を2つのタグに二重に数えないため。proposeTableTags でも
   * 後の物は unmatched に回している。ここでは念のための寄せ） */
  const byRoom = new Map();
  (proposals || []).filter(p => p && p.roomId != null).forEach(p => { if (!byRoom.has(p.roomId)) byRoom.set(p.roomId, p); });
  const rows = new Map(), pending = new Map(), untagged = [];
  (rooms || []).forEach(r => {
    if (!r || r.id == null) return;
    const area = areaOf(r);
    const human = r.finishTag && r.finishTag.src === 'human' && String(r.finishTag.name || '').trim() ? r.finishTag : null;
    if (human) {
      const name = human.name.trim();
      const row = rows.get(name) || { name, sources: [], count: 0, area: 0, rooms: [] };
      if (!row.sources.includes('human')) row.sources.push('human');
      row.count++; row.area = round2(row.area + area); row.rooms.push({ id: r.id, name: r.name || '', area });
      rows.set(name, row);
      return;
    }
    /* 人のタグが無い部屋だけ、表の提案を見る。人のタグがある部屋の提案は無視する */
    const prop = byRoom.get(r.id) || null;
    if (!prop || !String(prop.tagName || '').trim()) { untagged.push({ id: r.id, name: r.name || '', area }); return; }
    const name = prop.tagName.trim();
    const rec = finDecision(review, name);
    if (rec && rec.d === 'adopt') {
      const row = rows.get(name) || { name, sources: [], count: 0, area: 0, rooms: [] };
      if (!row.sources.includes('table')) row.sources.push('table');
      row.count++; row.area = round2(row.area + area); row.rooms.push({ id: r.id, name: r.name || '', area });
      rows.set(name, row);
      return;
    }
    if (rec && rec.d === 'reject') { untagged.push({ id: r.id, name: r.name || '', area }); return; }
    const pen = pending.get(name) || { name, rooms: 0, area: 0 };
    pen.rooms++; pen.area = round2(pen.area + area);
    pending.set(name, pen);
  });
  /* 同じタグ名で人の選択と表の提案が両方ある時は、上の Map ですでに1つのタグに
   * まとまっている（出どころは両方残す）。ここでは並びと出どころの順番だけ整える */
  const merged = [...rows.values()];
  merged.sort((a, b) => (b.area - a.area) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  merged.forEach(m => { m.sources.sort((a, b) => (a === 'human' ? 0 : 1) - (b === 'human' ? 0 : 1)); });
  const pendList = [...pending.values()].sort((a, b) => (b.area - a.area) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    rows: merged,
    pending: { tags: pendList.length, rooms: pendList.reduce((s, x) => s + x.rooms, 0), area: round2(pendList.reduce((s, x) => s + x.area, 0)), detail: pendList },
    untagged: { rooms: untagged.length, area: round2(untagged.reduce((s, x) => s + x.area, 0)), list: untagged },
  };
}

/* 「仕上げ別の床面積」の一覧の HTML（表示だけ。esc は呼び出し側と同じ物を使う）。
 * 入力：summarizeFinishTags の戻り値。openTags は開いているタグ名の Set
 *   （'__untagged' は「仕上げ未定」の行）。部屋が無ければ '' を返す。
 * タグの行は data-ftag（タップで部屋の一覧を開く・閉じる）、部屋の行は
 * data-froom（タップで図面のその部屋へ飛ぶ。project.js 側の処理）。
 * 承認待ちのタグは合計に入れず、別枠で件数と面積だけ出す。 */
export function finishTagListHtml(s, openTags, esc) {
  const total = (s.rows || []).length + (s.pending ? s.pending.tags : 0) + (s.untagged ? s.untagged.rooms : 0);
  if (!total && !(s.rows || []).length && !(s.untagged && s.untagged.rooms)) return '';
  const e = esc || (v => String(v ?? ''));
  const fmt = v => (Math.round(v * 100) / 100).toLocaleString('ja-JP', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const srcTxt = sources => sources.map(x => FIN_SRC_LABEL[x] || x).join('・');
  const roomList = list => `<div style="margin:4px 0 8px 8px;display:grid;gap:4px">${list.map(rm => `<button class="btn sm" data-froom="${e(rm.id)}" style="justify-content:flex-start;gap:8px;min-height:36px;text-align:left"><span style="flex:1">${e(rm.name || '名前なし')}</span><span class="muted">床 ${fmt(rm.area)}㎡</span></button>`).join('')}</div>`;
  const rowsHtml = (s.rows || []).map(row => {
    const open = openTags && openTags.has(row.name);
    return `<div><button class="btn sm" data-ftag="${e(row.name)}" style="justify-content:flex-start;gap:8px;min-height:40px;width:100%;text-align:left"><b style="flex:1">${e(row.name)}</b><span class="small muted">${srcTxt(row.sources)}</span><span class="pill">${row.count}部屋</span><b>${fmt(row.area)}㎡</b></button>${open ? roomList(row.rooms) : ''}</div>`;
  }).join('');
  const pend = s.pending || { tags: 0, rooms: 0, area: 0, detail: [] };
  const pendHtml = pend.tags > 0 ? `<div class="small" style="margin-top:8px;padding:8px;border:1px dashed var(--warn);border-radius:8px">承認待ちのタグ ${pend.tags}件・面積 ${fmt(pend.area)}㎡（合計に含めていません）${(pend.detail || []).length ? `<br><span class="muted">${pend.detail.map(d => `${e(d.name)} ${d.rooms}部屋・${fmt(d.area)}㎡`).join(' ／ ')}</span>` : ''}<br><span class="muted">仕上表から読んだ物は、②部屋の「確認」で承認すると合計に入ります。</span></div>` : '';
  const un = s.untagged || { rooms: 0, area: 0, list: [] };
  const unHtml = un.rooms > 0 ? `<div><button class="btn sm" data-ftag="__untagged" style="justify-content:flex-start;gap:8px;min-height:40px;width:100%;text-align:left"><b style="flex:1">仕上げ未定</b><span class="pill">${un.rooms}部屋</span><b>${fmt(un.area)}㎡</b></button>${openTags && openTags.has('__untagged') ? roomList(un.list) : ''}</div>` : '';
  if (!rowsHtml && !pendHtml && !unHtml) return '';
  return `<div class="card" style="margin-top:12px"><h2>仕上げ別の床面積</h2>
    <div class="sub" style="margin:0 0 8px">部屋の床の仕上げごとに、床面積を合計しています。人の選んだ仕上げはそのまま合計に入ります。仕上表から読んだ物は、承認されるまで合計に入りません。タグの行を押すと、そのタグの部屋が出ます。部屋の行を押すと、図面のその部屋へ飛びます。</div>
    ${rowsHtml}${pendHtml}${unHtml}</div>`;
}
