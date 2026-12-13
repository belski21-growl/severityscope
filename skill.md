# SeverityScope skill

SeverityScope is a Jira issue triage agent built on Atlassian Forge. It
reads one Jira issue (summary, description, comments, linked issues,
current priority, components) and suggests severity, priority, likely
component, three concrete next steps, and a one-paragraph standup
summary, each with its reason. The same triage brain powers the Jira
issue panel, the Rovo agent, and this MCP server, so every surface
gives the same answer for the same issue.

Concrete example: a support lead opens the panel on a Critical-priority
story whose content shows no damage signal. SeverityScope suggests Low
with the reason stated, instead of echoing the inflated priority, and
the team can vote thumbs up or down on that suggestion in the panel.
Repeat triage of an unchanged issue returns the stored result
(`fromCache: true`) with a history count, so usage is visible, not a
one-off demo click.

## MCP tools

The Forge app declares a `rovo:mcp` module named `SeverityScope` that
exposes two existing Forge actions as MCP tools. External agents
(Claude, Cline, or any MCP client connected to the Atlassian MCP
server for the site where SeverityScope is installed) call them by their
action keys. In an external MCP client the tools appear with an
environment suffix, for example `triage-issue-action_development`
and `list-urgent-issues-action_development` in the development
environment:

### triage-issue-action (triage_issue)

Triage one Jira issue by key.

Input:

- `issueKey` (string, required): the Jira issue key, for example
  `PROJ-123`. Calling without an issue key is refused with an error;
  the tool never guesses which issue you mean.

Output fields include:

- `severity`: Critical, High, Medium, or Low, plus `severityReason`
  and `severityDefinition` (the team's own definition of that level,
  editable by a Jira admin in SeverityScope Settings).
- `score` and `signals`: the deterministic signal breakdown behind
  the severity.
- `suggestedPriority` and `priorityReason`.
- `components`: likely components with reasons.
- `nextSteps`: three concrete steps.
- `standupSummary`: one paragraph for daily standup.
- `triageId`, `triagedAt`, `fromCache`, `historyCount`, `feedback`:
  history and thumbs up/down counts for this issue.
- `disclaimer`: the result is an automatic suggestion, not a verdict.

### list-urgent-issues-action (list_urgent_issues)

List the most urgent open issues right now.

Input:

- `maxResults` (integer, optional): how many issues to return,
  default 5, clamped to 1..10.

Output: `issues` sorted most urgent first (severity, then triage
score, then most recently updated), `totalTriaged`, `totalFetched`,
`windowDescription`, and `disclaimer`. The window is unresolved
issues updated in the last 24 hours. An empty window returns an empty
list with a note; the tool never invents issues.

## Boundaries (what SeverityScope refuses to do)

- Read-only on Jira. It never comments, never changes fields, never
  assigns issues. Suggestions only; a human executes.
- It only reads data the asking user can already see (`api.asUser()`,
  scope `read:jira-work`). Its own history, feedback, and settings
  live in Forge storage (scope `storage:app`).
- No external LLM key and no data leaves Atlassian. Scoring is
  deterministic rules with stated reasons, so the same issue always
  gets the same suggestion until the issue or the team definitions
  change.

## Install

Install the Forge app on a Jira Cloud site, then:

1. Open any issue and open the SeverityScope panel (under View app
   actions if it is not pinned) to triage from the panel.
2. Ask the SeverityScope Rovo agent: "Triage issue PROJ-123" or "Which
   issues are most urgent today?".
3. Connect an external MCP client to SeverityScope's Atlassian MCP
   endpoint and call the two tools above. External exposure is off by
   default: a site or org admin first enables it in Atlassian
   Administration under Apps > Sites > (your site) > Connected apps >
   SeverityScope, turning on the tools to expose. Then add this remote
   MCP server URL to the client:
   `https://mcp.atlassian.com/forge/39a73728-5d5b-4ad0-8822-0618d0e425aa`
   Connecting opens an OAuth 2.1 consent screen where the user picks
   the site and approves the app's scopes and tools; calls then run
   with that user's own Jira permissions.
4. A Jira admin can edit severity definitions under SeverityScope
   Settings in Jira administration.

## License

MIT. This skill file is open-source documentation for the SeverityScope
Forge app.
