/** @OnlyCurrentDoc */
/**
 * HOLY POLEY 폴리폴짝 RUN — 순위 저장용 (구글 시트 > 확장 프로그램 > Apps Script 에 붙여 넣기)
 *
 * 시트 'scores' 에 [시간, 닉네임, 점수, 캐릭터] 한 줄씩 쌓임.
 * 순위는 닉네임별 최고 점수로 계산. 이상한 닉네임은 시트에서 그 줄을 지우면 순위에서도 빠짐.
 */
const SHEET_NAME = 'scores';
const MAX_SCORE = 200000;   // 이보다 큰 점수는 조작으로 보고 거절

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(['시간', '닉네임', '점수', '캐릭터']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function board_(myName) {
  const rows = sheet_().getDataRange().getValues().slice(1);
  const best = {};
  rows.forEach(function (r) {
    const name = String(r[1]).replace(/^'/, '');
    const score = Number(r[2]) || 0;
    if (!name) return;
    if (!(name in best) || score > best[name].score) best[name] = { name: name, score: score, char: String(r[3]) };
  });
  const list = Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return b.score - a.score; });
  let rank = null, mine = null;
  if (myName) {
    for (let i = 0; i < list.length; i++) if (list[i].name === myName) { rank = i + 1; mine = list[i]; break; }
  }
  return { top: list.slice(0, 10), total: list.length, rank: rank, mine: mine };
}

// 순위표 보기: ?name=닉네임 을 붙이면 그 닉네임 순위도 함께
function doGet(e) {
  return json_(board_((e && e.parameter && e.parameter.name) || ''));
}

// 점수 등록: {"name":"닉네임","score":123,"char":"red|cream"}
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(8000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    let name = String(d.name || '').replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 8);
    const score = Math.floor(Number(d.score));
    if (!name || !(score >= 0 && score <= MAX_SCORE)) return json_({ ok: false, error: 'bad input' });
    if (/^[=+\-@]/.test(name)) name = "'" + name;     // 시트 수식으로 읽히지 않게
    sheet_().appendRow([new Date(), name, score, d.char === 'cream' ? 'Poley' : 'Holy']);
    const res = board_(name.replace(/^'/, ''));
    res.ok = true;
    return json_(res);
  } finally {
    lock.releaseLock();
  }
}
