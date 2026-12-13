# SeverityScope

Jira issue triage with reasons, built on Atlassian Forge for
Codegeist 2026 (Apps for Software Teams).

SeverityScope reads one Jira issue with its context (summary,
description, comments, linked issues, current priority, components)
and suggests severity, priority, likely component, three concrete
next steps, and a one-paragraph standup summary, each with its
reason. The team's own severity definitions, editable by a Jira
admin, are shown beside every suggestion.

One deterministic triage brain serves three surfaces, so every
surface gives the same answer for the same issue:

1. Jira issue panel (`jira:issuePanel`).
2. Rovo agent (`rovo:agent` plus two actions): triage one issue,
   or list the most urgent issues.
3. Atlassian MCP (`rovo:mcp`): the same two actions as MCP tools
   for external agents. See skill.md.

Around the brain: triage history per issue in Forge storage, a
cache that returns the stored result when the issue has not
changed, thumbs up and down feedback (one vote per account), and
an admin settings page (`jira:adminPage`) for team severity
definitions. Changing a definition invalidates cached results.

Boundaries: read-only on Jira (scope `read:jira-work`, reads run as
the asking user via `api.asUser()`), app data in Forge storage
(scope `storage:app`), no external LLM key, no data leaves
Atlassian. A call without a valid issue key is refused with an
error; the tool never guesses which issue you mean.

## Develop

Requirements: Node.js 24 and the Forge CLI, see
[Set up Forge](https://developer.atlassian.com/platform/forge/set-up-forge/).

- `npm test` runs the automated tests (triage brain, storage,
  cache, feedback, settings, issue key refusal, English output).
- `npm run lint` runs ESLint over `src/`.
- `forge deploy` deploys to the development environment.
- `forge install` installs on an Atlassian site.

## License

MIT.
