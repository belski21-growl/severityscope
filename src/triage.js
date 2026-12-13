// SeverityScope - otak triase deterministik (Day 1 MVP).
//
// Modul ini MURNI: tanpa network, tanpa LLM, tanpa secret. Input berupa
// konteks issue yang sudah dirangkum (teks biasa), output berupa hasil
// triase. Modul ini satu-satunya tempat logika skor tinggal, supaya panel
// issue (Day 1), agen Rovo (Day 2), dan tool MCP (Day 3) semuanya memanggil
// fungsi yang sama dan hasilnya konsisten.
//
// DEFINISI SEVERITY DEFAULT (disetujui sebagai default tim, bisa diubah
// di halaman pengaturan pada Day 3):
// - Critical: layanan production mati atau tidak bisa dipakai sama sekali,
//   kehilangan atau kerusakan data, kebocoran keamanan, atau pembayaran
//   gagal total. Dampaknya semua atau sebagian besar pengguna tidak bisa
//   bekerja.
// - High: fitur utama rusak atau error berulang tanpa workaround yang
//   layak (crash, error 500, timeout, regresi), atau issue ini memblokir
//   issue lain.
// - Medium: fitur rusak sebagian tapi ada workaround, atau performa
//   menurun tanpa menghentikan kerja.
// - Low: gangguan kosmetik atau minor (typo, tampilan), permintaan
//   peningkatan, atau dampak kecil dan terbatas.
//
// CARA SKOR BEKERJA: tiap sinyal memberi poin. Total skor dipetakan ke
// severity. Alasan tiap nilai selalu dicatat supaya panel bisa menampilkan
// "kenapa" di balik tiap saran, bukan cuma angkanya.

// Ambang total skor -> severity.
export const SCORE_THRESHOLDS = {
  critical: 9,
  high: 5,
  medium: 3,
};

// Kata kunci di summary + deskripsi + komentar (huruf kecil semua).
// Satu kelompok kata kunci dihitung sekali saja, supaya satu issue yang
// mengulang kata yang sama tidak menggelembungkan skor.
const CRITICAL_KEYWORDS = [
  'production down',
  'prod down',
  'service down',
  'outage',
  'data loss',
  'kehilangan data',
  'data hilang',
  'security breach',
  'kebocoran data',
  'payment fail',
  'pembayaran gagal',
  'cannot log in',
  'tidak bisa login',
  'semua pengguna',
  'all users',
];

const HIGH_KEYWORDS = [
  'crash',
  'error 500',
  '500 error',
  'timeout',
  'regression',
  'regresi',
  'no workaround',
  'tanpa workaround',
  'failed',
  'gagal',
  'broken',
  'rusak',
  'slow',
  'lambat',
  'performance',
];

// Kata kunci -> tebakan komponen, dipakai hanya kalau issue tidak
// mencantumkan komponen sama sekali.
const COMPONENT_KEYWORDS = [
  { keywords: ['login', 'auth', 'password', 'kata sandi'], name: 'Authentication' },
  { keywords: ['payment', 'pembayaran', 'checkout', 'billing'], name: 'Payments' },
  { keywords: ['api', 'endpoint'], name: 'Backend / API' },
  { keywords: ['database', 'query', 'sql'], name: 'Database' },
  { keywords: ['ui', 'tampilan', 'tombol', 'halaman', 'button'], name: 'Frontend' },
  { keywords: ['email', 'notifikasi', 'notification'], name: 'Notifications' },
];

const SEVERITY_TO_PRIORITY = {
  Critical: 'Highest',
  High: 'High',
  Medium: 'Medium',
  Low: 'Low',
};

// Langkah berikut per severity. {key} diganti dengan issue key.
const NEXT_STEPS = {
  Critical: [
    'Confirm the production impact of {key} (how many users are affected), then announce the status to the team.',
    'Mitigate fast (rollback, disable the related feature, or hotfix) before the permanent fix.',
    'Assign a fix owner and post incident updates until the issue is closed.',
  ],
  High: [
    'Reproduce {key} using the steps in the description, then record the result in a comment.',
    'Fix it in the current sprint and add a regression test for this case.',
    'Tell the reporter as soon as the fix reaches staging.',
  ],
  Medium: [
    'Fill in the reproduction steps for {key} if they are unclear, then put it in the next sprint backlog.',
    'Fix it together with similar issues in one batch if any exist.',
    'Close it with a short release note after the fix is verified.',
  ],
  Low: [
    'Put {key} in the backlog as a quick win for spare time.',
    'Fix it right away if it touches a file already being worked on.',
    'Close the issue after this small change is reviewed.',
  ],
};

// Format issue key Jira: kunci proyek (huruf besar, boleh angka dan
// underscore sesudah huruf pertama), tanda hubung, nomor issue.
// Contoh valid: PLAT-25662, PROJ-123.
export const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]*-\d+$/;

export function isValidIssueKey(issueKey) {
  return typeof issueKey === 'string' && ISSUE_KEY_PATTERN.test(issueKey.trim());
}

// Satu pintu penolakan buat semua permukaan (panel, Rovo, MCP):
// triase tanpa issueKey yang valid adalah error, bukan hasil Low
// buat issue "UNKNOWN". Uji MCP live 13 Des 2026 membuktikan jalur
// lama bisa mengembalikan UNKNOWN severity Low padahal skill.md
// menjanjikan penolakan, jadi validasi ini tinggal di otak triase
// sendiri, bukan cuma di pemanggil.
export function assertValidIssueKey(issueKey) {
  if (typeof issueKey !== 'string' || issueKey.trim() === '') {
    throw new Error('Triage requires an issueKey (for example PROJ-123). Calls without an issueKey are refused.');
  }
  const normalized = issueKey.trim().toUpperCase();
  if (!ISSUE_KEY_PATTERN.test(normalized)) {
    throw new Error(`issueKey "${issueKey}" is not valid. Use the project key, a hyphen, and the issue number (for example PROJ-123).`);
  }
  return normalized;
}

function containsAny(haystack, keywords) {
  const found = keywords.find((keyword) => haystack.includes(keyword));
  return found || null;
}

function severityFromScore(score) {
  if (score >= SCORE_THRESHOLDS.critical) return 'Critical';
  if (score >= SCORE_THRESHOLDS.high) return 'High';
  if (score >= SCORE_THRESHOLDS.medium) return 'Medium';
  return 'Low';
}

// Konteks issue yang diharapkan (semua field teks biasa):
// {
//   issueKey, summary, description, issueType, currentPriority,
//   components: [nama], labels: [nama],
//   comments: [teks komentar], blocksCount, blockedByCount
// }
// options.severityDefinitions (Day 3): definisi severity milik tim dari
// halaman pengaturan. Definisi ini tidak mengubah skor, tapi definisi
// level hasil triase ikut dikembalikan supaya panel/agen bisa
// menampilkan "Critical menurut tim ini artinya apa" di samping saran.
export function triageIssue(context, options = {}) {
  const definitions = { ...SEVERITY_DEFINITIONS, ...(options.severityDefinitions || {}) };
  const ctx = {
    // Tanpa issueKey valid: error jelas, tidak pernah UNKNOWN.
    issueKey: assertValidIssueKey(context && context.issueKey),
    summary: context.summary || '',
    description: context.description || '',
    issueType: context.issueType || '',
    currentPriority: context.currentPriority || '',
    components: Array.isArray(context.components) ? context.components : [],
    labels: Array.isArray(context.labels) ? context.labels : [],
    comments: Array.isArray(context.comments) ? context.comments : [],
    blocksCount: Number(context.blocksCount) || 0,
    blockedByCount: Number(context.blockedByCount) || 0,
  };

  const text = `${ctx.summary}\n${ctx.description}\n${ctx.comments.join('\n')}`.toLowerCase();
  const signals = [];
  let score = 0;

  const addSignal = (label, points, reason) => {
    if (points === 0) return;
    score += points;
    signals.push({ label, points, reason });
  };

  // 1. Tipe issue.
  if (ctx.issueType === 'Incident') {
    addSignal('issue-type', 3, 'The issue type is Incident.');
  } else if (ctx.issueType === 'Bug') {
    addSignal('issue-type', 2, 'The issue type is Bug.');
  }

  // 2. Prioritas saat ini (apa kata tim sebelum triase).
  const priorityPoints = { Highest: 3, High: 2, Medium: 1, Low: 0, Lowest: 0 };
  const currentPriorityPoints = priorityPoints[ctx.currentPriority] || 0;
  if (currentPriorityPoints > 0) {
    addSignal('current-priority', currentPriorityPoints, `The current priority is ${ctx.currentPriority}.`);
  }

  // 3. Kata kunci kritis (dampak luas atau keamanan).
  const criticalHit = containsAny(text, CRITICAL_KEYWORDS);
  if (criticalHit) {
    addSignal('critical-keyword', 4, `It mentions "${criticalHit}", which signals wide impact or a security problem.`);
  }

  // 4. Kata kunci berat (fitur utama rusak).
  const highHit = containsAny(text, HIGH_KEYWORDS);
  if (highHit) {
    addSignal('high-keyword', 2, `It mentions "${highHit}", which signals a broken core feature.`);
  }

  // 5. Menyebut production secara eksplisit.
  if (text.includes('production') || text.includes('prod ')) {
    addSignal('production', 2, 'It mentions production, so real users are affected.');
  }

  // 6. Issue tertaut: memblokir issue lain lebih berat daripada diblokir.
  if (ctx.blocksCount > 0) {
    const points = Math.min(ctx.blocksCount * 2, 4);
    addSignal('blocks', points, `This issue blocks ${ctx.blocksCount} other issue(s).`);
  }
  if (ctx.blockedByCount > 0) {
    addSignal('blocked-by', 1, 'This issue is blocked by another issue.');
  }

  // 7. Ramai dibahas (banyak komentar) dan ada yang menyebut mendesak.
  if (ctx.comments.length >= 5) {
    addSignal('many-comments', 1, `It is actively discussed (${ctx.comments.length} comments).`);
  }
  const commentText = ctx.comments.join('\n').toLowerCase();
  const urgentHit = containsAny(commentText, ['urgent', 'mendesak', 'asap', 'segera']);
  if (urgentHit) {
    addSignal('urgent-comment', 2, `A comment mentions "${urgentHit}".`);
  }

  const severity = severityFromScore(score);
  const topSignal = signals.length > 0
    ? signals.reduce((top, signal) => (signal.points > top.points ? signal : top), signals[0])
    : null;
  const severityReason = topSignal
    ? `${topSignal.reason} Total score ${score}.`
    : 'No damage or impact signal was detected in the issue content.';

  // Prioritas yang disarankan mengikuti severity.
  const suggestedPriority = SEVERITY_TO_PRIORITY[severity];
  let priorityReason;
  if (!ctx.currentPriority || ctx.currentPriority === suggestedPriority) {
    priorityReason = `It already matches the ${severity} severity.`;
  } else if (priorityPoints[suggestedPriority] > (priorityPoints[ctx.currentPriority] || 0)) {
    priorityReason = `Raise it from ${ctx.currentPriority}: ${topSignal ? topSignal.reason : 'the triage severity says so.'}`;
  } else {
    priorityReason = `Lower it from ${ctx.currentPriority}: ${topSignal ? topSignal.reason : 'the triage severity says so.'}`;
  }

  // Komponen yang kemungkinan kena.
  let components;
  if (ctx.components.length > 0) {
    components = ctx.components.map((name) => ({
      name,
      reason: 'Listed on the issue.',
    }));
  } else {
    const inferred = COMPONENT_KEYWORDS.find((entry) =>
      containsAny(text, entry.keywords)
    );
    if (inferred) {
      components = [{
        name: inferred.name,
        reason: `Keywords related to ${inferred.name} appear in the description.`,
      }];
    } else {
      components = [{
        name: 'Unmapped',
        reason: 'No component is listed and no component keyword appears in the description.',
      }];
    }
  }

  // Tiga langkah berikut yang konkret.
  const steps = NEXT_STEPS[severity].map((step) =>
    step.replaceAll('{key}', ctx.issueKey)
  );
  const isSecurity = criticalHit === 'security breach' || criticalHit === 'kebocoran data';
  if (isSecurity && steps.length > 1) {
    steps[1] = 'Rotate the credentials or tokens affected by the leak, then audit the related access.';
  }

  // Ringkasan satu paragraf buat daily standup.
  const componentNames = components.map((component) => component.name).join(', ');
  const standupSummary = `${ctx.issueKey}: ${ctx.summary || 'no title'} - severity ${severity}. ${topSignal ? topSignal.reason : 'No damage signal was detected.'} Suggested priority ${suggestedPriority}, likely component ${componentNames}. Next step: ${steps[0]}`;

  return {
    issueKey: ctx.issueKey,
    summary: ctx.summary,
    severity,
    severityReason,
    severityDefinition: definitions[severity] || SEVERITY_DEFINITIONS[severity],
    score,
    signals,
    suggestedPriority,
    priorityReason,
    components,
    // Bentuk datar buat agen Rovo/MCP: LLM agen terbukti bisa melewatkan
    // array bersarang dan menjawab "Belum terpetakan" padahal komponen
    // ada (uji live Day 3, PLAT-25662). String datar ini yang wajib
    // dikutip agen apa adanya.
    componentSummary: componentNames,
    nextSteps: steps,
    standupSummary,
    inputs: {
      issueType: ctx.issueType,
      currentPriority: ctx.currentPriority,
      commentCount: ctx.comments.length,
      blocksCount: ctx.blocksCount,
      blockedByCount: ctx.blockedByCount,
    },
  };
}

export const SEVERITY_DEFINITIONS = {
  Critical: 'Production is down or unusable, data is lost or corrupted, security is breached, or payments fail completely.',
  High: 'A core feature is broken or errors repeatedly with no reasonable workaround, or this issue blocks other issues.',
  Medium: 'A feature is partly broken but a workaround exists, or performance is degraded without stopping work.',
  Low: 'A cosmetic or minor annoyance, an improvement request, or small and limited impact.',
};
