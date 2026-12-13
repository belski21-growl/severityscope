// English output regression (13 Dec 2026 rename to SeverityScope).
// Codegeist rules require all submission materials in English, so
// triage output, display text, disclaimer, refusal errors, and the
// manifest and frontend strings must not contain Indonesian UI
// text. Indonesian keywords stay in the input keyword lists on
// purpose: issues written in Indonesian should still be detected.
// The check below uses English sample contexts and scans only the
// generated output strings, not the quoted input keywords.
// Run: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { triageIssue, assertValidIssueKey, SEVERITY_DEFINITIONS } from '../src/triage.js';

const INDONESIAN_MARKERS = [
  'tidak', 'yang', 'dengan', 'untuk', 'issue ini', 'sudah', 'belum',
  'langkah berikut', 'ringkasan', 'prioritas', 'komponen', 'saran',
  'ditriase', 'tersimpan', 'menurut definisi', 'tanpa judul',
  'belum terpetakan', 'tercantum', 'komentar', 'pengguna',
  'keputusan akhir', 'ditolak', 'butuh', 'gagal', 'membantu',
  'kurang tepat', 'pengaturan', 'simpan', 'memuat', 'menganalisis',
];

function assertEnglish(label, text) {
  const lower = String(text).toLowerCase();
  for (const marker of INDONESIAN_MARKERS) {
    assert.ok(!lower.includes(marker), `${label} still contains Indonesian marker "${marker}": ${text}`);
  }
}

const SAMPLES = [
  {
    issueKey: 'PLAT-9001',
    summary: 'Production down, all users cannot log in',
    description: 'Outage since morning, payment fail too.',
    issueType: 'Incident',
    currentPriority: 'Highest',
    components: ['Infrastructure'],
    comments: ['urgent, please handle now'],
    blocksCount: 2,
  },
  {
    issueKey: 'PLAT-9002',
    summary: 'Checkout crash error 500',
    description: 'Regression after yesterday release, no workaround.',
    issueType: 'Bug',
    currentPriority: 'High',
    components: [],
    comments: [],
  },
  {
    issueKey: 'PLAT-25662',
    summary: 'Marketing onboard assistant build',
    description: '',
    issueType: 'Story',
    currentPriority: 'Critical',
    components: ['Infrastructure'],
    comments: [],
  },
  {
    issueKey: 'PLAT-9005',
    summary: 'Typo on the save button',
    description: 'Button text is misspelled.',
    issueType: 'Task',
    currentPriority: 'Low',
    components: [],
    comments: [],
  },
];

test('english: triage output strings are English for every sample', () => {
  for (const sample of SAMPLES) {
    const result = triageIssue(sample);
    assertEnglish('severityReason', result.severityReason);
    assertEnglish('severityDefinition', result.severityDefinition);
    assertEnglish('priorityReason', result.priorityReason);
    assertEnglish('componentSummary', result.componentSummary);
    for (const component of result.components) assertEnglish('component reason', component.reason);
    for (const step of result.nextSteps) assertEnglish('nextStep', step);
    assertEnglish('standupSummary', result.standupSummary);
    for (const signal of result.signals) assertEnglish('signal reason', signal.reason);
  }
});

test('english: default severity definitions are English', () => {
  for (const level of ['Critical', 'High', 'Medium', 'Low']) {
    assertEnglish(`definition ${level}`, SEVERITY_DEFINITIONS[level]);
  }
});

test('english: refusal errors are English', () => {
  assert.throws(() => assertValidIssueKey(''), (err) => {
    assertEnglish('refusal', err.message);
    return /issueKey/.test(err.message);
  });
  assert.throws(() => assertValidIssueKey('not-a-key'), (err) => {
    assertEnglish('invalid key', err.message);
    return /issueKey/.test(err.message);
  });
});

test('english: display summary and disclaimer are English', async () => {
  const mod = await import('../src/rovo-actions.js').catch(() => null);
  if (!mod) {
    const source = readFileSync(new URL('../src/rovo-actions.js', import.meta.url), 'utf8');
    assert.ok(source.includes('Triage result for'));
    assert.ok(source.includes('Suggested priority:'));
    assert.ok(source.includes('Standup summary:'));
    assert.ok(source.includes('automatic suggestion from SeverityScope'));
    return;
  }
  const result = triageIssue(SAMPLES[2]);
  assertEnglish('displaySummary', mod.formatTriageDisplay({ ...result, fromCache: true, historyCount: 3 }));
  assertEnglish('disclaimer', mod.TRIAGE_DISCLAIMER);
});

test('rename: manifest and frontend say SeverityScope, never the old name', () => {
  for (const rel of ['../manifest.yml', '../src/frontend/index.jsx', '../src/frontend/settings.jsx', '../skill.md', '../README.md', '../demo-video-script.md']) {
    const source = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.ok(!source.includes('TriagePilot'), `${rel} still contains the old name`);
    assert.ok(source.includes('SeverityScope'), `${rel} does not contain SeverityScope`);
  }
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.ok(manifest.includes('name: SeverityScope'));
  assert.ok(manifest.includes('title: SeverityScope'));
  assert.ok(manifest.includes('39a73728-5d5b-4ad0-8822-0618d0e425aa'), 'app id must not change');
});
