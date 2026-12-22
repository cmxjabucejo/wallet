import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { INDEX_KEY, OLD_KEY, deleteWallet, moveExpense, recurringFor, savePlan, today, walletKey } from './budget';
import { cleanPhotos } from './device';

const Ctx = createContext(null);
const warn = (msg) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert('Storage problem', msg));
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Reads saved wallets. Data from before per-wallet keys is read from its single key and moved on the first save.
// migrating: the old key may still exist, so it is deleted after the next save that works (a no-op when it's gone).
async function load() {
  const index = await AsyncStorage.getItem(INDEX_KEY);
  if (index == null) {
    const old = await AsyncStorage.getItem(OLD_KEY);
    return { ws: old ? JSON.parse(old) : [], onDisk: [], migrating: old != null };
  }
  const rows = await AsyncStorage.multiGet(JSON.parse(index).map(walletKey));
  if (rows.some(([, v]) => v == null)) throw new Error('A saved wallet is missing');
  const ws = rows.map(([, v]) => JSON.parse(v));
  return { ws, onDisk: ws, migrating: true };
}

export function WalletsProvider({ children }) {
  const [wallets, setWallets] = useState(null); // null = still loading
  const loaded = useRef(false); // set only after a good read, so a failed read never gets overwritten
  const [loadFailed, setLoadFailed] = useState(false);
  const warned = useRef(false);
  const saved = useRef(new Map()); // id -> wallet object as last written, so only changed wallets are written again
  const migrating = useRef(false); // delete the old single key once the new keys are written
  const queue = useRef(Promise.resolve()); // saves run one after another, each against the last one that worked
  const [undo, setUndo] = useState(null); // { label, prev }: the last delete, restorable for a few seconds

  useEffect(() => {
    load()
      .then(({ ws, onDisk, migrating: m }) => {
        saved.current = new Map(onDisk.map((w) => [w.id, w]));
        migrating.current = m;
        loaded.current = true;
        setWallets(ws);
        cleanPhotos(ws);
      })
      .catch(() => {
        setWallets([]);
        setLoadFailed(true);
        warn("Couldn't load your saved wallets. Changes won't be saved until you restart the app, so your data is kept safe.");
      });
  }, []);

  useEffect(() => {
    if (!wallets || !loaded.current) return;
    const ws = wallets;
    queue.current = queue.current.then(async () => {
      const { set, remove } = savePlan(saved.current, ws);
      await AsyncStorage.multiSet(set); // one transaction on Android: all of it is written, or none
      saved.current = new Map(ws.map((w) => [w.id, w]));
      if (remove.length) await AsyncStorage.multiRemove(remove).catch(() => {}); // unlisted keys are only clutter
      if (migrating.current) { await AsyncStorage.removeItem(OLD_KEY); migrating.current = false; }
    }).catch(() => {
      if (!warned.current) warn("Couldn't save your changes. Free up some storage space on your device.");
      warned.current = true;
    });
  }, [wallets]);

  // Any edit ends the undo window, so undo never rolls back a later change.
  const change = (fn) => { setUndo(null); setWallets(fn); };
  const remove = (label, fn) => { setUndo({ label, prev: wallets }); setWallets(fn); };
  const mapWallets = (fn) => (ws) => ws.map(fn);
  const inWallet = (wid, fn) => mapWallets((w) => (w.id === wid ? fn(w) : w));
  const inBudget = (wid, bid, fn) => inWallet(wid, (w) => ({ ...w, budgets: w.budgets.map((b) => (b.id === bid ? fn(b) : b)) }));

  const api = {
    wallets: wallets ?? [],
    loading: wallets === null,
    loadFailed,
    undo,
    restore: () => { setWallets(undo.prev); setUndo(null); },
    dismissUndo: () => setUndo(null),
    addWallet: ({ name, amount, start, end }) =>
      change((ws) => [...ws, { id: id(), name, amount, start, end, budgets: [] }]),
    updateWallet: (wid, patch) => change(inWallet(wid, (w) => ({ ...w, ...patch }))),
    removeWallet: (w) => remove(`Deleted wallet "${w.name}"`, (ws) => deleteWallet(ws, w)),
    updateBudget: (wid, bid, patch) => change(inBudget(wid, bid, (b) => ({ ...b, ...patch }))),
    // A new budget starts with the previous period's recurring expenses from the budget of the same name.
    addBudget: (wid, { name, mode, value, savings }) => change((ws) => inWallet(wid, (w) => ({
      ...w,
      budgets: [...w.budgets, { id: id(), name, mode, value, savings, expenses: recurringFor(ws, w, name).map((e) => ({ id: id(), ...e })) }],
    }))(ws)),
    removeBudget: (wid, b) =>
      remove(`Deleted budget "${b.name}"`, inWallet(wid, (w) => ({ ...w, budgets: w.budgets.filter((x) => x.id !== b.id) }))),
    // fields: { note, amount, date, recurring?, photo? }
    addExpense: (wid, bid, fields) => change(inBudget(wid, bid, (b) => ({ ...b, expenses: [{ id: id(), ...fields }, ...b.expenses] }))),
    // patch: { wid, bid, ...fields } — wid/bid are where the expense ends up.
    updateExpense: (wid, bid, eid, patch) => change((ws) => moveExpense(ws, wid, bid, eid, patch)),
    removeExpense: (wid, bid, e) =>
      remove(`Deleted "${e.note}"`, inBudget(wid, bid, (b) => ({ ...b, expenses: b.expenses.filter((x) => x.id !== e.id) }))),
    // Extras: money added to (or carried out of) a wallet during its period.
    addExtra: (wid, note, amount) => change(inWallet(wid, (w) => ({ ...w, extras: [...(w.extras ?? []), { id: id(), note, amount, date: today() }] }))),
    // A rollover is a pair of extras sharing one id, so deleting either side deletes both.
    rollover: (from, to, amount) => {
      const x = id();
      change(mapWallets((w) =>
        w.id === from.id ? { ...w, extras: [...(w.extras ?? []), { id: x, note: `Carried to ${to.name}`, amount: -amount, date: from.end }] }
          : w.id === to.id ? { ...w, extras: [...(w.extras ?? []), { id: x, note: `Carried from ${from.name}`, amount, date: to.start }] }
            : w));
    },
    // Replaces everything with a backup's wallets; undoable like a delete.
    // After a failed load it turns saving back on, with no undo: that would save the empty list.
    restoreBackup: (ws) => {
      if (!loadFailed) return remove('Restored backup', () => ws);
      loaded.current = true;
      setLoadFailed(false);
      change(() => ws);
    },
    removeExtra: (x) => remove(`Deleted "${x.note}"`, mapWallets((w) => ({ ...w, extras: (w.extras ?? []).filter((y) => y.id !== x.id) }))),
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export const useWallets = () => useContext(Ctx);
