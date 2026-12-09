/**
 * 2027 冬季台中排球包棟之旅 (v2) — Google Apps Script 前後端一體化後端
 * 支援：
 *  1. 直接作為 GAS Web App 服務單檔前端 Index.html（透過 google.script.run 自動同步 Google Sheets）
 *  2. 同時保留外部 REST API (doGet?action=getState / doPost) 供 GitHub Pages 雙向同步
 *  3. 自動將 JSON 狀態分塊寫入 TripStateV2（突破單格 50,000 字元上限），並同步寫出易讀的報帳與賽事紀錄分頁
 */
const SHEET_STATE = 'TripStateV2';
const SHEET_REIMBURSEMENTS = '團隊報帳明細';
const SHEET_MATCHES = '排球賽事紀錄';
const CHUNK_SIZE = 45000;

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;
  if (action === 'getState') {
    const raw = readChunkedState_();
    return jsonOut_({ ok: true, state: raw ? JSON.parse(raw) : null });
  }

  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('2027 冬季台中排球包棟之旅')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag(
      'viewport',
      'width=device-width, initial-scale=1, viewport-fit=cover',
    );
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (payload.action === 'saveState' && payload.state) {
      const res = apiSaveState(
        JSON.stringify(payload.state),
        payload.baseLastUpdated || '',
      );
      return jsonOut_(res);
    }
    if (payload.action === 'appendReimbursement' && payload.entry) {
      appendSingleReimbursement_(payload.entry);
      return jsonOut_({ ok: true });
    }
    if (payload.action === 'appendMatch' && payload.match) {
      appendSingleMatch_(payload.match);
      return jsonOut_({ ok: true });
    }
    return jsonOut_({ ok: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * 供前端 google.script.run.apiGetState() 呼叫
 */
function apiGetState() {
  return readChunkedState_();
}

/**
 * 供前端 google.script.run.apiSaveState(jsonStr, baseLastUpdated) 呼叫
 * 內建 LockService 與協作欄位自動合併，避免多人同時報帳、登記分工或認領裝備時互相覆寫
 */
function apiSaveState(stateJson, baseLastUpdated) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    let incoming = JSON.parse(stateJson);
    let merged = false;
    const existingRaw = readChunkedState_();
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw);
        if (
          existing &&
          existing.lastUpdated &&
          baseLastUpdated &&
          existing.lastUpdated > baseLastUpdated
        ) {
          incoming = mergeCollaborativeState_(existing, incoming);
          merged = true;
        }
      } catch (_parseErr) {
        // Ignore corrupted previous state
      }
    }
    const savedAt = new Date().toISOString();
    incoming.lastUpdated = savedAt;
    const finalJson = JSON.stringify(incoming);
    writeChunkedState_(finalJson);
    syncReadableSheets_(incoming);
    return {
      ok: true,
      savedAt: savedAt,
      merged: merged,
      state: merged ? incoming : null,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 當偵測到雲端資料比前端基底更新時，保留雙方新增的報帳、賽事紀錄、分工待審與裝備認領/提議
 */
function mergeCollaborativeState_(cloud, incoming) {
  const merged = Object.assign({}, incoming);

  // 1. Reimbursements union by id (preserve newly added entries from cloud)
  if (Array.isArray(cloud.reimbursements) && Array.isArray(incoming.reimbursements)) {
    const map = {};
    incoming.reimbursements.forEach(function (r) { map[r.id] = r; });
    cloud.reimbursements.forEach(function (r) {
      if (!map[r.id]) map[r.id] = r;
    });
    merged.reimbursements = Object.keys(map)
      .map(function (k) { return map[k]; })
      .sort(function (a, b) {
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
  }

  // 2. Volleyball matches union by id
  if (Array.isArray(cloud.volleyballMatches) && Array.isArray(incoming.volleyballMatches)) {
    const mMap = {};
    incoming.volleyballMatches.forEach(function (m) { mMap[m.id] = m; });
    cloud.volleyballMatches.forEach(function (m) {
      if (!mMap[m.id]) mMap[m.id] = m;
    });
    merged.volleyballMatches = Object.keys(mMap).map(function (k) { return mMap[k]; });
  }

  // 3. Duty pendingMemberIds union
  if (Array.isArray(cloud.duties) && Array.isArray(incoming.duties)) {
    const cloudDutyMap = {};
    cloud.duties.forEach(function (d) { cloudDutyMap[d.id] = d; });
    merged.duties = incoming.duties.map(function (d) {
      const cd = cloudDutyMap[d.id];
      if (!cd) return d;
      const approvedSet = {};
      (d.memberIds || []).forEach(function (id) { approvedSet[id] = true; });
      const pendingSet = {};
      (d.pendingMemberIds || []).concat(cd.pendingMemberIds || []).forEach(function (id) {
        if (!approvedSet[id]) pendingSet[id] = true;
      });
      return Object.assign({}, d, { pendingMemberIds: Object.keys(pendingSet) });
    });
  }

  // 4. Checklist pending claims & pending item proposals union
  if (
    cloud.eventPlan &&
    Array.isArray(cloud.eventPlan.checklist) &&
    incoming.eventPlan &&
    Array.isArray(incoming.eventPlan.checklist)
  ) {
    const cloudChkMap = {};
    cloud.eventPlan.checklist.forEach(function (c) { cloudChkMap[c.id] = c; });
    const nextList = incoming.eventPlan.checklist.map(function (c) {
      const cc = cloudChkMap[c.id];
      if (!cc) return c;
      const claimMap = {};
      (c.pendingClaims || []).forEach(function (p) { claimMap[p.id] = p; });
      (cc.pendingClaims || []).forEach(function (p) {
        if (!claimMap[p.id]) claimMap[p.id] = p;
      });
      return Object.assign({}, c, {
        pendingClaims: Object.keys(claimMap).map(function (k) { return claimMap[k]; }),
      });
    });
    const inChkIds = {};
    nextList.forEach(function (c) { inChkIds[c.id] = true; });
    cloud.eventPlan.checklist.forEach(function (cc) {
      if (cc.approvalStatus === 'pending' && !inChkIds[cc.id]) {
        nextList.push(cc);
      }
    });
    merged.eventPlan = Object.assign({}, incoming.eventPlan, { checklist: nextList });
  }

  return merged;
}

function readChunkedState_() {
  const sheet = getOrCreateSheet_(SHEET_STATE);
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return '';
  const values = sheet.getRange(1, 1, lastRow, 1).getValues();
  return values.map(function (r) { return String(r[0] || ''); }).join('');
}

function writeChunkedState_(str) {
  const sheet = getOrCreateSheet_(SHEET_STATE);
  const chunks = [];
  for (let i = 0; i < str.length; i += CHUNK_SIZE) {
    chunks.push([str.slice(i, i + CHUNK_SIZE)]);
  }
  sheet.clearContents();
  if (chunks.length > 0) {
    sheet.getRange(1, 1, chunks.length, 1).setValues(chunks);
  }
  sheet.getRange(1, 2).setValue('最後同步：' + new Date().toLocaleString('zh-TW'));
}

/**
 * 同步輸出易讀的「團隊報帳明細」與「排球賽事紀錄」試算表分頁，方便財務與總召直接檢視
 */
function syncReadableSheets_(state) {
  if (!state) return;
  const memberNameMap = {};
  (state.members || []).forEach(function (m) {
    memberNameMap[m.id] = m.name;
  });

  if (Array.isArray(state.reimbursements)) {
    const rSheet = getOrCreateSheet_(SHEET_REIMBURSEMENTS);
    const rows = [
      ['登記時間', '時段', '類別', '支出項目', '金額(TWD)', '先付款人', '財務核對狀態', '備註'],
    ];
    state.reimbursements.forEach(function (r) {
      rows.push([
        (r.createdAt || '').slice(0, 16).replace('T', ' '),
        r.dayLabel || '',
        r.category || '',
        r.title || '',
        Number(r.amount) || 0,
        memberNameMap[r.paidByMemberId] || r.paidByMemberId || '',
        r.settledByTreasurer ? '已核對結清' : '待財務結算',
        r.note || '',
      ]);
    });
    rSheet.clearContents();
    rSheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  }

  if (Array.isArray(state.volleyballMatches)) {
    const mSheet = getOrCreateSheet_(SHEET_MATCHES);
    const rows = [
      ['完成時間', '場次ID', '輪次', '場序', 'A隊', 'A分', 'B隊', 'B分', '勝隊'],
    ];
    state.volleyballMatches.forEach(function (m) {
      rows.push([
        (m.completedAt || '').slice(0, 16).replace('T', ' '),
        m.sessionId || '',
        m.roundKey || '',
        m.gameNum || '',
        m.teamA || '',
        Number(m.scoreA) || 0,
        m.teamB || '',
        Number(m.scoreB) || 0,
        m.winner || '',
      ]);
    });
    mSheet.clearContents();
    mSheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  }
}

function appendSingleReimbursement_(item) {
  const sheet = getOrCreateSheet_(SHEET_REIMBURSEMENTS);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['登記時間', '時段', '類別', '支出項目', '金額(TWD)', '先付款人', '財務核對狀態', '備註']);
  }
  sheet.appendRow([
    (item.createdAt || '').slice(0, 16).replace('T', ' '),
    item.dayLabel || '',
    item.category || '',
    item.title || '',
    Number(item.amount) || 0,
    item.paidByMemberId || '',
    item.settledByTreasurer ? '已核對結清' : '待財務結算',
    item.note || '',
  ]);
}

function appendSingleMatch_(m) {
  const sheet = getOrCreateSheet_(SHEET_MATCHES);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['完成時間', '場次ID', '輪次', '場序', 'A隊', 'A分', 'B隊', 'B分', '勝隊']);
  }
  sheet.appendRow([
    (m.completedAt || '').slice(0, 16).replace('T', ' '),
    m.sessionId || '',
    m.roundKey || '',
    m.gameNum || '',
    m.teamA || '',
    Number(m.scoreA) || 0,
    m.teamB || '',
    Number(m.scoreB) || 0,
    m.winner || '',
  ]);
}

function getOrCreateSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
