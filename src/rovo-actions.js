// SeverityScope - handler action Rovo (Day 2).
//
// Agen Rovo memanggil dua action di file ini. Keduanya memakai otak triase
// yang SAMA dengan panel issue (Day 1): fungsi murni triageIssue di
// ./triage.js, dan konteks issue dibaca dengan helper yang sama dari
// ./jira-context.js. Tidak ada logika triase kedua di sini; file ini
// hanya (1) menerima input dari agen, (2) mengumpulkan konteks dari Jira,
// (3) memanggil triageIssue, (4) membentuk jawaban buat agen.
//
// Action yang didefinisikan di manifest.yml:
// - triage-issue-action  -> triageIssueAction(payload)
//   Input: issueKey (string, wajib). Dipakai kalau user menyebut satu
//   issue, contoh "Triase issue PROJ-123".
// - list-urgent-issues-action -> listUrgentIssuesAction(payload)
//   Input: maxResults (integer, opsional, default 5, maksimal 10).
//   Dipakai kalau user tanya issue paling mendesak hari ini.
//
// Handler action menerima payload berisi input action secara langsung
// (payload.issueKey, payload.maxResults), sesuai pola tutorial resmi
// Atlassian "Build a Rovo Agent hello world app".
//
// Keamanan: semua panggilan Jira API memakai api.asUser(), jadi yang
// dibaca hanya data yang memang bisa dilihat user yang bertanya ke agen.
// Scope yang dibutuhkan: read:jira-work (sudah ada di manifest.yml,
// tidak ada scope baru).

import api, { route } from '@forge/api';
import { triageIssue, assertValidIssueKey, isValidIssueKey } from './triage.js';
import { triageWithHistory } from './triage-service.js';
import { getStore } from './kvs-backend.js';
import { fetchIssueContext, normalizeIssue } from './jira-context.js';

// Label wajib: hasil triase adalah saran, bukan vonis. Agen diminta
// menampilkannya di setiap jawaban (lihat prompt agen di manifest.yml).
export const TRIAGE_DISCLAIMER =
  'This is an automatic suggestion from SeverityScope based on deterministic rules (not AI). The final decision stays with the team.';

// Urutan severity buat pengurutan daftar mendesak: makin besar makin genting.
export const SEVERITY_RANK = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export function severityRank(severity) {
  return SEVERITY_RANK[severity] || 0;
}

// Berapa issue yang dinilai sekaligus buat daftar mendesak. Batas atas
// dijaga kecil supaya jawaban action tetap di bawah batas ukuran data
// Rovo (5 MB) dan agen tidak menunggu terlalu lama.
export const URGENT_FETCH_LIMIT = 20;
export const URGENT_DEFAULT_COUNT = 5;
export const URGENT_MAX_COUNT = 10;

// Normalisasi jumlah yang diminta agen: bukan angka atau di luar rentang
// dijepit ke rentang yang valid, bukan ditolak, supaya agen tidak macet
// cuma karena salah format angka.
export function clampMaxResults(value) {
  // Kosong (tidak diisi agen) berarti default; Number(null) adalah 0
  // dan Number('') adalah 0, jadi keduanya harus dicek eksplisit sebelum
  // koersi supaya tidak salah dijepit ke 1.
  if (value === undefined || value === null || value === '') return URGENT_DEFAULT_COUNT;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return URGENT_DEFAULT_COUNT;
  const floored = Math.floor(parsed);
  if (floored < 1) return 1;
  if (floored > URGENT_MAX_COUNT) return URGENT_MAX_COUNT;
  return floored;
}

// JQL buat "issue paling mendesak hari ini": issue yang belum selesai
// (resolution kosong) dan diperbarui dalam 24 jam terakhir, paling baru
// dulu. Batas 24 jam, bukan "hari kalender", supaya hasilnya konsisten
// di semua zona waktu.
export function buildRecentIssuesJql() {
  return 'resolution = Unresolved AND updated >= -1d ORDER BY updated DESC';
}

// Field yang diambil dari hasil pencarian JQL. Sama dengan yang dibaca
// panel (lihat normalizeIssue) ditambah updated buat pengurutan.
export const ISSUE_SEARCH_FIELDS = [
  'summary',
  'description',
  'issuetype',
  'priority',
  'components',
  'labels',
  'issuelinks',
  'comment',
  'created',
  'updated',
];

export function searchRequestBody(maxResults) {
  return {
    jql: buildRecentIssuesJql(),
    maxResults,
    fields: ISSUE_SEARCH_FIELDS,
  };
}

// Urutkan hasil triase dari yang paling mendesak: severity dulu, lalu
// skor triase, lalu yang paling baru diperbarui. Fungsi murni supaya
// bisa diuji tanpa network.
export function sortTriagedIssues(results) {
  return [...results].sort((a, b) => {
    const rankDiff = severityRank(b.severity) - severityRank(a.severity);
    if (rankDiff !== 0) return rankDiff;
    const scoreDiff = (b.score || 0) - (a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const updatedA = a.updated || '';
    const updatedB = b.updated || '';
    if (updatedA < updatedB) return 1;
    if (updatedA > updatedB) return -1;
    return 0;
  });
}

// Ambil issue terbaru yang belum selesai dari Jira, lalu normalisasi
// dengan helper yang sama dengan panel. updated diteruskan supaya hasil
// bisa diurutkan berdasarkan kebaruan.
async function searchRecentIssues(maxResults) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/search/jql`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(searchRequestBody(maxResults)),
    }
  );
  if (!response.ok) {
    throw new Error(`Failed to search recent issues in Jira (HTTP ${response.status}).`);
  }
  const data = await response.json();
  return (data.issues || []).map((issue) => normalizeIssue(issue));
}

// Ringkasan siap tampil buat agen: satu blok teks datar berisi semua
// nilai kunci, supaya agen tinggal mengutip dan tidak menafsir ulang
// field bersarang (sebab komponen Rovo beda dari panel di Day 3).
export function formatTriageDisplay(result) {
  const lines = [
    `Triage result for ${result.issueKey} - ${result.summary || 'no title'}`,
    `Severity: ${result.severity}. ${result.severityReason}`,
    `Suggested priority: ${result.suggestedPriority}. ${result.priorityReason}`,
    `Component: ${result.componentSummary || (result.components || []).map((c) => c.name).join(', ')}`,
    'Next steps:',
    ...(result.nextSteps || []).map((step, i) => `${i + 1}. ${step}`),
    `Standup summary: ${result.standupSummary}`,
  ];
  if (result.fromCache) lines.push('Note: stored result, the issue has not changed since the last triage.');
  if (typeof result.historyCount === 'number') lines.push(`This issue has been triaged ${result.historyCount} time(s).`);
  return lines.join('\n');
}

// Action 1: triase satu issue berdasarkan key-nya.
// issueKey kosong, hilang, atau formatnya tidak valid ditolak dengan
// error jelas (di MCP tampil sebagai isError), sesuai janji skill.md.
// Jalur pintas "context dari pemanggil" sengaja dibuang 13 Des 2026:
// uji MCP live membuktikan panggilan tanpa issueKey bisa lolos jadi
// triase UNKNOWN severity Low lewat jalur itu. Handler selalu
// mengambil konteksnya sendiri dari Jira API.
export async function triageIssueAction(payload) {
  const input = payload || {};
  const issueKey = assertValidIssueKey(input.issueKey);
  const context = await fetchIssueContext(issueKey);
  // Day 3: lewat layanan riwayat/cache yang sama dengan panel, jadi
  // triase dari Rovo/MCP tercatat di riwayat yang sama dan hasil
  // tersimpan dipakai lagi kalau issue belum berubah.
  const result = await triageWithHistory(context, getStore(), {});
  return { ...result, displaySummary: formatTriageDisplay(result), disclaimer: TRIAGE_DISCLAIMER };
}

// Action 2: daftar issue paling mendesak hari ini.
// Ambil sampai URGENT_FETCH_LIMIT issue terbaru, triase semuanya dengan
// otak yang sama, urutkan dari yang paling mendesak, kembalikan paling
// banyak maxResults teratas.
export async function listUrgentIssuesAction(payload) {
  const input = payload || {};
  const maxResults = clampMaxResults(input.maxResults);

  const contexts = await searchRecentIssues(URGENT_FETCH_LIMIT);
  // Definisi severity tim (Day 3) ikut dipakai di daftar mendesak.
  // Daftar ini tidak menulis riwayat per issue: riwayat hanya untuk
  // triase satu issue yang diminta eksplisit, supaya 20 tulisan
  // sekaligus tidak membanjiri storage tiap pertanyaan daftar.
  let definitions;
  try {
    definitions = await getStore().getSettings();
  } catch (err) {
    definitions = undefined;
  }
  // Issue tanpa key valid dari hasil pencarian dilewati, bukan
  // ditriase jadi UNKNOWN (triageIssue sekarang menolaknya).
  const triaged = contexts.filter((context) => isValidIssueKey(context.issueKey)).map((context) => {
    const result = triageIssue(context, { severityDefinitions: definitions });
    return { ...result, updated: context.updated || '' };
  });
  const sorted = sortTriagedIssues(triaged);
  const top = sorted.slice(0, maxResults);

  return {
    issues: top,
    totalTriaged: triaged.length,
    totalFetched: contexts.length,
    requestedCount: maxResults,
    windowDescription: 'Unresolved issues updated in the last 24 hours.',
    note: triaged.length === 0
      ? 'No unresolved issue was updated in the last 24 hours.'
      : '',
    disclaimer: TRIAGE_DISCLAIMER,
  };
}
