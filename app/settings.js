import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { useWallets } from '../lib/store';
import { backupName, backupText, plural, readBackup } from '../lib/budget';
import { backupSupported, getReminder, keepPhotos, openBackup, saveBackup, setReminder } from '../lib/device';
import { Button, Card, ErrorText, HeaderButton, Segmented, TimeField, useAppTheme } from '../lib/ui';

const MODES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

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

// A daily notification, at a time the user picks, asking to log the day's spending.
function Reminder() {
  const { s, colors } = useAppTheme();
  const [on, setOn] = useState(false);
  const [time, setTime] = useState({ hour: 20, minute: 0 });
  const [error, setError] = useState(null);
  useEffect(() => { getReminder().then((r) => { if (r.time) setTime(r.time); setOn(r.on); }); }, []);

  const apply = async (next, t) => {
    setError(null);
    try {
      const ok = await setReminder(next ? t : null);
      setTime(t);
      setOn(next && ok);
      if (!ok) setError('Notifications are off for Wallets. Turn them on in your phone settings.');
    } catch {
      setError("Couldn't change the reminder.");
    }
  };

  return (
    <Card>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Daily reminder</Text>
          <Text style={s.tiny}>A nudge to log the day's spending</Text>
        </View>
        <Switch value={on} onValueChange={(v) => apply(v, time)} trackColor={{ true: colors.primary }} accessibilityLabel="Daily reminder" />
      </View>
      {on && <TimeField label="Reminder time" value={time} onChange={(t) => apply(true, t)} />}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

// Save all data to a file the user keeps (e.g. in Google Drive), or replace it from one.
function Backup() {
  const { wallets, loadFailed, restoreBackup } = useWallets();
  const { s } = useAppTheme();
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const run = (failure, job) => async () => {
    setNote(null);
    setError(null);
    try { await job(); } catch { setError(failure); }
  };

  const save = run("Couldn't save the backup.", async () => {
    if (loadFailed) return setError("Your saved wallets couldn't be loaded, so there's nothing to back up. Restart the app and try again.");
    const name = await saveBackup(backupName(), backupText(wallets));
    if (name) setNote(`Saved ${name}`);
  });

  const restore = run("Couldn't read that file. Nothing was changed.", async () => {
    const text = await openBackup();
    if (text == null) return;
    const r = readBackup(text);
    if (r.error) return setError(r.error);
    await keepPhotos(wallets); // the replaced data's photos stay, in case its backup is restored later
    const apply = () => { restoreBackup(r.wallets); setNote(`Restored ${plural(r.wallets.length, 'wallet')}`); };
    if (!wallets.length && !loadFailed) return apply(); // nothing here to lose
    Alert.alert('Replace your data?',
      loadFailed ? `Your saved wallets couldn't be loaded, but they may still be on this phone. Restarting the app may bring them back. Replacing them with the ${plural(r.wallets.length, 'wallet')} in this backup can't be undone.`
        : `Your ${plural(wallets.length, 'wallet')} will be replaced by the ${plural(r.wallets.length, 'wallet')} in this backup. You can undo right after.`, [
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
