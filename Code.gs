/** KARAOKE PARTY - Google Apps Script backend
 * Deploy as Web App: Execute as Me; access Anyone with link.
 */
const KP = {
  SHEETS: { ROOMS: 'Rooms', QUEUE: 'Queue' },
  ROOM_CODE_LENGTH: 6,
  MAX_QUEUE: 100,
  POLL_LIMIT: 50
};

function doGet(e) {
  const page = (e && e.parameter && e.parameter.page) || 'index';
  const allowed = ['index', 'remote', 'admin'];
  const file = allowed.includes(page) ? page : 'index';
  const t = HtmlService.createTemplateFromFile(file);
  t.roomCode = (e && e.parameter && e.parameter.room) || '';
  t.appUrl = ScriptApp.getService().getUrl();
  return t.evaluate()
    .setTitle('KARAOKE PARTY')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function setupProject() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('กรุณาสร้าง Google Sheets แล้วเปิด Apps Script จาก Extensions > Apps Script');
  ensureSheet_(ss, KP.SHEETS.ROOMS, ['roomCode','createdAt','hostName','currentVideoId','currentTitle','currentBy','status','volume','updatedAt','lastCommand','commandAt']);
  ensureSheet_(ss, KP.SHEETS.QUEUE, ['id','roomCode','videoId','title','channel','thumbnail','requestedBy','addedAt','status']);
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  return 'ตั้งค่าฐานข้อมูลเรียบร้อยแล้ว';
}

function setYouTubeApiKey(key, adminPin) {
  const props = PropertiesService.getScriptProperties();
  const savedPin = props.getProperty('KP_ADMIN_PIN');
  if (!savedPin || String(adminPin || '') !== savedPin) throw new Error('รหัสผู้ดูแลไม่ถูกต้อง หรือยังไม่ได้ตั้ง KP_ADMIN_PIN ใน Script Properties');
  if (!key || String(key).trim().length < 20) throw new Error('กรุณาระบุ YouTube Data API Key ที่ถูกต้อง');
  props.setProperty('YOUTUBE_API_KEY', String(key).trim());
  return 'บันทึก YouTube API Key แล้ว';
}

function getAppUrl() { return ScriptApp.getService().getUrl(); }

function createRoom(hostName) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(KP.SHEETS.ROOMS);
    let code = '';
    for (let i=0; i<20; i++) {
      code = randomCode_();
      if (!findRoomRow_(code)) break;
    }
    const now = new Date();
    sh.appendRow([code, now, String(hostName || 'เจ้าของห้อง').slice(0,40), '', '', '', 'idle', 80, now, 'init', now]);
    return { roomCode: code, url: ScriptApp.getService().getUrl(), remoteUrl: ScriptApp.getService().getUrl() + '?page=remote&room=' + code };
  } finally { lock.releaseLock(); }
}

function searchSongs(query, karaokeOnly) {
  query = String(query || '').trim();
  if (query.length < 2) return [];
  const key = PropertiesService.getScriptProperties().getProperty('YOUTUBE_API_KEY');
  if (!key) throw new Error('ยังไม่ได้ตั้งค่า YouTube API Key กรุณาตั้งค่าที่หน้า Admin');
  const q = karaokeOnly ? query + ' karaoke คาราโอเกะ' : query;
  const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=15&safeSearch=none&q=' + encodeURIComponent(q) + '&key=' + encodeURIComponent(key);
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const data = JSON.parse(res.getContentText());
  if (data.error) throw new Error(data.error.message || 'YouTube API error');
  return (data.items || []).map(x => ({
    videoId: x.id.videoId,
    title: x.snippet.title,
    channel: x.snippet.channelTitle,
    thumbnail: (x.snippet.thumbnails.medium || x.snippet.thumbnails.default).url
  }));
}

function addSong(roomCode, song, requestedBy) {
  if (!song || !song.videoId) throw new Error('ข้อมูลเพลงไม่ถูกต้อง');
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const room = getRoom_(roomCode);
    if (!room) throw new Error('ไม่พบห้องร้องเพลง');
    const sh = sheet_(KP.SHEETS.QUEUE);
    const rows = sh.getDataRange().getValues();
    const pending = rows.slice(1).filter(r => r[1] === roomCode && r[8] === 'queued').length;
    if (pending >= KP.MAX_QUEUE) throw new Error('คิวเพลงเต็มแล้ว');
    const id = Utilities.getUuid();
    sh.appendRow([id, roomCode, song.videoId, String(song.title || '').slice(0,250), String(song.channel || ''), String(song.thumbnail || ''), String(requestedBy || 'ผู้ร่วมสนุก').slice(0,40), new Date(), 'queued']);
    return { ok: true, id: id };
  } finally { lock.releaseLock(); }
}

function getRoomState(roomCode) {
  const room = getRoom_(roomCode);
  if (!room) throw new Error('ไม่พบห้องร้องเพลง');
  const sh = sheet_(KP.SHEETS.QUEUE);
  const vals = sh.getDataRange().getValues();
  const queue = vals.slice(1).filter(r => r[1] === roomCode && r[8] === 'queued')
    .sort((a,b) => new Date(a[7]) - new Date(b[7]))
    .slice(0, KP.POLL_LIMIT)
    .map(r => ({ id:r[0], videoId:r[2], title:r[3], channel:r[4], thumbnail:r[5], requestedBy:r[6] }));
  return { room: room, queue: queue, serverTime: new Date().toISOString() };
}

function controlRoom(roomCode, action, value) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const row = findRoomRow_(roomCode);
    if (!row) throw new Error('ไม่พบห้องร้องเพลง');
    const sh = sheet_(KP.SHEETS.ROOMS);
    const current = sh.getRange(row, 1, 1, 11).getValues()[0];
    const now = new Date();
    if (action === 'volume') current[7] = Math.max(0, Math.min(100, Number(value) || 0));
    else if (['pause','play','next','stop','cheer_clap','cheer_yeah','cheer_drum'].includes(action)) current[9] = action;
    else throw new Error('คำสั่งไม่รองรับ');
    current[8] = now; current[10] = now;
    sh.getRange(row, 1, 1, 11).setValues([current]);
    if (action === 'stop') {
      current[3]=''; current[4]=''; current[5]=''; current[6]='idle';
      sh.getRange(row, 1, 1, 11).setValues([current]);
    }
    return { ok:true };
  } finally { lock.releaseLock(); }
}

function claimNextSong(roomCode) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const roomRow = findRoomRow_(roomCode);
    if (!roomRow) throw new Error('ไม่พบห้อง');
    const qsh = sheet_(KP.SHEETS.QUEUE), vals = qsh.getDataRange().getValues();
    let idx = vals.findIndex((r,i) => i > 0 && r[1] === roomCode && r[8] === 'queued');
    const rsh = sheet_(KP.SHEETS.ROOMS);
    const room = rsh.getRange(roomRow,1,1,11).getValues()[0];
    if (idx < 0) {
      room[3]=''; room[4]=''; room[5]=''; room[6]='idle'; room[9]='ended'; room[8]=new Date();
      rsh.getRange(roomRow,1,1,11).setValues([room]);
      return { ended:true };
    }
    const song = vals[idx];
    qsh.getRange(idx+1,9).setValue('played');
    room[3]=song[2]; room[4]=song[3]; room[5]=song[6]; room[6]='playing'; room[9]='play'; room[8]=new Date();
    rsh.getRange(roomRow,1,1,11).setValues([room]);
    return { videoId:song[2], title:song[3], requestedBy:song[6] };
  } finally { lock.releaseLock(); }
}

function removeQueuedSong(roomCode, id) {
  const sh = sheet_(KP.SHEETS.QUEUE), vals = sh.getDataRange().getValues();
  const idx = vals.findIndex((r,i) => i > 0 && r[0] === id && r[1] === roomCode && r[8] === 'queued');
  if (idx < 0) throw new Error('ไม่พบเพลงในคิว');
  sh.deleteRow(idx+1);
  return {ok:true};
}

function adminStats() {
  const rooms = sheet_(KP.SHEETS.ROOMS).getDataRange().getValues().slice(1);
  const queue = sheet_(KP.SHEETS.QUEUE).getDataRange().getValues().slice(1);
  return { rooms: rooms.length, queued: queue.filter(r=>r[8]==='queued').length };
}

/* helpers */
function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) sh.appendRow(headers);
  return sh;
}
function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('ยังไม่ได้ตั้งค่าฐานข้อมูล กรุณารัน setupProject()');
  return active;
}
function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต ' + name + ' กรุณารัน setupProject()');
  return sh;
}
function findRoomRow_(code) {
  if (!code) return 0;
  const vals = sheet_(KP.SHEETS.ROOMS).getDataRange().getValues();
  const i = vals.findIndex((r,n)=>n>0 && String(r[0])===String(code).toUpperCase());
  return i < 0 ? 0 : i+1;
}
function getRoom_(code) {
  const row = findRoomRow_(code);
  if (!row) return null;
  const r = sheet_(KP.SHEETS.ROOMS).getRange(row,1,1,11).getValues()[0];
  return { roomCode:r[0], hostName:r[2], currentVideoId:r[3], currentTitle:r[4], currentBy:r[5], status:r[6], volume:r[7], updatedAt:r[8], lastCommand:r[9], commandAt:r[10] };
}
function randomCode_() {
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let out='';
  for(let i=0;i<KP.ROOM_CODE_LENGTH;i++) out += chars[Math.floor(Math.random()*chars.length)];
  return out;
}
