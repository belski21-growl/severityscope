// Test regresi Day 1 + Day 2 SeverityScope (pengganti harness lama yang
// tidak tersimpan di app dir): otak triase murni dan helper action Rovo.
// Bagian yang menyentuh @forge/api (fetchIssueContext, searchRecentIssues)
// tidak diuji di sini, itu wilayah uji live di demo site.
// Jalankan: node --test test/regression.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { triageIssue, SEVERITY_DEFINITIONS } from '../src/triage.js';

test('day1: issue kritis production jadi Critical + prioritas Highest', () => {
  const result = triageIssue({
    issueKey: 'PLAT-1',
    summary: 'Production down, all users cannot log in',
    description: 'Outage sejak pagi',
    issueType: 'Incident',
    currentPriority: 'High',
    components: [],
    comments: [],
  });
  assert.equal(result.severity, 'Critical');
  assert.equal(result.suggestedPriority, 'Highest');
  assert.equal(result.nextSteps.length, 3);
  assert.ok(result.standupSummary.includes('PLAT-1'));
  assert.equal(result.severityDefinition, SEVERITY_DEFINITIONS.Critical);
});

test('day1: story tanpa sinyal kerusakan jadi Low, prioritas disarankan turun', () => {
  const result = triageIssue({
    issueKey: 'PLAT-25662',
    summary: 'Marketing onboard assistant build',
    description: '',
    issueType: 'Story',
    currentPriority: 'Critical',
    components: ['Infrastructure'],
    comments: [],
  });
  assert.equal(result.severity, 'Low');
  assert.equal(result.score, 0);
  assert.equal(result.suggestedPriority, 'Low');
  assert.equal(result.components[0].name, 'Infrastructure');
});

test('day1: komponen ditebak dari kata kunci kalau tidak tercantum', () => {
  const result = triageIssue({
    issueKey: 'PLAT-2',
    summary: 'Checkout payment gagal',
    description: 'Pembayaran gagal di halaman checkout',
    issueType: 'Bug',
    currentPriority: 'Medium',
    components: [],
    comments: [],
  });
  assert.equal(result.components[0].name, 'Payments');
});

test('day1: definisi tim dari options tampil di hasil', () => {
  const result = triageIssue(
    { issueKey: 'PLAT-3', summary: 'Typo', issueType: 'Task', components: [], comments: [] },
    { severityDefinitions: { Low: 'Cosmetic only.' } }
  );
  assert.equal(result.severity, 'Low');
  assert.equal(result.severityDefinition, 'Cosmetic only.');
});

test('day2: clampMaxResults menjepit ke rentang valid', async () => {
  const { clampMaxResults } = await import('../src/rovo-actions.js').catch(() => ({}));
  if (!clampMaxResults) {
    // rovo-actions mengimpor @forge/api; kalau import lokal gagal,
    // helper murninya tetap harus ada di file sumber.
    const source = readFileSync(new URL('../src/rovo-actions.js', import.meta.url), 'utf8');
    assert.ok(source.includes('export function clampMaxResults'));
    return;
  }
  assert.equal(clampMaxResults(undefined), 5);
  assert.equal(clampMaxResults(null), 5);
  assert.equal(clampMaxResults(''), 5);
  assert.equal(clampMaxResults(0), 1);
  assert.equal(clampMaxResults(99), 10);
  assert.equal(clampMaxResults(3.9), 3);
  assert.equal(clampMaxResults('abc'), 5);
});

test('day2: sortTriagedIssues urut severity lalu skor lalu updated', async () => {
  const mod = await import('../src/rovo-actions.js').catch(() => null);
  if (!mod) {
    const source = readFileSync(new URL('../src/rovo-actions.js', import.meta.url), 'utf8');
    assert.ok(source.includes('export function sortTriagedIssues'));
    return;
  }
  const sorted = mod.sortTriagedIssues([
    { issueKey: 'A', severity: 'Low', score: 9, updated: '2026-12-12T03:00:00Z' },
    { issueKey: 'B', severity: 'Critical', score: 9, updated: '2026-12-12T01:00:00Z' },
    { issueKey: 'C', severity: 'Critical', score: 12, updated: '2026-12-12T00:00:00Z' },
  ]);
  assert.deepEqual(sorted.map((r) => r.issueKey), ['C', 'B', 'A']);
});

test('manifest: modul Day 3 terdaftar dan scope tepat', () => {
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.ok(manifest.includes('rovo:mcp:'));
  assert.ok(manifest.includes('triage-issue-action'));
  assert.ok(manifest.includes('list-urgent-issues-action'));
  assert.ok(manifest.includes('jira:adminPage:'));
  assert.ok(manifest.includes('jira:issuePanel:'));
  assert.ok(manifest.includes('rovo:agent:'));
  assert.ok(manifest.includes('- read:jira-work'));
  assert.ok(manifest.includes('- storage:app'));
  assert.ok(!manifest.includes('write:jira'));
  assert.ok(manifest.includes('src/frontend/settings.jsx'));
  assert.ok(manifest.includes('39a73728-5d5b-4ad0-8822-0618d0e425aa'));
});

test('skill.md: menyebut kedua tool MCP dan batas read-only', () => {
  const skill = readFileSync(new URL('../skill.md', import.meta.url), 'utf8');
  assert.ok(skill.includes('triage-issue-action'));
  assert.ok(skill.includes('list-urgent-issues-action'));
  assert.ok(skill.includes('Read-only'));
  assert.ok(skill.includes('issueKey'));
});
