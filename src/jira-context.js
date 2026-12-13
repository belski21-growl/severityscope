// SeverityScope - baca konteks issue dari Jira (dipakai panel + Rovo/MCP).
//
// Helper ini dipisah dari resolver 13 Des 2026 supaya handler action
// Rovo/MCP bisa diimpor dan diuji lokal tanpa menyeret @forge/resolver
// (yang tidak bisa diimpor di Node biasa). Satu jalur baca buat semua
// permukaan: panel, agen Rovo, dan tool MCP membaca issue yang sama
// dengan cara yang sama.
//
// Keamanan: semua panggilan Jira API memakai api.asUser(), jadi yang
// dibaca hanya data yang memang bisa dilihat user yang bertanya.
// Scope yang dibutuhkan: read:jira-work (lihat manifest.yml).

import api, { route } from '@forge/api';

// Ubah Atlassian Document Format (ADF) jadi teks biasa, supaya kata
// kunci di deskripsi dan komentar bisa dibaca heuristic. ADF adalah
// pohon node; fungsi ini mengambil semua node "text" secara rekursif.
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map(adfToText).join(' ');
  }
  if (node.type === 'text') {
    return node.text || '';
  }
  if (Array.isArray(node.content)) {
    const separator = node.type === 'paragraph' || node.type === 'heading' ? '\n' : ' ';
    return node.content.map(adfToText).join(separator);
  }
  return '';
}

// Ubah JSON issue dari Jira REST API v3 jadi konteks teks yang dimengerti
// modul triase. Field yang dibaca: summary, description, issuetype,
// priority, components, labels, issuelinks, comment.
// Diekspor supaya handler action Rovo (src/rovo-actions.js) bisa memakai
// normalisasi yang sama dengan panel, bukan menduplikasi logika baca issue.
// created/updated diteruskan apa adanya untuk pengurutan daftar mendesak.
export function normalizeIssue(issue) {
  const fields = issue.fields || {};
  const description = fields.description;

  const comments = (((fields.comment || {}).comments) || [])
    .map((comment) => adfToText(comment.body))
    .filter((text) => text.length > 0);

  // issuelinks: type.name "Blocks" dengan outwardIssue berarti issue ini
  // memblokir issue lain; dengan inwardIssue berarti issue ini diblokir.
  let blocksCount = 0;
  let blockedByCount = 0;
  (fields.issuelinks || []).forEach((link) => {
    if (link.type && link.type.name === 'Blocks') {
      if (link.outwardIssue) blocksCount += 1;
      if (link.inwardIssue) blockedByCount += 1;
    }
  });

  return {
    issueKey: issue.key || '',
    summary: fields.summary || '',
    description: adfToText(description),
    issueType: (fields.issuetype && fields.issuetype.name) || '',
    currentPriority: (fields.priority && fields.priority.name) || '',
    components: (fields.components || []).map((component) => component.name),
    labels: fields.labels || [],
    comments,
    blocksCount,
    blockedByCount,
    created: fields.created || '',
    updated: fields.updated || '',
  };
}

export async function fetchIssueContext(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,issuetype,priority,components,labels,issuelinks,comment,created,updated`
  );
  if (!response.ok) {
    throw new Error(`Failed to read issue ${issueKey} from Jira (HTTP ${response.status}).`);
  }
  const issue = await response.json();
  return normalizeIssue(issue);
}

