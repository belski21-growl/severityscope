# SeverityScope Privacy Policy

Last updated: 14 December 2026

SeverityScope is a Jira issue triage app built on Atlassian Forge by
Belski Labs. It suggests a severity, a priority, a likely component,
and concrete next steps for an issue, through an issue panel, a Rovo
agent, and MCP tools that share one deterministic triage brain.

## What data SeverityScope stores

SeverityScope stores data only in Atlassian Forge app storage
(`storage:app`), inside your own Atlassian site. It runs no external
server and sends no issue data to Belski Labs or to any third party.

The stored data is:

- Triage history per issue: the most recent 20 triage results for an
  issue, including the suggested severity and priority, the score,
  the reasons, the suggested component, the next steps, and the time
  of the triage.
- Triage cache: when an issue has not changed since its last triage,
  the stored result is shown again instead of being recomputed.
  Changing your team severity definitions invalidates the cache.
- Thumbs up and thumbs down feedback on a triage result, limited to
  one vote per Atlassian account per triage, so the same account
  cannot vote twice on the same result.
- Your team severity definitions, entered by a site administrator on
  the SeverityScope settings page, shown beside each suggestion so
  the team can judge severity against its own definitions.

## What SeverityScope reads

SeverityScope requests exactly two Forge scopes:

- `read:jira-work`: read access to Jira issues, used to fetch the
  issue being triaged and to list urgent issues. Calls run as the
  viewing user, so SeverityScope can only see issues that user can
  already see.
- `storage:app`: access to its own Forge app storage, for the data
  listed above.

SeverityScope has no Jira write scope. It cannot create, edit,
transition, comment on, or delete issues. It never modifies your
Jira data.

## What SeverityScope does not do

- It does not sell data. It does not share data with advertisers or
  data brokers.
- It does not send issue content to external AI services. The triage
  logic is deterministic code running inside Forge.
- It does not track users across sites or products, and it sets no
  cookies of its own.
- It does not store issue descriptions, comments, or attachments.
  The stored history holds the triage result, not a copy of the
  issue.

## Retention and deletion

Triage history is capped at the 20 most recent results per issue;
older results are dropped automatically. Stored data lives in Forge
app storage for your site and is removed when the app is uninstalled
from the site, following Atlassian Forge platform behavior.

## Contact

Questions about this policy or about SeverityScope data handling:
belskiraizo@gmail.com (Belski Labs).

If this policy changes, the updated version will be published in
this repository with a new date at the top.
