# OSS Maintainer Copilot

[English](README.md) | [简体中文](README.zh-CN.md)

Issue triage, pull request review summaries, release notes, and repository hygiene reports for open-source maintainers.

`oss-maintainer-copilot` is a dependency-light CLI and GitHub Action workflow for maintainers who want a repeatable first-pass review of repository activity. It turns GitHub issues, pull requests, merged PRs, and community files into a practical maintainer report: issue triage, PR risk, draft release notes, repository readiness, and recommended next actions.

It is intentionally useful without paid services. The MVP uses deterministic rules and GitHub data only, so projects can run it in CI without sending repository data to a third-party model. Optional AI-assisted summaries can be added later without replacing the local analyzer.

## Use Cases

- Run a weekly GitHub Actions report before maintainer triage.
- Find possible security issues that should not sit in a public issue queue.
- Prioritize pull requests that touch CI, auth, permissions, lockfiles, or other sensitive paths.
- Draft release notes from merged pull requests.
- Check whether a repository has the community files that make outside contribution easier.
- Produce JSON output for dashboards, bots, or future AI-assisted maintainer workflows.

## Why It Exists

Small maintainers still carry serious responsibilities: issue triage, pull request review, release notes, contributor guidance, and security hygiene. This tool makes those workflows visible and repeatable.

It is also designed around maintainer workflows that programs like Codex for Open Source care about: PR review, issue triage, release workflows, security/code-quality checks, and evidence of active maintenance.

## How It Is Different

Most tools in this space solve one slice: changelog generation, label automation, issue routing, or AI code review. `oss-maintainer-copilot` focuses on the maintainer's weekly operating view:

- It combines issue triage, pull request risk, release notes, and repository readiness in one report.
- It explains why an item was flagged instead of only assigning a label.
- It works from an offline JSON snapshot or GitHub REST API.
- It has no runtime dependencies and no required AI provider.
- It can become an AI-assisted workflow later without locking users into one model or hosting service.

## Features

- Classifies open issues into bug, feature, docs, question, maintenance, and possible-security categories.
- Scores open PRs as low, medium, or high risk.
- Flags large churn, draft PRs, sensitive paths, CI failure/pending state, and missing tests.
- Drafts release-note sections from recently merged PRs.
- Builds a maintainer action queue with next steps and suggested reply templates.
- Checks repository readiness: README, license, contributing guide, security policy, CI, issue templates, PR template, and recent activity.
- Outputs Markdown for maintainers and JSON for automation.
- Runs from a local JSON snapshot or directly from GitHub REST API.
- Ships with a GitHub Actions workflow example.

## Install

For local development:

```bash
npm install
npm test
```

Run the CLI from this checkout:

```bash
node bin/oss-maintainer-copilot.js audit --input examples/snapshot.json
```

After publishing to npm, the expected usage is:

```bash
npx oss-maintainer-copilot audit --repo owner/project
```

## Quick Demo

```bash
git clone https://github.com/woshishadowhunter/oss-maintainer-copilot.git
cd oss-maintainer-copilot
npm install
node bin/oss-maintainer-copilot.js audit --input examples/snapshot.json
```

The demo prints a Markdown maintainer report with sections for repository readiness, issue triage, PR risk, a maintainer action queue, draft release notes, and recommended maintainer actions.

![OSS Maintainer Copilot report preview](docs/assets/demo-report.png)

Read the full generated example: [`docs/demo-report.md`](docs/demo-report.md).

### Refreshing Demo Assets

After changing the report layout or example snapshot, refresh the committed demo assets from the repository root:

```bash
npm run demo:assets
```

This regenerates `docs/demo-report.md` and `docs/assets/demo-report.html` from `examples/snapshot.json`. To update the preview image, capture the generated HTML with a headless browser at the same viewport size used by the demo layout.

Windows PowerShell:

```powershell
$chrome = "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe"
if (!(Test-Path $chrome)) { $chrome = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" }
& $chrome --headless --disable-gpu --window-size=1400,1600 --screenshot="$PWD\docs\assets\demo-report.png" "$PWD\docs\assets\demo-report.html"
```

macOS:

```bash
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --headless --disable-gpu --window-size=1400,1600 \
  --screenshot="$(pwd)/docs/assets/demo-report.png" \
  "file://$(pwd)/docs/assets/demo-report.html"
```

Linux:

```bash
google-chrome \
  --headless --disable-gpu --window-size=1400,1600 \
  --screenshot="$(pwd)/docs/assets/demo-report.png" \
  "file://$(pwd)/docs/assets/demo-report.html"
```

Then run the normal validation commands:

```bash
npm test
npm run check
```

Real repository reports generated by this project:

- [`lianxin-medicine-garden`](docs/maintainer-reports/lianxin-medicine-garden.md)
- [`alaya-protocol`](docs/maintainer-reports/alaya-protocol.md)

## CLI Usage

Use an offline snapshot:

```bash
oss-maintainer-copilot audit --input examples/snapshot.json
```

Fetch from GitHub:

```bash
oss-maintainer-copilot audit --repo owner/project --token "$GITHUB_TOKEN"
```

Emit JSON:

```bash
oss-maintainer-copilot audit --input examples/snapshot.json --format json
```

## Snapshot Format

```json
{
  "repository": {
    "full_name": "owner/project",
    "description": "Project description",
    "stargazers_count": 12,
    "forks_count": 3,
    "open_issues_count": 8,
    "pushed_at": "2026-07-15T00:00:00Z"
  },
  "files": ["README.md", "LICENSE", "CONTRIBUTING.md", "SECURITY.md", ".github/workflows/ci.yml"],
  "issues": [],
  "pulls": [],
  "mergedPulls": []
}
```

Issue and PR objects follow common GitHub REST fields. Pull request objects may include `files`, `changed_files`, `additions`, `deletions`, `draft`, `labels`, and `check_state`.

## GitHub Actions

The repository includes `.github/workflows/maintainer-copilot.yml` as a starting point. It runs the audit weekly and uploads the Markdown report as an artifact.

```yaml
name: Maintainer Copilot

on:
  workflow_dispatch:
  schedule:
    - cron: "0 8 * * 1"

jobs:
  report:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      issues: read
      pull-requests: read
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: node bin/oss-maintainer-copilot.js audit --repo "$GITHUB_REPOSITORY" > maintainer-report.md
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - uses: actions/upload-artifact@v4
        with:
          name: maintainer-report
          path: maintainer-report.md
```

## Roadmap

- Optional OpenAI-powered natural-language summaries behind `OPENAI_API_KEY`.
- PR comment mode for maintainers who want a bot-authored risk summary.
- SARIF or Code Scanning output for security-sensitive repository hygiene checks.
- Multi-repository dashboard snapshots for maintainers who own several projects.
- Label sync suggestions with a dry-run mode.
- One-command export of the maintainer action queue into issue comments, project items, or saved triage notes.

## Related Project Categories

This project is meant to sit between several existing GitHub automation categories:

- Issue triage automation
- Pull request review automation
- Release notes and changelog generation
- GitHub Action maintainer workflows
- Repository health and community-file checks
- Agent-ready OSS maintenance workflows

See `docs/discovery-and-positioning.md` for the positioning notes used to shape the README and roadmap.

## Development

```bash
npm test
npm run check
npm pack --dry-run
```

## Contributing

Contributions are welcome when they improve maintainer workflows without making the MVP harder to run. Start with `CONTRIBUTING.md`.

## Security

Please do not open public issues for sensitive vulnerabilities. See `SECURITY.md`.

## License

MIT
