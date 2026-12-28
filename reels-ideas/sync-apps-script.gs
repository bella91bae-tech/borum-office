/**
 * 헬스장 릴스 아이디어 보드 — 센터별 업로드 체크 실시간 동기화 (Google Apps Script)
 *
 * 사용법 (1분):
 * 1) 연결된 Google 스프레드시트 '릴스 아이디어 센터별 사용 현황' 열기
 * 2) 상단 메뉴 [확장 프로그램] → [Apps Script]
 * 3) 기존 내용을 지우고 이 파일 전체를 붙여넣은 뒤 저장
 * 4) 오른쪽 위 [배포] → [새 배포] → 유형: 웹 앱
 *    - 실행 주체: 나
 *    - 액세스 권한: 모든 사용자
 * 5) 나온 웹 앱 URL(https://script.google.com/macros/s/.../exec)을
 *    config.js 의 syncEndpoint 에 넣으면 3개 센터가 실시간으로 체크를 공유합니다.
 *
 * 시트 탭 이름: status
 * 1행 헤더: week_id | ref_id | center | done | updated_at | memo
 */

const SHEET_NAME = "status";

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, 6).setValues([["week_id", "ref_id", "center", "done", "updated_at", "memo"]]);
  }
  return sh;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const sh = getSheet_();
  const values = sh.getDataRange().getValues();
  const map = {};
  for (let i = 1; i < values.length; i++) {
    const [weekId, refId, center, done, updatedAt, memo] = values[i];
    if (!weekId || !refId || !center) continue;
    const key = String(weekId) + "__" + String(refId) + "__" + String(center);
    map[key] = {
      done: done === true || String(done).toUpperCase() === "TRUE" || String(done) === "1",
      updatedAt: updatedAt ? String(updatedAt) : "",
      memo: memo ? String(memo) : ""
    };
  }
  return jsonOut_({ ok: true, statuses: map });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e.postData && e.postData.contents) || "{}");
    const weekId = String(body.weekId || "").trim();
    const refId = String(body.refId || "").trim();
    const center = String(body.center || "").trim();
    if (!weekId || !refId || !center) {
      return jsonOut_({ ok: false, error: "missing_keys" });
    }
    const done = !!body.done;
    const memo = String(body.memo || "").slice(0, 300);
    const now = Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm");

    const sh = getSheet_();
    const values = sh.getDataRange().getValues();
    let rowIdx = -1;
    for (let i = 1; i < values.length; i++) {
      if (
        String(values[i][0]) === weekId &&
        String(values[i][1]) === refId &&
        String(values[i][2]) === center
      ) {
        rowIdx = i + 1;
        break;
      }
    }
    const rowValues = [weekId, refId, center, done, now, memo];
    if (rowIdx > 0) {
      sh.getRange(rowIdx, 1, 1, 6).setValues([rowValues]);
    } else {
      sh.appendRow(rowValues);
    }
    return jsonOut_({ ok: true, weekId, refId, center, done, updatedAt: now, memo });
  } finally {
    lock.releaseLock();
  }
}
