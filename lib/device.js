// Phone-only features: notifications, receipt photos and backup files. Web gets the no-op device.web.js instead.
import * as Notifications from 'expo-notifications';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { photoName, usedPhotoNames } from './budget';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

let channel = false; // whether our 'default' channel exists; otherwise Android uses expo-notifications' fallback channel

// Asks for notification permission the first time. Returns whether notifications are allowed.
async function allowed() {
  // Android 13+ only shows the permission prompt once a channel exists. Creating it fails inside Expo Go
  // (NullPointerException from its scoped channels), which must not block notifications, so it is best effort.
  channel = await Notifications.setNotificationChannelAsync('default', { name: 'Budget alerts and reminders', importance: Notifications.AndroidImportance.DEFAULT })
    .then(() => true, () => false);
  let { granted } = await Notifications.getPermissionsAsync();
  if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());
  return granted;
}

// Shows a notification now; does nothing if notifications are denied.
export async function notify(title, body) {
  try {
    if (await allowed()) await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch {}
}

const REMINDER = 'daily-reminder';
// The hour of the daily "log your spending" reminder, or null when it's off.
export const getReminder = async () => {
  const h = await AsyncStorage.getItem(REMINDER).catch(() => null);
  return h ? Number(h) : null;
};
// Turns the daily reminder on at `hour`:00, or off with null. Returns false when notifications are denied (the reminder stays off).
export async function setReminder(hour) {
  await Notifications.cancelScheduledNotificationAsync(REMINDER).catch(() => {});
  await AsyncStorage.removeItem(REMINDER).catch(() => {});
  if (hour == null) return true;
  if (!(await allowed())) return false;
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER,
    content: { title: 'Anything to log today?', body: "Add today's expenses so your forecast stays right" },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute: 0, ...(channel && { channelId: 'default' }) },
  });
  await AsyncStorage.setItem(REMINDER, String(hour));
  return true;
}

export const backupSupported = true;
const cancelled = (e) => /cancel/i.test(String(e?.message));

// Writes the backup into a folder the user picks (Downloads, Google Drive, ...). Returns the file name, or null if they cancel.
export async function saveBackup(name, text) {
  let dir;
  try { dir = await Directory.pickDirectoryAsync(); } catch (e) { if (cancelled(e)) return null; throw e; }
  const file = dir.createFile(name, 'application/json');
  await file.write(text);
  return file.name;
}

// Lets the user pick a backup file and returns its text, or null if they cancel.
export async function openBackup() {
  try {
    const r = await File.pickFileAsync({ mimeTypes: '*/*' }); // Drive often labels .json files as binary, so accept any file and check its contents
    return r.canceled ? null : await r.result.text();
  } catch (e) {
    if (cancelled(e)) return null;
    throw e;
  }
}

export const photosSupported = true;
const receipts = () => new Directory(Paths.document, 'receipts');

// Expenses store a photo's file name, not its full path: iOS moves the app's Documents folder on every app update.
export const photoUri = (photo) => new File(receipts(), photoName(photo)).uri;

// Takes or picks a photo and copies it out of the picker's cache, which the OS may clear. Returns its file name, or null.
export async function pickPhoto(camera) {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return null;
  const pick = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const r = await pick({ mediaTypes: ['images'], quality: 0.5 });
  if (r.canceled || !r.assets?.length) return null;
  const dir = receipts();
  dir.create({ idempotent: true });
  const src = new File(r.assets[0].uri);
  const dest = new File(dir, `${Date.now()}${src.extension}`);
  await src.copy(dest);
  return dest.name;
}

// Deletes receipt files no expense points to (left behind by deleted expenses). Only call with successfully loaded data.
export function cleanPhotos(wallets) {
  try {
    const dir = receipts();
    if (!dir.exists) return;
    const used = usedPhotoNames(wallets);
    for (const f of dir.list()) if (f instanceof File && !used.has(f.name)) f.delete();
  } catch {}
}
