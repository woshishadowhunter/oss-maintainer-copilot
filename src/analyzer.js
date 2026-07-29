const CATEGORY_RULES = [
  ['possible-security', ['vulnerability', 'cve', 'token leak', 'secret leak', 'credential leak', 'exposed token', 'exposed secret', 'exploit']],
  ['bug', ['bug', 'crash', 'exception', 'error', 'broken', 'fails', 'failure']],
  ['feature', ['feature', 'request', 'support', 'add ', 'enhancement']],
  ['docs', ['docs', 'documentation', 'readme', 'guide', 'typo', 'checklist', 'privacy']],
  ['question', ['question', 'how do', 'help', 'usage']],
  ['duplicate', ['duplicate', 'dup', 'already exists', 'repeated']],
  ['flaky', ['flaky', 'intermittent', 'unstable test', 'sporadic']],
  ['dependency', ['dependency', 'dependencies', 'deps', 'outdated']],
  ['installation', ['install', 'installation', 'setup', 'build failure', 'compile']],
  ['maintenance', ['chore', 'refactor', 'ci', 'release']]
];

const READINESS_ITEMS = {
  readme: ['README.md'],
  license: ['LICENSE', 'LICENSE.md'],
  contributing: ['CONTRIBUTING.md', '.github/CONTRIBUTING.md'],
  securityPolicy: ['SECURITY.md', '.github/SECURITY.md'],
  ciWorkflow: ['.github/workflows/ci.yml', '.github/workflows/ci.yaml'],
  issueTemplate: ['.github/ISSUE_TEMPLATE/bug_report.md', '.github/ISSUE_TEMPLATE/config.yml'],
  pullRequestTemplate: ['.github/pull_request_template.md', 'PULL_REQUEST_TEMPLATE.md']
};

function normalizeText(value) {
  return String(value || '').toLowerCase();
}

function labelNames(item) {
  return (item.labels || []).map((label) => normalizeText(label.name || label));
}

function classifyIssue(issue) {
  const labels = labelNames(issue);
  const haystack = `${normalizeText(issue.title)} ${normalizeText(issue.body)} ${labels.join(' ')}`;
  const category = CATEGORY_RULES.find(([, needles]) => needles.some((needle) => haystack.includes(needle)))?.[0] || 'question';

  return {
    number: issue.number,
    title: issue.title || '(untitled issue)',
    category,
    labels,
    suggestedLabels: labels.includes(category) ? labels : Array.from(new Set([...labels, category])),
    priority: category === 'possible-security' ? 'urgent' : category === 'bug' ? 'normal' : 'low'
  };
}

function hasSensitivePath(filename) {
  const normalized = normalizeText(filename);
  return [
    '.github/workflows/',
    'package-lock.json',
    'pnpm-lock.yaml',
    'yarn.lock',
    'auth',
    'security',
    'permission',
    'token',
    'secret'
  ].some((fragment) => normalized.includes(fragment));
}

function scorePullRequest(pr) {
  const reasons = [];
  let score = 0;
  const changedFiles = Number(pr.changed_files || 0);
  const churn = Number(pr.additions || 0) + Number(pr.deletions || 0);
  const files = pr.files || [];
  const labels = labelNames(pr);

  if (pr.draft) {
    score += 1;
    reasons.push('PR is still a draft');
  }
  if (changedFiles >= 12 || churn >= 800) {
    score += 2;
    reasons.push('Large change size');
  }
  if (files.some((file) => hasSensitivePath(file.filename || file))) {
    score += 2;
    reasons.push('Touches sensitive paths');
  }
  if (labels.some((label) => label.includes('security'))) {
    score += 2;
    reasons.push('Security-related label');
  }
  if (['failure', 'error', 'pending', 'missing'].includes(normalizeText(pr.check_state))) {
    score += 1;
    reasons.push('CI is failing or missing');
  }
  if (!files.some((file) => /(^|\/)(test|tests|__tests__)\/|\.test\.|\.spec\./i.test(file.filename || file))) {
    score += 1;
    reasons.push('No test files changed');
  }

  const level = score >= 5 ? 'high' : score >= 3 ? 'medium' : 'low';

  return {
    number: pr.number,
    title: pr.title || '(untitled PR)',
    level,
    score,
    reasons,
    summary: reasons.length ? `${level} risk: ${reasons.join(', ')}` : 'low risk: no major review flags'
  };
}

function releaseEntry(pr) {
  return `#${pr.number} ${pr.title || '(untitled PR)'}`;
}

function releaseBucket(pr) {
  const labels = labelNames(pr);
  const title = normalizeText(pr.title);

  if (labels.some((label) => ['feature', 'enhancement'].includes(label)) || title.startsWith('feat')) return 'features';
  if (labels.some((label) => ['bug', 'fix'].includes(label)) || title.startsWith('fix')) return 'fixes';
  if (labels.some((label) => ['documentation', 'docs'].includes(label)) || title.startsWith('docs')) return 'docs';
  if (labels.some((label) => ['security'].includes(label)) || title.startsWith('security')) return 'security';
  return 'maintenance';
}

function buildReleaseNotes(mergedPulls = []) {
  const notes = {
    features: [],
    fixes: [],
    docs: [],
    security: [],
    maintenance: []
  };

  for (const pr of mergedPulls) {
    notes[releaseBucket(pr)].push(releaseEntry(pr));
  }

  return notes;
}

function hasAnyFile(files, candidates) {
  const normalized = new Set((files || []).map((file) => normalizeText(file)));
  return candidates.some((candidate) => normalized.has(normalizeText(candidate)));
}

function checkReadiness(snapshot, options = {}) {
  const files = snapshot.files || [];
  const items = {};
  let score = 0;

  for (const [key, candidates] of Object.entries(READINESS_ITEMS)) {
    const present = hasAnyFile(files, candidates);
    items[key] = { present, candidates };
    if (present) score += 1;
  }

  const now = options.now || new Date();
  const pushedAt = snapshot.repository?.pushed_at ? new Date(snapshot.repository.pushed_at) : null;
  const recentActivity = Boolean(pushedAt && Number.isFinite(pushedAt.getTime()) && now - pushedAt <= 1000 * 60 * 60 * 24 * 45);
  items.recentActivity = { present: recentActivity, candidates: ['repository.pushed_at within 45 days'] };
  if (recentActivity) score += 1;

  return {
    score,
    maxScore: Object.keys(READINESS_ITEMS).length + 1,
    items
  };
}

function buildRecommendations(analysis) {
  const recommendations = [];
  const missing = Object.entries(analysis.readiness.items)
    .filter(([, item]) => !item.present)
    .map(([key]) => key);

  if (missing.length > 0) {
    recommendations.push(`Add missing community files: ${missing.join(', ')}.`);
  }

  for (const pr of analysis.pullRequestRisks.filter((item) => item.level === 'high')) {
    recommendations.push(`Review PR #${pr.number} before merge: ${pr.reasons.join(', ')}.`);
  }

  for (const issue of analysis.issueTriage.filter((item) => item.category === 'possible-security')) {
    recommendations.push(`Triage possible security issue #${issue.number} privately if it contains sensitive details.`);
  }

  if (recommendations.length === 0) {
    recommendations.push('No urgent maintainer actions found in this snapshot.');
  }

  return recommendations;
}

function missingReadinessItems(analysis) {
  return Object.entries(analysis.readiness.items)
    .filter(([, item]) => !item.present)
    .map(([key]) => key);
}

function actionPriority(severity) {
  return {
    urgent: 0,
    high: 1,
    medium: 2,
    normal: 3,
    low: 4
  }[severity] ?? 5;
}

function buildIssueAction(issue) {
  if (issue.category === 'possible-security') {
    return {
      target: `issue #${issue.number}`,
      severity: 'urgent',
      reason: 'Possible security-sensitive details should not remain untriaged in a public queue.',
      nextStep: 'Move sensitive details to a private security channel, acknowledge the reporter, and decide whether to keep the public issue open.',
      replyTemplate: 'Thanks for flagging this. This may involve sensitive details, so I am going to move the investigation to a private security channel and follow up with a safe public summary when appropriate.'
    };
  }

  if (issue.category === 'bug') {
    return {
      target: `issue #${issue.number}`,
      severity: issue.priority === 'normal' ? 'normal' : issue.priority,
      reason: 'A bug report needs enough reproduction detail before a maintainer can act on it.',
      nextStep: 'Ask for reproduction steps, expected behavior, actual behavior, version, operating system, and logs.',
      replyTemplate: 'Thanks for the report. Could you add reproduction steps, expected behavior, actual behavior, your version, operating system, and any relevant logs? That will make this actionable for maintainers.'
    };
  }

  if (issue.category === 'feature') {
    return {
      target: `issue #${issue.number}`,
      severity: 'low',
      reason: 'Feature requests need a clear maintainer value proposition before they enter the roadmap.',
      nextStep: 'Ask for the maintainer workflow, expected user benefit, and whether the requester can help test or contribute.',
      replyTemplate: 'Thanks for the suggestion. Could you describe the maintainer workflow this improves, the expected user benefit, and whether you would be able to help test or contribute the change?'
    };
  }

  return null;
}

function buildPullRequestAction(pr) {
  if (!['high', 'medium'].includes(pr.level)) return null;

  return {
    target: `pr #${pr.number}`,
    severity: pr.level,
    reason: pr.reasons.join(', '),
    nextStep: 'Review the risk reasons before merge, require passing CI, and ask for tests or a smaller split if the change is large.',
    replyTemplate: `Thanks for the PR. Before this is ready to merge, please address these review risks: ${pr.reasons.join(', ')}. Passing CI and focused tests will make the review much easier.`
  };
}

function buildRepositoryAction(analysis) {
  const missing = missingReadinessItems(analysis);
  if (!missing.length) return null;

  return {
    target: 'repository',
    severity: missing.includes('securityPolicy') || missing.includes('ciWorkflow') ? 'high' : 'medium',
    reason: `Missing readiness checks: ${missing.join(', ')}.`,
    nextStep: `Add missing community files: ${missing.join(', ')}.`,
    replyTemplate: 'This repository is missing a few maintainer-readiness files. Adding them will make outside contributions safer and easier to review.'
  };
}

function buildActionQueue(analysis) {
  const actions = [
    buildRepositoryAction(analysis),
    ...(analysis.issueTriage || []).map(buildIssueAction),
    ...(analysis.pullRequestRisks || []).map(buildPullRequestAction)
  ].filter(Boolean);

  return actions.sort((left, right) => {
    const severity = actionPriority(left.severity) - actionPriority(right.severity);
    if (severity !== 0) return severity;
    return left.target.localeCompare(right.target);
  });
}

function analyzeSnapshot(snapshot, options = {}) {
  const repository = snapshot.repository || {};
  const issueTriage = (snapshot.issues || []).map(classifyIssue);
  const pullRequestRisks = (snapshot.pulls || []).map(scorePullRequest);
  const releaseNotes = buildReleaseNotes(snapshot.mergedPulls || []);
  const readiness = checkReadiness(snapshot, options);
  const analysis = {
    generatedAt: (options.now || new Date()).toISOString(),
    repository: {
      fullName: repository.full_name || repository.name || 'unknown/repository',
      description: repository.description || '',
      stars: Number(repository.stargazers_count || 0),
      forks: Number(repository.forks_count || 0),
      openIssues: Number(repository.open_issues_count || (snapshot.issues || []).length)
    },
    summary: {
      issues: (snapshot.issues || []).length,
      pullRequests: (snapshot.pulls || []).length,
      highRiskPullRequests: pullRequestRisks.filter((pr) => pr.level === 'high').length,
      readinessScore: readiness.score
    },
    readiness,
    issueTriage,
    pullRequestRisks,
    releaseNotes,
    actionQueue: [],
    recommendations: []
  };

  analysis.actionQueue = buildActionQueue(analysis);
  analysis.recommendations = buildRecommendations(analysis);
  return analysis;
}

module.exports = {
  analyzeSnapshot,
  buildActionQueue,
  buildReleaseNotes,
  checkReadiness,
  classifyIssue,
  scorePullRequest
};
