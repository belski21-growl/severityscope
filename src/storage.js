// SeverityScope - lapisan penyimpanan (Day 3).
//
// File ini MURNI dari sisi platform: backend penyimpanan disuntikkan dari
// luar (parameter `backend` dengan method get/set/delete), jadi logika
// riwayat, umpan balik, cache, dan pengaturan bisa diuji lokal dengan
// mock tanpa Forge runtime. Backend aslinya ada di ./kvs-backend.js
// (Forge Key-Value Storage lewat paket @forge/kvs, scope storage:app).
//
// Yang disimpan:
// - Riwayat triase per issue, kunci "triage-history:<ISSUE-KEY>".
//   Isinya daftar record, paling baru di depan, dibatasi HISTORY_LIMIT.
//   Satu record: { id, issueKey, issueUpdated, settingsFingerprint,
//   triagedAt, result, feedback: { up: [accountId], down: [accountId] } }
// - Pengaturan definisi severity tim, kunci "settings:severity-definitions".
//   Isinya { Critical, High, Medium, Low } teks bebas per level.
//
// Kenapa riwayat disimpan: (1) panel bisa menampilkan triase terakhir
// tanpa hitung ulang kalau issue belum berubah (cache), (2) umpan balik
// jempol menempel ke record yang dinilai, (3) ada bukti pemakaian
// berulang yang bisa ditunjukkan, bukan cuma satu klik demo.

import { SEVERITY_DEFINITIONS } from './triage.js';

export const HISTORY_LIMIT = 20;
export const SEVERITY_LEVELS = ['Critical', 'High', 'Medium', 'Low'];
export const MAX_DEFINITION_LENGTH = 500;

export function historyKey(issueKey) {
  return `triage-history:${String(issueKey || '').trim().toUpperCase()}`;
}

export const SETTINGS_KEY = 'settings:severity-definitions';

// Sidik jari pengaturan: cache hanya valid kalau definisi severity yang
// dipakai saat triase sama dengan definisi sekarang. Kalau admin mengubah
// definisi, triase lama tidak boleh disajikan sebagai hasil baru.
export function settingsFingerprint(definitions) {
  const normalized = normalizeDefinitions(definitions);
  return SEVERITY_LEVELS.map((level) => `${level}=${normalized[level]}`).join('|');
}

// Rapikan definisi dari sumber mana pun (storage, form pengaturan):
// hanya 4 level dikenal, teks dipangkas, kosong atau bukan string
// diganti definisi default. Fungsi ini tidak pernah melempar error,
// supaya pengaturan rusak tidak bisa menjatuhkan triase.
export function normalizeDefinitions(input) {
  const source = input && typeof input === 'object' ? input : {};
  const normalized = {};
  SEVERITY_LEVELS.forEach((level) => {
    const raw = typeof source[level] === 'string' ? source[level].trim() : '';
    normalized[level] = raw
      ? raw.slice(0, MAX_DEFINITION_LENGTH)
      : SEVERITY_DEFINITIONS[level];
  });
  return normalized;
}

// Backend in-memory buat test dan fallback lokal. Bentuknya sama dengan
// backend KVS: get(key) -> nilai atau undefined, set(key, nilai),
// delete(key).
export function createMemoryBackend() {
  const data = new Map();
  return {
    async get(key) {
      return data.has(key) ? structuredClone(data.get(key)) : undefined;
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
    async delete(key) {
      data.delete(key);
    },
  };
}

export function createStore(backend) {
  if (!backend || typeof backend.get !== 'function' || typeof backend.set !== 'function') {
    throw new Error('createStore requires a backend with get and set methods.');
  }

  async function getHistory(issueKey) {
    const stored = await backend.get(historyKey(issueKey));
    return Array.isArray(stored) ? stored : [];
  }

  async function getLatestTriage(issueKey) {
    const history = await getHistory(issueKey);
    return history.length > 0 ? history[0] : null;
  }

  // Simpan record triase baru di depan riwayat, pangkas ke HISTORY_LIMIT.
  async function saveTriage(record) {
    const history = await getHistory(record.issueKey);
    const next = [record, ...history].slice(0, HISTORY_LIMIT);
    await backend.set(historyKey(record.issueKey), next);
    return next;
  }

  // Umpan balik jempol atas/bawah untuk satu record triase.
  // Satu akun satu suara: suara sama yang diulang tidak menggandakan,
  // suara berlawanan memindahkan suara. Mengembalikan ringkasan suara
  // terbaru, atau null kalau record tidak ditemukan.
  async function addFeedback(issueKey, triageId, vote, accountId) {
    if (vote !== 'up' && vote !== 'down') {
      throw new Error('vote must be "up" or "down".');
    }
    const voter = accountId || 'anonymous';
    const history = await getHistory(issueKey);
    const record = history.find((entry) => entry.id === triageId);
    if (!record) return null;

    const feedback = record.feedback || { up: [], down: [] };
    const other = vote === 'up' ? 'down' : 'up';
    feedback[other] = (feedback[other] || []).filter((id) => id !== voter);
    if (!(feedback[vote] || []).includes(voter)) {
      feedback[vote] = [...(feedback[vote] || []), voter];
    }
    record.feedback = feedback;
    await backend.set(historyKey(issueKey), history);
    return summarizeFeedback(record, voter);
  }

  async function getSettings() {
    const stored = await backend.get(SETTINGS_KEY);
    return normalizeDefinitions(stored);
  }

  async function saveSettings(definitions) {
    const normalized = normalizeDefinitions(definitions);
    await backend.set(SETTINGS_KEY, normalized);
    return normalized;
  }

  return {
    getHistory,
    getLatestTriage,
    saveTriage,
    addFeedback,
    getSettings,
    saveSettings,
  };
}

// Ringkasan suara buat ditampilkan: jumlah jempol atas/bawah dan suara
// user yang sedang melihat (kalau ada).
export function summarizeFeedback(record, accountId) {
  const feedback = (record && record.feedback) || { up: [], down: [] };
  const up = Array.isArray(feedback.up) ? feedback.up : [];
  const down = Array.isArray(feedback.down) ? feedback.down : [];
  let myVote = null;
  if (accountId && up.includes(accountId)) myVote = 'up';
  if (accountId && down.includes(accountId)) myVote = 'down';
  return { up: up.length, down: down.length, myVote };
}
