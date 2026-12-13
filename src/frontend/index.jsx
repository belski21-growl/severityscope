import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';

// Panel triase issue Jira (Day 1 MVP).
// Alur: baca issue key dari konteks panel -> tombol "Triase issue ini"
// memanggil resolver triageIssue -> hasil tampil di panel.
// Semua logika skor tinggal di resolver + src/triage.js; file ini hanya
// menampilkan hasil dan tidak menghitung apa pun sendiri.

// Warna label severity di panel.
const SEVERITY_APPEARANCE = {
  Critical: 'removed',
  High: 'moved',
  Medium: 'new',
  Low: 'default',
};

const App = () => {
  const [issueKey, setIssueKey] = useState(null);
  const [contextError, setContextError] = useState(null);
  const [result, setResult] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [isVoting, setIsVoting] = useState(false);
  const [history, setHistory] = useState(null);

  useEffect(() => {
    view.getContext().then((context) => {
      const key = context && context.extension && context.extension.issue
        ? context.extension.issue.key
        : null;
      if (key) {
        setIssueKey(key);
        // Riwayat terakhir (Day 4): tampilkan triase sebelumnya tanpa
        // hitung ulang, datanya sudah ada di storage sejak Day 3.
        invoke('getTriageHistory', { issueKey: key })
          .then(setHistory)
          .catch(() => setHistory(null));
      } else {
        setContextError('Could not read the issue key from the panel. Open this panel from a Jira issue.');
      }
    }).catch(() => {
      setContextError('Could not read the panel context. Try reloading this issue.');
    });
  }, []);

  const onTriage = async () => {
    if (!issueKey) return;
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      const triage = await invoke('triageIssue', { issueKey });
      setResult(triage);
      setFeedback(triage.feedback || null);
    } catch (err) {
      setError('Triage failed. Try again in a moment.');
    } finally {
      setIsLoading(false);
    }
  };

  // Umpan balik jempol (Day 3): koreksi manusia atas saran otomatis.
  // Suara menempel ke record triase yang sedang tampil, satu akun satu
  // suara, dan tidak mengubah field issue apa pun.
  const onVote = async (vote) => {
    if (!issueKey || !result || !result.triageId || isVoting) return;
    setIsVoting(true);
    try {
      const summary = await invoke('submitFeedback', {
        issueKey,
        triageId: result.triageId,
        vote,
      });
      setFeedback(summary);
    } catch (err) {
      setError('Feedback could not be saved. Try again in a moment.');
    } finally {
      setIsVoting(false);
    }
  };

  return (
    <Stack space="space.200">
      <Heading size="medium">SeverityScope</Heading>
      <Text>
        Issue triage agent: reads the summary, description, comments, and
        linked issues, then suggests severity, priority, likely component,
        and next steps.
      </Text>

      {issueKey && (
        <Text>
          Issue: {issueKey}
        </Text>
      )}
      {contextError && (
        <SectionMessage appearance="warning" title="Context not found">
          <Text>{contextError}</Text>
        </SectionMessage>
      )}

      {!result && history && history.latest && (
        <SectionMessage appearance="information" title="Last triage">
          <Text>
            This issue has been triaged {history.historyCount} time(s).
            Last severity {history.latest.severity} (score {history.latest.score})
            on {new Date(history.latest.triagedAt).toLocaleString('en-US')}.
            Click the button below to triage again; if the issue has not
            changed, the stored result is shown.
          </Text>
        </SectionMessage>
      )}

      <Button
        appearance="primary"
        onClick={onTriage}
        isDisabled={!issueKey || isLoading}
      >
        Triage this issue
      </Button>

      {isLoading && (
        <Box>
          <Spinner size="medium" />
          <Text>Analyzing the issue...</Text>
        </Box>
      )}

      {error && (
        <SectionMessage appearance="error" title="Triage failed">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {result && (
        <Stack space="space.200">
          <Box>
            <Text>
              Severity:{' '}
              <Lozenge appearance={SEVERITY_APPEARANCE[result.severity] || 'default'}>
                {result.severity}
              </Lozenge>
            </Text>
            <Text>{result.severityReason}</Text>
            <Text>Score: {result.score}</Text>
            {result.severityDefinition && (
              <Text>
                {result.severity} by your team definition: {result.severityDefinition}
              </Text>
            )}
            {result.fromCache && (
              <SectionMessage appearance="information" title="From history">
                <Text>
                  Stored result from the previous triage. The issue has not
                  changed since then, so it was not recomputed.
                </Text>
              </SectionMessage>
            )}
            {typeof result.historyCount === 'number' && (
              <Text>
                This issue has been triaged {result.historyCount} time(s).
              </Text>
            )}
          </Box>

          <Box>
            <Heading size="small">Suggested priority: {result.suggestedPriority}</Heading>
            <Text>{result.priorityReason}</Text>
          </Box>

          <Box>
            <Heading size="small">Likely component</Heading>
            <List>
              {result.components.map((component) => (
                <ListItem key={component.name}>
                  <Text>
                    {component.name} - {component.reason}
                  </Text>
                </ListItem>
              ))}
            </List>
          </Box>

          <Box>
            <Heading size="small">3 next steps</Heading>
            <List>
              {result.nextSteps.map((step, index) => (
                <ListItem key={index}>
                  <Text>
                    {index + 1}. {step}
                  </Text>
                </ListItem>
              ))}
            </List>
          </Box>

          <Box>
            <Heading size="small">Standup summary</Heading>
            <Text>{result.standupSummary}</Text>
          </Box>

          <Box>
            <Heading size="small">Was this suggestion helpful?</Heading>
            <Button
              onClick={() => onVote('up')}
              isDisabled={isVoting || !result.triageId}
            >
              Helpful{feedback ? ` (${feedback.up})` : ''}
            </Button>
            <Button
              onClick={() => onVote('down')}
              isDisabled={isVoting || !result.triageId}
            >
              Not quite{feedback ? ` (${feedback.down})` : ''}
            </Button>
            {feedback && feedback.myVote && (
              <Text>
                Your vote is recorded: {feedback.myVote === 'up' ? 'helpful' : 'not quite'}.
                Click the other option to change it.
              </Text>
            )}
          </Box>

          <SectionMessage appearance="information" title="A suggestion, not a verdict">
            <Text>
              This is an automatic suggestion from SeverityScope based on
              deterministic rules (not AI). The final decision stays with
              the team.
            </Text>
          </SectionMessage>
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
