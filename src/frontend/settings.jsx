import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Label,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// Halaman pengaturan SeverityScope (Day 3), modul jira:adminPage.
//
// Admin Jira mengatur definisi severity versi timnya sendiri: apa yang
// dihitung Critical, High, Medium, Low di tim ini. Definisi tersimpan
// di Forge storage lewat resolver saveSettings, dan definisi level
// hasil triase ditampilkan di panel/agen di samping saran severity,
// supaya saran selalu bisa dibaca dengan bahasa tim sendiri.
//
// Mengubah definisi juga membatalkan cache triase lama (sidik jari
// pengaturan ikut dibandingkan), jadi hasil lama tidak disajikan
// seolah-olah memakai definisi baru.

const LEVELS = ['Critical', 'High', 'Medium', 'Low'];

const App = () => {
  const [definitions, setDefinitions] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('getSettings')
      .then((response) => {
        setDefinitions(response.definitions);
      })
      .catch(() => {
        setError('Settings could not be loaded. Try reloading this page.');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const onChange = (level, value) => {
    setSaved(false);
    setDefinitions((current) => ({ ...current, [level]: value }));
  };

  const onSave = async () => {
    if (!definitions || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      const response = await invoke('saveSettings', { definitions });
      setDefinitions(response.definitions);
      setSaved(true);
    } catch (err) {
      setError('Settings could not be saved. Try again in a moment.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <Stack space="space.200">
        <Heading size="medium">SeverityScope Settings</Heading>
        <Box>
          <Spinner size="medium" />
          <Text>Loading settings...</Text>
        </Box>
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      <Heading size="medium">SeverityScope Settings</Heading>
      <Text>
        Write your team's own severity definitions. Each definition is
        shown beside the severity suggestion in the issue panel and the
        agent answer, so everyone reads the suggestion in the same
        language. Clear a level to return to the default definition.
      </Text>

      {error && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {saved && (
        <SectionMessage appearance="success" title="Saved">
          <Text>
            Severity definitions saved. The next triage uses these
            definitions, and older stored results are no longer reused.
          </Text>
        </SectionMessage>
      )}

      {definitions && LEVELS.map((level) => (
        <Box key={level}>
          <Label labelFor={`definition-${level}`}>{level}</Label>
          <TextArea
            id={`definition-${level}`}
            name={`definition-${level}`}
            value={definitions[level] || ''}
            minimumRows={2}
            maxLength={500}
            onChange={(event) => onChange(level, event.target.value)}
          />
        </Box>
      ))}

      <Button appearance="primary" onClick={onSave} isDisabled={!definitions || isSaving}>
        Save severity definitions
      </Button>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
