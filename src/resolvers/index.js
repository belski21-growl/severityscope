import Resolver from '@forge/resolver';
import { assertValidIssueKey } from '../triage.js';
import { triageWithHistory } from '../triage-service.js';
import { getStore } from '../kvs-backend.js';
import { summarizeFeedback } from '../storage.js';
import { fetchIssueContext } from '../jira-context.js';

export { fetchIssueContext, normalizeIssue } from '../jira-context.js';

// Resolver ini pintu masuk panel issue (Day 1). Agen Rovo (Day 2) dan
// tool MCP (Day 3) masuk lewat src/rovo-actions.js, tapi ketiganya
// memakai otak yang sama (../triage.js) dan jalur baca issue yang sama
// (../jira-context.js), jadi hasil triase konsisten di semua permukaan.
//
// Keamanan: semua panggilan Jira API memakai api.asUser(), jadi yang
// dibaca hanya data yang memang bisa dilihat user yang membuka panel.
// Scope yang dibutuhkan: read:jira-work (lihat manifest.yml).

const resolver = new Resolver();

resolver.define('triageIssue', async (req) => {
  const payload = req.payload || {};
  const accountId = (req.context && req.context.accountId) || null;

  // Panel hanya mengirim issue key; resolver yang mengambil datanya
  // dari Jira API, lalu triase lewat layanan riwayat/cache (Day 3):
  // hasil tersimpan dipakai lagi kalau issue belum berubah.
  // issueKey kosong atau formatnya tidak valid ditolak di sini juga,
  // sama seperti Rovo/MCP (satu otak, satu aturan). Jalur pintas
  // "context dari pemanggil" dibuang 13 Des 2026 sesudah uji MCP
  // live membuktikan panggilan tanpa issueKey bisa jadi triase
  // UNKNOWN severity Low.
  const issueKey = assertValidIssueKey(payload.issueKey);
  const context = await fetchIssueContext(issueKey);
  return triageWithHistory(context, getStore(), { accountId });
});

// Umpan balik jempol atas/bawah dari panel (Day 3). Suara menempel ke
// record triase yang sedang ditampilkan (triageId), satu akun satu
// suara. Ini jalur koreksi manusia atas saran otomatis, bukan tulisan
// ke issue: tidak ada field Jira yang diubah.
resolver.define('submitFeedback', async (req) => {
  const payload = req.payload || {};
  const accountId = (req.context && req.context.accountId) || null;
  if (!payload.issueKey || !payload.triageId || !payload.vote) {
    throw new Error('submitFeedback requires issueKey, triageId, and vote.');
  }
  const summary = await getStore().addFeedback(
    payload.issueKey,
    payload.triageId,
    payload.vote,
    accountId
  );
  if (!summary) {
    throw new Error('Triage record not found. Triage this issue again first.');
  }
  return summary;
});

// Riwayat triase satu issue buat panel: berapa kali ditriase dan hasil
// terakhirnya, tanpa menghitung ulang.
resolver.define('getTriageHistory', async (req) => {
  const payload = req.payload || {};
  const accountId = (req.context && req.context.accountId) || null;
  const issueKey = assertValidIssueKey(payload.issueKey);
  const history = await getStore().getHistory(issueKey);
  const latest = history.length > 0 ? history[0] : null;
  return {
    historyCount: history.length,
    latest: latest
      ? {
        triageId: latest.id,
        triagedAt: latest.triagedAt,
        severity: latest.result.severity,
        score: latest.result.score,
        feedback: summarizeFeedback(latest, accountId),
      }
      : null,
  };
});

// Pengaturan definisi severity tim (Day 3), dipakai halaman admin.
// getSettings mengembalikan definisi efektif (default kalau belum
// pernah diatur), saveSettings menyimpan dan mengembalikan hasil
// normalisasi supaya halaman menampilkan persis yang tersimpan.
resolver.define('getSettings', async () => {
  const definitions = await getStore().getSettings();
  return { definitions };
});

resolver.define('saveSettings', async (req) => {
  const payload = req.payload || {};
  const definitions = await getStore().saveSettings(payload.definitions || {});
  return { definitions };
});

export const handler = resolver.getDefinitions();
