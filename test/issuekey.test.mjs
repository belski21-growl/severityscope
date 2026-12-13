// Test regresi penolakan issueKey (13 Des 2026).
//
// Bukti pemicu: uji MCP eksternal live 13 Des 2026 11:47 WIB,
// panggilan triage tanpa issueKey TIDAK ditolak, malah balas
// issueKey UNKNOWN severity Low, padahal skill.md menjanjikan
// penolakan. Test ini mengunci perilaku yang benar di semua
// permukaan: otak triase (triageIssue), layanan riwayat
// (triageWithHistory), dan action Rovo/MCP (triageIssueAction).
// Jalankan: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { triageIssue, assertValidIssueKey, isValidIssueKey } from '../src/triage.js';
import { triageWithHistory } from '../src/triage-service.js';

const INVALID_KEYS = [
  undefined,
  null,
  '',
  '   ',
  'UNKNOWN',
  'PLAT',
  'PLAT-',
  '-123',
  'PLAT-abc',
  'PLAT 123',
  'PLAT/123',
  '123-456',
  123,
  {},
  [],
];

test('issuekey: assertValidIssueKey menolak kosong dan format salah', () => {
  for (const key of INVALID_KEYS) {
    assert.throws(
      () => assertValidIssueKey(key),
      /issueKey/,
      `harus menolak ${JSON.stringify(key)}`
    );
    assert.equal(isValidIssueKey(key), false);
  }
});

test('issuekey: assertValidIssueKey menerima dan menormalisasi key valid', () => {
  assert.equal(assertValidIssueKey('PLAT-25662'), 'PLAT-25662');
  assert.equal(assertValidIssueKey('  plat-25662 '), 'PLAT-25662');
  assert.equal(assertValidIssueKey('PROJ-123'), 'PROJ-123');
  assert.equal(isValidIssueKey('PLAT-25662'), true);
});

test('issuekey: triageIssue tanpa issueKey valid adalah error, bukan UNKNOWN Low', () => {
  for (const key of INVALID_KEYS) {
    assert.throws(
      () => triageIssue({ issueKey: key, summary: 'Typo', components: [], comments: [] }),
      /issueKey/,
      `harus menolak ${JSON.stringify(key)}`
    );
  }
  assert.throws(() => triageIssue({}), /issueKey/);
  assert.throws(() => triageIssue(null), /issueKey/);
  assert.throws(() => triageIssue(undefined), /issueKey/);
});

test('issuekey: triageIssue dengan key valid tetap jalan', () => {
  const result = triageIssue({
    issueKey: 'PLAT-25662',
    summary: 'Marketing onboard assistant build',
    issueType: 'Story',
    currentPriority: 'Critical',
    components: ['Infrastructure'],
    comments: [],
  });
  assert.equal(result.issueKey, 'PLAT-25662');
  assert.equal(result.severity, 'Low');
});

test('issuekey: triageWithHistory menolak konteks tanpa key valid sebelum storage', async () => {
  let storeTouched = false;
  const store = {
    getSettings: async () => { storeTouched = true; return undefined; },
    getHistory: async () => { storeTouched = true; return []; },
    saveTriage: async () => { storeTouched = true; return []; },
  };
  await assert.rejects(() => triageWithHistory({}, store), /issueKey/);
  await assert.rejects(() => triageWithHistory({ issueKey: 'UNKNOWN' }, store), /issueKey/);
  await assert.rejects(() => triageWithHistory(null, store), /issueKey/);
  assert.equal(storeTouched, false);
});

test('issuekey: action Rovo/MCP menolak panggilan tanpa issueKey valid', async () => {
  const mod = await import('../src/rovo-actions.js').catch(() => null);
  if (!mod) {
    // Import lokal bisa gagal karena @forge/api; dalam kasus itu
    // perilaku penolakan tetap terkunci lewat triageIssue dan
    // triageWithHistory di atas, plus cek sumber di bawah.
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('../src/rovo-actions.js', import.meta.url), 'utf8');
    assert.ok(source.includes('assertValidIssueKey(input.issueKey)'));
    assert.ok(!source.includes('input.context'));
    return;
  }
  await assert.rejects(() => mod.triageIssueAction({}), /issueKey/);
  await assert.rejects(() => mod.triageIssueAction(), /issueKey/);
  await assert.rejects(() => mod.triageIssueAction({ issueKey: '' }), /issueKey/);
  await assert.rejects(() => mod.triageIssueAction({ issueKey: '   ' }), /issueKey/);
  await assert.rejects(() => mod.triageIssueAction({ issueKey: 'bukan-key' }), /issueKey/);
  // Jalur pintas context lama tidak boleh hidup lagi: konteks kosong
  // dari pemanggil bukan alasan buat mentriase UNKNOWN.
  await assert.rejects(() => mod.triageIssueAction({ context: {} }), /issueKey/);
  await assert.rejects(
    () => mod.triageIssueAction({ context: { summary: 'Typo', components: [], comments: [] } }),
    /issueKey/
  );
});
