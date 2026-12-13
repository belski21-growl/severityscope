// Test Day 4 SeverityScope: regresi komponen Rovo vs panel + 5 sample
// issue buat uji lokal dan acuan uji live di demo site.
// Jalankan: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { triageIssue } from '../src/triage.js';

// Lima sample issue beragam severity. Di demo site, cari issue PLAT
// yang mirip tiap baris ini (atau pakai PLAT-25662 buat sample Low),
// lalu bandingkan hasil panel/Rovo dengan kolom expect di bawah.
export const SAMPLE_ISSUES = [
  {
    name: 'Critical: production mati, semua pengguna kena',
    context: {
      issueKey: 'PLAT-9001',
      summary: 'Production down, all users cannot log in',
      description: 'Outage sejak pagi, payment fail juga.',
      issueType: 'Incident',
      currentPriority: 'Highest',
      components: ['Infrastructure'],
      comments: ['urgent, segera ditangani'],
      blocksCount: 2,
    },
    expect: { severity: 'Critical', suggestedPriority: 'Highest', component: 'Infrastructure' },
  },
  {
    name: 'High: fitur utama crash tanpa workaround',
    context: {
      issueKey: 'PLAT-9002',
      summary: 'Checkout crash error 500',
      description: 'Regression sesudah rilis kemarin, no workaround.',
      issueType: 'Bug',
      currentPriority: 'High',
      components: [],
      comments: [],
    },
    expect: { severity: 'High', suggestedPriority: 'High', component: 'Payments' },
  },
  {
    name: 'Medium: bug sebagian, prioritas sekarang rendah',
    context: {
      issueKey: 'PLAT-9003',
      summary: 'Halaman laporan lambat dimuat',
      description: 'Performance menurun, tapi masih bisa dipakai.',
      issueType: 'Bug',
      currentPriority: 'Low',
      components: ['Backend / API'],
      comments: [],
    },
    expect: { severity: 'Medium', suggestedPriority: 'Medium', component: 'Backend / API' },
  },
  {
    name: 'Low: story tanpa sinyal kerusakan (kasus PLAT-25662)',
    context: {
      issueKey: 'PLAT-25662',
      summary: 'Marketing onboard assistant build',
      description: '',
      issueType: 'Story',
      currentPriority: 'Critical',
      components: ['Infrastructure'],
      comments: [],
    },
    expect: { severity: 'Low', suggestedPriority: 'Low', component: 'Infrastructure' },
  },
  {
    name: 'Low: typo kosmetik tanpa komponen tercantum',
    context: {
      issueKey: 'PLAT-9005',
      summary: 'Typo di tombol simpan',
      description: 'Teks tombol salah eja.',
      issueType: 'Task',
      currentPriority: 'Low',
      components: [],
      comments: [],
    },
    expect: { severity: 'Low', suggestedPriority: 'Low', component: 'Frontend' },
  },
];

for (const sample of SAMPLE_ISSUES) {
  test(`sample: ${sample.name}`, () => {
    const result = triageIssue(sample.context);
    assert.equal(result.severity, sample.expect.severity);
    assert.equal(result.suggestedPriority, sample.expect.suggestedPriority);
    assert.equal(result.components[0].name, sample.expect.component);
    // Regresi Day 3: bentuk datar buat Rovo/MCP harus sama dengan panel.
    assert.equal(result.componentSummary, sample.expect.component);
    assert.ok(result.standupSummary.includes(sample.expect.component));
  });
}

test('day4: action Rovo mengembalikan displaySummary siap kutip', async () => {
  const source = readFileSync(new URL('../src/rovo-actions.js', import.meta.url), 'utf8');
  assert.ok(source.includes('export function formatTriageDisplay'));
  assert.ok(source.includes('displaySummary: formatTriageDisplay(result)'));
  assert.ok(source.includes('Component: ${result.componentSummary'));
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.ok(manifest.includes('displaySummary'));
});

test('day4: panel memuat riwayat triase terakhir saat dibuka', () => {
  const source = readFileSync(new URL('../src/frontend/index.jsx', import.meta.url), 'utf8');
  assert.ok(source.includes("invoke('getTriageHistory'"));
  assert.ok(source.includes('Last triage'));
});
