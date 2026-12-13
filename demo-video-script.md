# SeverityScope demo video script (under 5 minutes)

Target length 4 minutes 30 seconds. Record in the user's Chrome,
demo site one-atlas-njtr.atlassian.net, project PLAT. Narration in
English, no music (Codegeist rules: all materials in English).
Prepare before recording: issue PLAT-25662 open in List view, one
Critical issue from the urgent list, the SeverityScope admin page
in another tab, Ask Rovo ready, MCP client connected (admin toggle
plus OAuth consent already done).

## Scene 1, the problem (0:00-0:30)

Screen: a long PLAT issue list.
Narration: "Dev teams drown in issues with unclear priority.
Manual triage eats time, severity is often a guess, and the issue
that matters sinks. This is SeverityScope, a triage agent that
lives inside Jira."

## Scene 2, panel triage (0:30-1:30)

Click: open PLAT-25662, View app actions, SeverityScope, the
"Triage this issue" button.
Show: severity Low with its reason and score, the team definition
beside it, suggested priority lowered from Critical, component
Infrastructure, 3 next steps, standup summary.
Narration: "One click gives severity with its reason, the
suggested priority, the likely component, three next steps, and a
standup summary. All suggestions, not verdicts, and no issue field
is changed automatically."

## Scene 3, cache and history (1:30-2:00)

Click: "Triage this issue" once more without changing the issue.
Show: the "From history" note, the triage count.
Narration: "The second triage is not recomputed. The issue has
not changed, so the stored result is shown, history included."

## Scene 4, feedback (2:00-2:20)

Click: the "Helpful" button.
Narration: "When a suggestion misses, the team corrects it with a
thumb. The vote is recorded per account and stays attached to
that triage result."

## Scene 5, team severity definitions (2:20-3:00)

Click: admin tab, Administration, Connected apps, SeverityScope,
Configure. Change the Low definition to the team's own sentence,
save. Back to the panel, triage again.
Show: the new definition appears, the result is recomputed, not
cached.
Narration: "Severity definitions are not ours, they are the
team's own language. Admins define what Critical through Low
mean, and changing a definition automatically invalidates old
results."

## Scene 6, Rovo agent (3:00-3:50)

Click: Ask Rovo, pick SeverityScope, send "Triage issue
PLAT-25662", then "Which issues are most urgent today?".
Narration: "The same brain answers in Rovo chat: triage one
issue, or list the most urgent today, ranked by severity and
score."

## Scene 7, MCP for external agents (3:50-4:20)

Screen: an MCP client calling the triage-issue-action tool for
PLAT-25662, same result as the panel. Also show the call without
an issueKey being refused.
Narration: "External agents call the same triage over MCP, with
that user's own Jira permissions. Without an issue key, the call
is refused. Read-only, it writes nothing to Jira."

## Scene 8, close (4:20-4:30)

Screen: the SeverityScope panel.
Narration: "SeverityScope: one triage brain, three surfaces,
panel, Rovo, and MCP. Suggestions you can explain, decisions stay
with the team."

## Recording notes

- Follow the click order exactly as scripted, no improvising
  mid-recording.
- If a live result differs from the script, stop, note it, do not
  force a match.
- Close other tabs, hide notifications, browser zoom 100 percent.
- After recording: watch it back in full, check the voice is
  clear and the length is under 5 minutes before upload.
