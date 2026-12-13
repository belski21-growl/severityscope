// SeverityScope - layanan triase dengan riwayat + cache (Day 3).
//
// Satu pintu buat semua permukaan yang mentriase SATU issue: panel
// (resolver), agen Rovo (action), dan tool MCP (action yang sama).
// Alurnya:
// 1. Baca definisi severity tim dari storage (atau default).
// 2. Cek record triase terakhir issue ini. Kalau issue belum berubah
//    sejak triase itu (updated timestamp sama) DAN definisi severity
//    belum berubah, kembalikan hasil tersimpan (fromCache: true)
//    tanpa hitung ulang.
// 3. Kalau berubah, hitung dengan otak yang sama (triageIssue di
//    ./triage.js), simpan record baru ke riwayat, kembalikan hasilnya.
//
// Kegagalan storage tidak boleh menjatuhkan triase: kalau baca/tulis
// riwayat error, triase tetap dihitung dan dikembalikan, hanya tanpa
// cache/riwayat. Itu batas yang disengaja dan dicatat di verdict.

import { triageIssue, assertValidIssueKey } from './triage.js';
import { settingsFingerprint, summarizeFeedback } from './storage.js';

let idCounter = 0;

export function makeTriageId(now) {
  idCounter += 1;
  return `triage-${now.getTime()}-${idCounter}`;
}

// context: konteks issue ternormalisasi (lihat normalizeIssue), wajib
// punya issueKey dan updated buat cache. store: hasil createStore().
// options: { accountId, now } buat ringkasan suara dan jam yang bisa
// disuntikkan di test.
export async function triageWithHistory(context, store, options = {}) {
  // Gerbang yang sama buat panel, Rovo, dan MCP: konteks tanpa
  // issueKey valid ditolak sebelum storage disentuh, tidak pernah
  // jadi record riwayat buat issue UNKNOWN.
  assertValidIssueKey(context && context.issueKey);
  const accountId = options.accountId || null;
  const now = options.now || new Date();

  let definitions;
  try {
    definitions = await store.getSettings();
  } catch (err) {
    definitions = undefined;
  }
  const fingerprint = settingsFingerprint(definitions);

  let history = [];
  try {
    history = await store.getHistory(context.issueKey);
  } catch (err) {
    history = [];
  }
  const latest = history.length > 0 ? history[0] : null;

  const cacheHit = Boolean(
    latest
    && context.updated
    && latest.issueUpdated === context.updated
    && latest.settingsFingerprint === fingerprint
  );

  if (cacheHit) {
    return {
      ...latest.result,
      triageId: latest.id,
      triagedAt: latest.triagedAt,
      fromCache: true,
      historyCount: history.length,
      feedback: summarizeFeedback(latest, accountId),
    };
  }

  const result = triageIssue(context, { severityDefinitions: definitions });
  const record = {
    id: makeTriageId(now),
    issueKey: context.issueKey,
    issueUpdated: context.updated || '',
    settingsFingerprint: fingerprint,
    triagedAt: now.toISOString(),
    result,
    feedback: { up: [], down: [] },
  };

  let historyCount = history.length + 1;
  try {
    const saved = await store.saveTriage(record);
    historyCount = saved.length;
  } catch (err) {
    // Triase tetap dikembalikan walau riwayat gagal disimpan.
  }

  return {
    ...result,
    triageId: record.id,
    triagedAt: record.triagedAt,
    fromCache: false,
    historyCount,
    feedback: summarizeFeedback(record, accountId),
  };
}
