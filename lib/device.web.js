// Web stand-ins for device.js. Browsers get no budget notifications.
// shortcut: no receipt photos on web; it would need IndexedDB, since photo data URLs overflow localStorage.
export const notify = async () => {};
export const photosSupported = false;
export const pickPhoto = async () => null;
export const photoUri = () => null;
// shortcut: no reminders or backup files on web; the phone app is the real one, web is for quick previews.
export const getReminder = async () => ({ time: null, on: false });
export const setReminder = async () => false;
export const backupSupported = false;
export const saveBackup = async () => null;
export const openBackup = async () => null;
export const cleanPhotos = () => {};
export const keepPhotos = async () => {};
