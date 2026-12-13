// Test Day 3 SeverityScope: storage wrapper (mock), cache hit/miss,
// umpan balik, pengaturan, dan layanan triase dengan riwayat.
// Jalankan: node --test test/day3.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createMemoryBackend,
  createStore,
  normalizeDefinitions,
  settingsFingerprint,
  summarizeFeedback,
  HISTORY_LIMIT,
} from '../src/storage.js';
import { triageWithHistory } from '../src/triage-service.js';
import { SEVERITY_DEFINITIONS } from '../src/triage.js';

const baseContext = {
  issueKey: 'PLAT-1',
  summary: 'Login page crash for all users',
  description: 'Production down, cannot log in',
  issueType: 'Bug',
  currentPriority: 'High',
  components: [],
  labels: [],
  comments: [],
  blocksCount: 0,
  blockedByCount: 0,
  updated: '2026-12-12T01:00:00.000Z',
};

test('storage: simpan dan baca riwayat, paling baru di depan', async () => {
  const store = createStore(createMemoryBackend());
  await store.saveTriage({ id: 'a', issueKey: 'PLAT-1', result: { severity: 'Low' }, feedback: { up: [], down: [] } });
  await store.saveTriage({ id: 'b', issueKey: 'PLAT-1', result: { severity: 'High' }, feedback: { up: [], down: [] } });
  const history = await store.getHistory('PLAT-1');
  assert.equal(history.length, 2);
  assert.equal(history[0].id, 'b');
  const latest = await store.getLatestTriage('PLAT-1');
  assert.equal(latest.id, 'b');
  assert.equal(await store.getLatestTriage('PLAT-404'), null);
});

test('storage: riwayat dipangkas ke HISTORY_LIMIT', async () => {
  const store = createStore(createMemoryBackend());
  for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) {
    await store.saveTriage({ id: `r${i}`, issueKey: 'PLAT-2', result: {}, feedback: { up: [], down: [] } });
  }
  const history = await store.getHistory('PLAT-2');
  assert.equal(history.length, HISTORY_LIMIT);
  assert.equal(history[0].id, `r${HISTORY_LIMIT + 4}`);
});

test('storage: issue key tidak peka huruf besar kecil', async () => {
  const store = createStore(createMemoryBackend());
  await store.saveTriage({ id: 'a', issueKey: 'plat-3', result: {}, feedback: { up: [], down: [] } });
  assert.equal((await store.getHistory('PLAT-3')).length, 1);
});

test('feedback: satu akun satu suara, suara berlawanan memindahkan', async () => {
  const store = createStore(createMemoryBackend());
  await store.saveTriage({ id: 'a', issueKey: 'PLAT-1', result: {}, feedback: { up: [], down: [] } });
  let summary = await store.addFeedback('PLAT-1', 'a', 'up', 'user-1');
  assert.deepEqual(summary, { up: 1, down: 0, myVote: 'up' });
  summary = await store.addFeedback('PLAT-1', 'a', 'up', 'user-1');
  assert.deepEqual(summary, { up: 1, down: 0, myVote: 'up' });
  summary = await store.addFeedback('PLAT-1', 'a', 'down', 'user-1');
  assert.deepEqual(summary, { up: 0, down: 1, myVote: 'down' });
  summary = await store.addFeedback('PLAT-1', 'a', 'up', 'user-2');
  assert.deepEqual(summary, { up: 1, down: 1, myVote: 'up' });
});

test('feedback: record tidak ditemukan mengembalikan null, vote salah ditolak', async () => {
  const store = createStore(createMemoryBackend());
  assert.equal(await store.addFeedback('PLAT-1', 'tidak-ada', 'up', 'user-1'), null);
  await assert.rejects(() => store.addFeedback('PLAT-1', 'a', 'sideways', 'user-1'));
});

test('settings: default kalau belum pernah diatur', async () => {
  const store = createStore(createMemoryBackend());
  const settings = await store.getSettings();
  assert.deepEqual(settings, SEVERITY_DEFINITIONS);
});

test('settings: simpan definisi tim, level kosong kembali ke default', async () => {
  const store = createStore(createMemoryBackend());
  const saved = await store.saveSettings({
    Critical: '  Kasir tidak bisa checkout sama sekali.  ',
    High: '',
    Medium: 42,
    Low: 'Typo dan kosmetik.',
    Bogus: 'diabaikan',
  });
  assert.equal(saved.Critical, 'Kasir tidak bisa checkout sama sekali.');
  assert.equal(saved.High, SEVERITY_DEFINITIONS.High);
  assert.equal(saved.Medium, SEVERITY_DEFINITIONS.Medium);
  assert.equal(saved.Low, 'Typo dan kosmetik.');
  assert.equal(saved.Bogus, undefined);
  assert.deepEqual(await store.getSettings(), saved);
});

test('settings: normalizeDefinitions tidak pernah melempar', () => {
  assert.deepEqual(normalizeDefinitions(null), SEVERITY_DEFINITIONS);
  assert.deepEqual(normalizeDefinitions('rusak'), SEVERITY_DEFINITIONS);
  const long = normalizeDefinitions({ Critical: 'x'.repeat(900) });
  assert.equal(long.Critical.length, 500);
});

test('fingerprint: berubah hanya kalau definisi berubah', () => {
  const a = settingsFingerprint(SEVERITY_DEFINITIONS);
  const b = settingsFingerprint({ ...SEVERITY_DEFINITIONS });
  const c = settingsFingerprint({ ...SEVERITY_DEFINITIONS, Critical: 'Definisi lain.' });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('summarizeFeedback: hitungan dan suara saya', () => {
  const record = { feedback: { up: ['u1', 'u2'], down: ['u3'] } };
  assert.deepEqual(summarizeFeedback(record, 'u3'), { up: 2, down: 1, myVote: 'down' });
  assert.deepEqual(summarizeFeedback(record, 'u9'), { up: 2, down: 1, myVote: null });
  assert.deepEqual(summarizeFeedback(null, null), { up: 0, down: 0, myVote: null });
});

test('service: triase pertama dihitung dan tersimpan, kedua dari cache', async () => {
  const store = createStore(createMemoryBackend());
  const first = await triageWithHistory(baseContext, store, { accountId: 'user-1' });
  assert.equal(first.fromCache, false);
  assert.equal(first.historyCount, 1);
  assert.ok(first.triageId);
  assert.equal(first.severity, 'Critical');

  const second = await triageWithHistory(baseContext, store, { accountId: 'user-1' });
  assert.equal(second.fromCache, true);
  assert.equal(second.triageId, first.triageId);
  assert.equal(second.historyCount, 1);
  assert.equal(second.severity, first.severity);
});

test('service: issue berubah (updated beda) berarti cache miss', async () => {
  const store = createStore(createMemoryBackend());
  await triageWithHistory(baseContext, store, {});
  const changed = { ...baseContext, updated: '2026-12-12T02:00:00.000Z', summary: 'Typo di halaman login' };
  const result = await triageWithHistory(changed, store, {});
  assert.equal(result.fromCache, false);
  assert.equal(result.historyCount, 2);
});

test('service: definisi severity berubah berarti cache miss dan definisi baru tampil', async () => {
  const store = createStore(createMemoryBackend());
  const first = await triageWithHistory(baseContext, store, {});
  assert.equal(first.severityDefinition, SEVERITY_DEFINITIONS.Critical);
  await store.saveSettings({ Critical: 'Kasir tidak bisa checkout sama sekali.' });
  const second = await triageWithHistory(baseContext, store, {});
  assert.equal(second.fromCache, false);
  assert.equal(second.severityDefinition, 'Kasir tidak bisa checkout sama sekali.');
  assert.equal(second.historyCount, 2);
});

test('service: umpan balik menempel dan terbaca di triase cache berikutnya', async () => {
  const store = createStore(createMemoryBackend());
  const first = await triageWithHistory(baseContext, store, { accountId: 'user-1' });
  await store.addFeedback('PLAT-1', first.triageId, 'up', 'user-1');
  const second = await triageWithHistory(baseContext, store, { accountId: 'user-1' });
  assert.equal(second.fromCache, true);
  assert.deepEqual(second.feedback, { up: 1, down: 0, myVote: 'up' });
});

test('service: storage error tidak menjatuhkan triase', async () => {
  const brokenStore = {
    async getSettings() { throw new Error('kvs down'); },
    async getHistory() { throw new Error('kvs down'); },
    async saveTriage() { throw new Error('kvs down'); },
  };
  const result = await triageWithHistory(baseContext, brokenStore, {});
  assert.equal(result.severity, 'Critical');
  assert.equal(result.fromCache, false);
});

test('service: tanpa updated tidak pernah cache hit', async () => {
  const store = createStore(createMemoryBackend());
  const noUpdated = { ...baseContext, updated: '' };
  await triageWithHistory(noUpdated, store, {});
  const second = await triageWithHistory(noUpdated, store, {});
  assert.equal(second.fromCache, false);
  assert.equal(second.historyCount, 2);
});
