const test = require('node:test');
const assert = require('node:assert/strict');

const {
  analyzeSnapshot,
  buildActionQueue,
  buildReleaseNotes,
  checkReadiness,
  classifyIssue,
  scorePullRequest
} = require('../src/analyzer');

test('classifies issues from labels and title/body signals', () => {
  assert.equal(
    classifyIssue({
      title: 'Crash when running audit on Windows',
      body: 'The CLI throws an exception.',
      labels: [{ name: 'bug' }]
    }).category,
    'bug'
  );

  assert.equal(
    classifyIssue({
      title: 'Add GitLab support',
      body: 'Feature request for mirrored repositories.',
      labels: []
    }).category,
    'feature'
  );

  assert.equal(
    classifyIssue({
      title: 'Potential token leak in report logs',
      body: 'Security concern: token is printed in plain text.',
      labels: []
    }).category,
    'possible-security'
  );

  assert.equal(
    classifyIssue({
      title: 'Roadmap: privacy review checklist for experience seeds',
      body: 'Document safety review steps.',
      labels: [{ name: 'privacy' }]
    }).category,
    'docs'
  );
});

test('classifies duplicate issues', () => {
  assert.equal(
    classifyIssue({
      title: 'Duplicate of issue #42',
      body: 'This is a duplicate report.',
      labels: []
    }).category,
    'duplicate'
  );

  assert.equal(
    classifyIssue({
      title: 'Already exists in backlog',
      body: 'This issue already exists.',
      labels: [{ name: 'dup' }]
    }).category,
    'duplicate'
  );

  assert.equal(
    classifyIssue({
      title: 'Repeated crash pattern',
      body: 'Sporadic null pointer',
      labels: []
    }).category,
    'duplicate'
  );
});

test('classifies flaky / intermittent issues', () => {
  assert.equal(
    classifyIssue({
      title: 'Flaky test in CI pipeline',
      body: 'The auth test is flaky.',
      labels: []
    }).category,
    'flaky'
  );

  assert.equal(
    classifyIssue({
      title: 'Intermittent failure on Windows runner',
      body: '',
      labels: [{ name: 'bug' }]
    }).category,
    'flaky'
  );

  assert.equal(
    classifyIssue({
      title: 'Unstable test suite',
      body: 'Tests are unstable in integration.',
      labels: []
    }).category,
    'flaky'
  );
});

test('classifies dependency issues', () => {
  assert.equal(
    classifyIssue({
      title: 'Outdated lodash dependency',
      body: 'The lodash dependency has a CVE.',
      labels: []
    }).category,
    'dependency'
  );

  assert.equal(
    classifyIssue({
      title: 'Dependencies need update',
      body: 'Our deps are outdated.',
      labels: [{ name: 'maintenance' }]
    }).category,
    'dependency'
  );

  assert.equal(
    classifyIssue({
      title: 'Pin transitive dependency versions',
      body: '',
      labels: []
    }).category,
    'dependency'
  );
});

test('classifies installation / build issues', () => {
  assert.equal(
    classifyIssue({
      title: 'Installation fails on macOS',
      body: 'npm install fails with error.',
      labels: []
    }).category,
    'installation'
  );

  assert.equal(
    classifyIssue({
      title: 'Setup guide missing steps',
      body: 'The setup process is unclear.',
      labels: []
    }).category,
    'installation'
  );

  assert.equal(
    classifyIssue({
      title: 'Build failure in CI',
      body: 'compile error on Node 22.',
      labels: [{ name: 'bug' }]
    }).category,
    'installation'
  );
});

test('scores pull request risk from churn, sensitive paths, draft state, CI, and tests', () => {
  const risk = scorePullRequest({
    title: 'Update auth and CI',
    draft: false,
    changed_files: 14,
    additions: 900,
    deletions: 120,
    files: [
      { filename: 'src/auth/session.js' },
      { filename: '.github/workflows/ci.yml' },
      { filename: 'package-lock.json' }
    ],
    labels: [{ name: 'security' }],
    check_state: 'failure'
  });

  assert.equal(risk.level, 'high');
  assert.match(risk.summary, /sensitive paths/i);
  assert.ok(risk.reasons.includes('CI is failing or missing'));
  assert.ok(risk.reasons.includes('No test files changed'));
});

test('groups merged pull requests into release note sections', () => {
  const notes = buildReleaseNotes([
    { number: 1, title: 'feat: add JSON report output', labels: [] },
    { number: 2, title: 'fix: handle empty issue bodies', labels: [] },
    { number: 3, title: 'Improve README examples', labels: [{ name: 'documentation' }] }
  ]);

  assert.deepEqual(notes.features, ['#1 feat: add JSON report output']);
  assert.deepEqual(notes.fixes, ['#2 fix: handle empty issue bodies']);
  assert.deepEqual(notes.docs, ['#3 Improve README examples']);
});

test('checks repository readiness from community files and recent activity', () => {
  const readiness = checkReadiness({
    repository: {
      full_name: 'owner/project',
      pushed_at: '2026-07-10T00:00:00Z'
    },
    files: [
      'README.md',
      'LICENSE',
      'CONTRIBUTING.md',
      'SECURITY.md',
      '.github/workflows/ci.yml',
      '.github/ISSUE_TEMPLATE/bug_report.md',
      '.github/pull_request_template.md'
    ]
  }, { now: new Date('2026-07-15T00:00:00Z') });

  assert.equal(readiness.score, 8);
  assert.equal(readiness.items.readme.present, true);
  assert.equal(readiness.items.securityPolicy.present, true);
  assert.equal(readiness.items.recentActivity.present, true);
});

test('analyzes a full snapshot into maintainer recommendations', () => {
  const analysis = analyzeSnapshot({
    repository: {
      full_name: 'owner/project',
      description: 'Useful OSS project',
      stargazers_count: 10,
      forks_count: 2,
      open_issues_count: 2,
      pushed_at: '2026-07-10T00:00:00Z'
    },
    files: ['README.md', 'LICENSE'],
    issues: [
      { number: 7, title: 'Bug: audit crashes', body: '', labels: [] }
    ],
    pulls: [
      {
        number: 9,
        title: 'feat: rewrite analyzer',
        draft: true,
        changed_files: 30,
        additions: 1600,
        deletions: 300,
        files: [{ filename: 'src/analyzer.js' }],
        labels: [],
        check_state: 'pending'
      }
    ],
    mergedPulls: [
      { number: 4, title: 'docs: add action usage', labels: [] }
    ]
  }, { now: new Date('2026-07-15T00:00:00Z') });

  assert.equal(analysis.repository.fullName, 'owner/project');
  assert.equal(analysis.issueTriage[0].category, 'bug');
  assert.equal(analysis.pullRequestRisks[0].level, 'high');
  assert.ok(analysis.recommendations.some((item) => item.includes('PR #9')));
  assert.ok(analysis.recommendations.some((item) => item.includes('community files')));
});

test('builds an actionable maintainer queue with next steps and reply templates', () => {
  const analysis = analyzeSnapshot({
    repository: {
      full_name: 'owner/project',
      pushed_at: '2026-07-10T00:00:00Z'
    },
    files: ['README.md'],
    issues: [
      {
        number: 13,
        title: 'Potential token leak in debug output',
        body: 'The debug output contains a token.',
        labels: []
      },
      {
        number: 14,
        title: 'Bug: install command fails on Windows',
        body: '',
        labels: []
      }
    ],
    pulls: [
      {
        number: 21,
        title: 'feat: rewrite analyzer pipeline',
        draft: true,
        changed_files: 18,
        additions: 1200,
        deletions: 220,
        check_state: 'failure',
        labels: [],
        files: [{ filename: '.github/workflows/ci.yml' }]
      }
    ],
    mergedPulls: []
  }, { now: new Date('2026-07-15T00:00:00Z') });

  const queue = buildActionQueue(analysis);

  assert.equal(queue[0].target, 'issue #13');
  assert.equal(queue[0].severity, 'urgent');
  assert.match(queue[0].nextStep, /move sensitive details/i);
  assert.match(queue[0].replyTemplate, /Thanks for flagging this/);

  assert.ok(queue.some((item) => item.target === 'pr #21' && item.severity === 'high'));
  assert.ok(queue.some((item) => item.target === 'repository' && item.nextStep.includes('Add missing community files')));
  assert.ok(queue.some((item) => item.target === 'issue #14' && item.replyTemplate.includes('reproduction steps')));
});
