/** @OnlyCurrentDoc */
/**
 * HOLY POLEY 폴리폴짝 RUN — 순위 저장용 (구글 시트 > 확장 프로그램 > Apps Script 에 붙여 넣기)
 *
 * 시트 'scores' 에 [시간, 닉네임, 점수, 캐릭터, 플레이(초)] 한 줄씩 쌓임.
 * 순위는 닉네임별 최고 점수로 계산. 이상한 닉네임은 시트에서 그 줄을 지우면 순위에서도 빠짐.
 */
const SHEET_NAME = 'scores';
const MAX_SCORE = 200000;   // 이보다 큰 점수는 조작으로 보고 거절
// 시간 대비 점수 검사: 실제 플레이 측정(자동 플레이 10분)에서 초당 약 24점, 아이템을 다 먹어도 30점 안팎.
// 여유를 두고 '50점 + 초당 40점'을 넘으면 거절.
const POINTS_PER_SEC = 40;
const POINTS_BONUS = 50;
const MAX_TIME = 7200;      // 2시간 넘는 한 판은 거절

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(['시간', '닉네임', '점수', '캐릭터', '플레이(초)']);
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

// 점수 등록: {"name":"닉네임","score":123,"char":"red|cream","time":45.2}
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(8000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    let name = String(d.name || '').replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 8);
    const score = Math.floor(Number(d.score));
    const time = Number(d.time);
    if (!name || !(score >= 0 && score <= MAX_SCORE)) return json_({ ok: false, error: 'bad input' });
    if (!(time > 0 && time <= MAX_TIME) || score > POINTS_BONUS + POINTS_PER_SEC * time)
      return json_({ ok: false, error: 'rejected' });
    if (/^[=+\-@]/.test(name)) name = "'" + name;     // 시트 수식으로 읽히지 않게
    sheet_().appendRow([new Date(), name, score, d.char === 'cream' ? 'Poley' : 'Holy', Math.round(time)]);
    const res = board_(name.replace(/^'/, ''));
    res.ok = true;
    return json_(res);
  } finally {
    lock.releaseLock();
  }
}
