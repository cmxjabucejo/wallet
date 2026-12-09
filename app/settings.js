import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, Text } from 'react-native';
import { useWallets } from '../lib/store';
import { backupText, plural, readBackup, today } from '../lib/budget';
import { backupSupported, getReminder, openBackup, saveBackup, setReminder } from '../lib/device';
import { Button, Card, ErrorText, HeaderButton, Segmented, useAppTheme } from '../lib/ui';

const MODES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
const at = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });
const TIMES = [['off', 'Off'], ...[18, 20, 22].map((h) => [String(h), at(h)])];

export default function Settings() {
  const { s, mode, setMode } = useAppTheme();
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.list}>
      <Card>
        <Text style={s.title}>Appearance</Text>
        <Segmented options={MODES} value={mode} onChange={setMode} />
        <Text style={s.muted}>System follows your phone's light or dark setting</Text>
      </Card>
      {Platform.OS !== 'web' && <Reminder />}
      {backupSupported && <Backup />}
    </ScrollView>
  );
}

// A daily notification asking to log the day's spending.
function Reminder() {
  const { s } = useAppTheme();
  const [hour, setHour] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { getReminder().then(setHour); }, []);

  const pick = async (v) => {
    const h = v === 'off' ? null : Number(v);
    setError(null);
    try {
      const ok = await setReminder(h);
      setHour(ok ? h : null);
      if (!ok) setError('Notifications are off for Wallets. Turn them on in your phone settings.');
    } catch {
      setError("Couldn't change the reminder.");
    }
  };

  return (
    <Card>
      <Text style={s.title}>Daily reminder</Text>
      <Segmented options={TIMES} value={hour == null ? 'off' : String(hour)} onChange={pick} />
      <Text style={s.muted}>A nudge to log the day's spending</Text>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

// Save all data to a file the user keeps (e.g. in Google Drive), or replace it from one.
function Backup() {
  const { wallets, restoreBackup } = useWallets();
  const { s } = useAppTheme();
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const run = (failure, job) => async () => {
    setNote(null);
    setError(null);
    try { await job(); } catch { setError(failure); }
  };

  const save = run("Couldn't save the backup.", async () => {
    const name = await saveBackup(`wallets-backup-${today()}.json`, backupText(wallets));
    if (name) setNote(`Saved ${name}`);
  });

  const restore = run("Couldn't read that file. Nothing was changed.", async () => {
    const text = await openBackup();
    if (text == null) return;
    const r = readBackup(text);
    if (r.error) return setError(r.error);
    const apply = () => { restoreBackup(r.wallets); setNote(`Restored ${plural(r.wallets.length, 'wallet')}`); };
    if (!wallets.length) return apply(); // nothing here to lose
    Alert.alert('Replace your data?',
      `Your ${plural(wallets.length, 'wallet')} will be replaced by the ${plural(r.wallets.length, 'wallet')} in this backup. You can undo right after.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Replace', style: 'destructive', onPress: apply },
      ]);
  });

  return (
    <Card>
      <Text style={s.title}>Backup</Text>
      <Text style={s.muted}>Every wallet, budget and expense in one file you keep somewhere safe, like Documents or Google Drive. Android won't let apps save to Downloads. Receipt photos aren't included.</Text>
      <Button title="Save backup" onPress={save} />
      <HeaderButton title="Restore from a backup" onPress={restore} />
      {note && <Text style={s.muted}>{note}</Text>}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
