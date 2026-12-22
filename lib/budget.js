// Pure money logic, kept separate so it can be checked with plain node.
// Rounds to whole cents, so float drift (0.1 + 0.2 - 0.3) never shows as "-0.00". `+ 0` turns -0 into 0.
export const cents = (n) => Math.round(n * 100) / 100 + 0;

export const allotted = (wallet, b) =>
  cents(b.mode === 'percent' ? (wallet.amount * b.value) / 100 : b.value);

export const spent = (b) => cents(b.expenses.reduce((s, e) => s + e.amount, 0));
// A savings budget's unspent allotment is set aside: it is not available to spend. Its expenses are withdrawals.
export const reservedIn = (w, b) => (b.savings ? Math.max(0, cents(allotted(w, b) - spent(b))) : 0);

// Money added during the period (income, rollovers in) minus rollovers out.
const extrasTotal = (w) => (w.extras ?? []).reduce((s, x) => s + x.amount, 0);
// Money in can be allotted to budgets; money carried out is ignored, so an ended wallet's budgets stay valid.
const moneyIn = (w) => (w.extras ?? []).reduce((s, x) => s + Math.max(0, x.amount), 0);

export const summary = (wallet) => {
  const totalAllotted = cents(wallet.budgets.reduce((s, b) => s + allotted(wallet, b), 0));
  const totalSpent = cents(wallet.budgets.reduce((s, b) => s + spent(b), 0));
  const total = cents(wallet.amount + extrasTotal(wallet));
  const reserved = cents(wallet.budgets.reduce((s, b) => s + reservedIn(wallet, b), 0));
  // Savings withdrawals come out of money set aside, so they count neither as money to spend nor as spending.
  const withdrawn = cents(wallet.budgets.reduce((s, b) => s + (b.savings ? spent(b) : 0), 0));
  return {
    totalAllotted,
    unallocated: cents(wallet.amount + moneyIn(wallet) - totalAllotted),
    totalSpent,
    total,
    reserved,
    spendable: cents(total - reserved - withdrawn), // what the wallet has to spend; `remaining` is what's still available of it
    used: cents(totalSpent - withdrawn), // day-to-day spending: spendable - used = remaining
    remaining: cents(total - reserved - totalSpent),
  };
};

// Unallocated amount ignoring one budget, so an edited budget can reuse its own share.
export const freeFor = (wallet, exceptId) =>
  summary({ ...wallet, budgets: wallet.budgets.filter((b) => b.id !== exceptId) }).unallocated;

// Returns an error message, or null when the budget fits in the wallet.
export const budgetError = (wallet, mode, value, exceptId) => {
  if (!(value > 0)) return 'Enter a value greater than 0.';
  if (mode === 'percent' && value > 100) return 'Percentage cannot exceed 100.';
  const amount = allotted(wallet, { mode, value });
  const free = freeFor(wallet, exceptId);
  if (amount > free + 0.005) return `Only ${money(free)} left to allot.`;
  return null;
};

export const amountError = (wallet, amount) => {
  if (!(amount > 0)) return 'Enter an amount greater than 0.';
  const { totalAllotted, unallocated } = summary({ ...wallet, amount });
  if (unallocated < -0.005) return `Budgets already allot ${money(totalAllotted)}.`;
  return null;
};

// Days are local 'YYYY-MM-DD' strings, so plain string comparison orders them.
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => ymd(new Date());
// Older expenses hold a full ISO timestamp instead of a day.
export const dayOf = (date) => (date.length === 10 ? date : ymd(new Date(date)));
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseDay(s)) === s;
export const fmtDay = (s) => parseDay(s).toLocaleDateString();
export const inRange = (w, day) => !!w.start && w.start <= day && day <= w.end;
export const walletFor = (wallets, day) => wallets.find((w) => inRange(w, day));
// Wallets may overlap (a salary and a side income in the same month), so a day can belong to several.
export const walletsFor = (wallets, day) => wallets.filter((w) => inRange(w, day));
// Today, or the wallet's first day when today is outside its range.
export const defaultDay = (w) => (!w?.start || inRange(w, today()) ? today() : w.start);

export const fmtShort = (s) => parseDay(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
// Round absorbs the DST hour.
export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
export const relDay = (s, now = today()) => {
  const n = daysBetween(s, now);
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : fmtShort(s);
};
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const phaseOf = (w, day = today()) => (day < w.start ? 'Upcoming' : day > w.end ? 'Ended' : 'Active');
// Share of an active wallet's period that has passed, today included (0 to 1); null when the wallet isn't active.
export const paceOf = (w, day = today()) =>
  w.start && phaseOf(w, day) === 'Active' ? (daysBetween(w.start, day) + 1) / (daysBetween(w.start, w.end) + 1) : null;

// Burn-rate forecast of `total` money over wallet w's date range, from expenses `es`, as of `day` (today counts as elapsed).
// points: one cumulative value per day of the range, actual up to `day`, then projected at the average daily rate.
// Recurring expenses (rent, bills) and expenses dated after `day` count as used, but not toward the daily rate:
// a big one-off payment early in the period would otherwise make the money seem to run out far too soon.
export const forecast = (w, es, total, day = today()) => {
  if (!w.start) return null;
  const length = daysBetween(w.start, w.end) + 1;
  const elapsed = Math.min(Math.max(daysBetween(w.start, day) + 1, 0), length);
  const byDay = {};
  let used = 0;
  let past = 0;
  for (const e of es) {
    const d = dayOf(e.date);
    byDay[d] = (byDay[d] ?? 0) + e.amount;
    used += e.amount;
    if (d <= day && !e.recurring) past += e.amount;
  }
  used = cents(used);
  const rate = elapsed ? past / elapsed : 0;
  const left = cents(total - used);
  const lasts = left <= 0 ? 0 : rate > 0 ? Math.floor(left / rate) : Infinity;
  let run = 0;
  const points = Array.from({ length }, (_, i) => {
    const d = addDays(w.start, i);
    run += byDay[d] ?? 0;
    const future = i >= elapsed;
    return { day: d, value: future ? run + rate * (i + 1 - elapsed) : run, future };
  });
  return {
    phase: phaseOf(w, day),
    length, elapsed, daysToEnd: length - elapsed, used, left, rate, lasts,
    runOut: Number.isFinite(lasts) ? addDays(day, lasts) : null,
    projected: used + rate * (length - elapsed),
    points,
  };
};

export const timeline = (w, f) =>
  f.phase === 'Upcoming' ? `Starts ${fmtShort(w.start)}`
    : f.phase === 'Ended' ? `Ended ${fmtShort(w.end)}`
      : `Day ${f.elapsed} of ${f.length} · ${plural(f.daysToEnd, 'day')} to go`;

export const lastsLabel = (f) =>
  f.left <= 0 ? 'Used up' : f.rate > 0 ? `lasts ~${plural(f.lasts, 'day')}` : 'no daily spending yet';

// Dated wallets by start date.
const ranged = (ws) => ws.filter((w) => w.start).sort((a, b) => a.start.localeCompare(b.start));
export const nextWallet = (ws, w) => ranged(ws).find((x) => x.start > w.end);
// Where an ended wallet's leftover can be carried: every later wallet that starts while the next one is running,
// so a side wallet starting first doesn't hide the salary wallet starting the same week.
export const carryTargets = (ws, w) => {
  const next = nextWallet(ws, w);
  return next ? ranged(ws).filter((x) => x.start > w.end && x.start <= next.end) : [];
};

// Recurring expenses of budget `name` in the latest earlier wallet that has it, copied to the same day of w's period
// (capped at its end). Looks past wallets without it, such as a side-income wallet running alongside.
export const recurringFor = (ws, w, name) => {
  const p = ranged(ws).filter((x) => x.end < w.start && x.budgets.some((b) => b.name === name)).pop();
  const b = p?.budgets.find((x) => x.name === name);
  // Bills a wallet running at the same time already has under this name are not copied again.
  const have = new Set(ws.filter((x) => x.start <= w.end && w.start <= x.end).flatMap((x) => x.budgets)
    .filter((x) => x.name === name).flatMap((x) => x.expenses).filter((e) => e.recurring).map((e) => e.note));
  return (b?.expenses ?? []).filter((e) => e.recurring && !have.has(e.note)).map((e) => {
    const d = addDays(w.start, daysBetween(p.start, dayOf(e.date)));
    return { note: e.note, amount: e.amount, recurring: true, date: d > w.end ? w.end : d };
  });
};

// Message when spending moves a budget past 80% or past 100% of its limit, else null.
export const budgetAlert = (name, limit, before, after) => {
  const over = (v) => v > limit + 0.005;
  if (over(after) && !over(before)) return `${name} is over budget by ${money(after - limit)}.`;
  if (after >= 0.8 * limit && before < 0.8 * limit && !over(after)) return `${name} has used ${Math.round((after / limit) * 100)}% of its ${money(limit)} budget.`;
  return null;
};

// What a wallet's projection runs on: its day-to-day expenses and the money they can use, which leaves exactly
// summary(w).remaining. Savings withdrawals come out of money set aside, so they neither use it up nor predict spending.
export const walletBasis = (w) => ({
  expenses: w.budgets.filter((b) => !b.savings).flatMap((b) => b.expenses),
  total: summary(w).spendable,
});

// Every expense with its wallet and budget, newest first.
export const expenseRows = (wallets) => wallets
  .flatMap((w) => w.budgets.flatMap((b) => b.expenses.map((e) => ({ w, b, e, day: dayOf(e.date) }))))
  .sort((p, q) => q.day.localeCompare(p.day));

// Range is required, must be valid, and keep the wallet's expenses inside. It may overlap other wallets.
export const rangeError = (wallets, wid, start, end) => {
  if (!start || !end) return 'Pick a start and end date.';
  if (!isDay(start) || !isDay(end)) return 'Dates must be YYYY-MM-DD.';
  if (start > end) return 'Start date must be on or before end date.';
  const self = wallets.find((w) => w.id === wid);
  const outside = self?.budgets.some((b) => b.expenses.some((e) => !inRange({ start, end }, dayOf(e.date))));
  if (outside) return 'Some expenses fall outside this range.';
  return null;
};

// Edit an expense, moving it to budget `to.bid` in wallet `to.wid` (they may be its current ones).
export const moveExpense = (wallets, wid, bid, eid, { wid: toW, bid: toB, ...fields }) => {
  const old = wallets.find((w) => w.id === wid)?.budgets.find((b) => b.id === bid)?.expenses.find((e) => e.id === eid);
  if (!old) return wallets;
  return wallets.map((w) => ({
    ...w,
    budgets: w.budgets.map((b) => {
      const rest = b.expenses.filter((e) => e.id !== eid);
      return { ...b, expenses: w.id === toW && b.id === toB ? [{ ...old, ...fields }, ...rest] : rest };
    }),
  }));
};

export const parseAmount = (text) => {
  const t = String(text).trim();
  // "12,50" and ",5" use a decimal comma (the number keyboard in many languages); otherwise commas group thousands, as in
  // "1,234.50". A comma after a dot ("1.234,56") can't be read safely either way, so it is refused.
  if (/\..*,/.test(t)) return NaN;
  const n = Number(/^\d*,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

export const money = (n) =>
  cents(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Removes wallet w and the other half of its rollovers (a rollover is a pair of extras sharing one id),
// so money carried to or from it goes back to the neighbouring wallet.
export const deleteWallet = (wallets, w) => {
  const paired = new Set((w.extras ?? []).map((x) => x.id));
  return wallets.filter((x) => x.id !== w.id)
    .map((x) => (x.extras?.some((y) => paired.has(y.id)) ? { ...x, extras: x.extras.filter((y) => !paired.has(y.id)) } : x));
};

// Reminder time, stored as 'HH:MM'. Builds before custom times stored just the hour ('22').
export const parseTime = (t) => {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(t ?? '');
  const hour = m && Number(m[1]);
  const minute = m && Number(m[2] ?? 0);
  return m && hour < 24 && minute < 60 ? { hour, minute } : null;
};
export const fmtTime = ({ hour, minute }) => new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// Receipt photos are stored by file name. Expenses saved before that hold a full file uri: its last part is the name.
export const photoName = (photo) => photo.split('/').pop();
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
// File names that expenses point to, raw and uri-decoded, so a file is never wrongly taken as unused.
export const usedPhotoNames = (wallets) => new Set(wallets.flatMap((w) => w.budgets.flatMap((b) => b.expenses
  .filter((e) => e.photo).flatMap((e) => [photoName(e.photo), decode(photoName(e.photo))]))));

// Money used per category: spending, plus what savings categories set aside.
const spentByCategory = (wallets) => {
  const by = {};
  for (const w of wallets) for (const b of w.budgets) by[b.name] = (by[b.name] ?? 0) + spent(b) + reservedIn(w, b);
  return by;
};

// Spending per category over the last `n` dated wallets up to and including w, oldest first; null with fewer than two.
// Only wallets sharing a category with w count, so a side wallet in between isn't taken for the previous month.
// rows: { name, values (one per period), now, before (the previous period) }, biggest current spend first.
export const categoryTrends = (wallets, w, n = 6) => {
  if (!w.start) return null;
  const names = new Set(w.budgets.map((b) => b.name));
  const periods = ranged(wallets).filter((x) => x.start <= w.start && (x === w || x.budgets.some((b) => names.has(b.name)))).slice(-n);
  if (periods.length < 2) return null;
  const by = periods.map((p) => spentByCategory([p]));
  const rows = [...new Set(by.flatMap(Object.keys))]
    .map((name) => {
      const values = by.map((m) => cents(m[name] ?? 0));
      return { name, values, now: values[values.length - 1], before: values[values.length - 2] };
    })
    .filter((r) => r.values.some((v) => v))
    .sort((a, b) => b.now - a.now || b.before - a.before);
  return { periods, rows };
};

// Day-to-day spending of budget b up to `day`. Recurring bills (rent) are fixed, so advice never asks to cut them.
const dayToDay = (b, day) => b.expenses.filter((e) => !e.recurring && dayOf(e.date) <= day);
const sum = (es) => cents(es.reduce((s, e) => s + e.amount, 0));
const lengthOf = (w) => daysBetween(w.start, w.end) + 1;

// Where to cut back in active wallet w, once `minDays` of it have passed (earlier, one big shop looks like a trend).
// cut: at today's day-to-day pace the money left runs out before the end; how much to cut, and the new daily amount for
// the biggest categories: their share of `allowed`, or less when the category's own limit needs less.
// Savings withdrawals don't count: they come out of money set aside.
// items: categories spending `factor` times faster than usual (their average over the last 3 periods that had them) or on pace to pass
// their limit, biggest overspend first, each with a daily amount to keep to and its biggest expenses to rethink.
// Savings budgets and recurring bills are left out.
export const spendingAdvice = (wallets, w, day = today(), { factor = 1.25, minDays = 5 } = {}) => {
  const none = { cut: null, items: [] };
  if (!w?.start || phaseOf(w, day) !== 'Active') return none;
  const length = lengthOf(w);
  const elapsed = daysBetween(w.start, day) + 1;
  if (elapsed < minDays) return none;
  const daysLeft = length - elapsed;
  const earlier = ranged(wallets).filter((x) => x.end < w.start);
  const { spendable, remaining } = summary(w);
  const budgets = w.budgets.filter((b) => !b.savings);

  const items = budgets.map((b) => {
    const limit = allotted(w, b);
    const es = dayToDay(b, day);
    const sofar = sum(es);
    const used = spent(b); // includes bills and expenses dated later
    // Usual pace: day-to-day spending per day in the last 3 earlier wallets that had this category.
    const past = earlier.map((p) => ({ p, b: p.budgets.find((x) => x.name === b.name) })).filter((x) => x.b).slice(-3);
    const usualPerDay = past.length ? past.reduce((s, x) => s + sum(dayToDay(x.b, x.p.end)) / lengthOf(x.p), 0) / past.length : null;
    const usualByNow = usualPerDay == null ? null : cents(usualPerDay * elapsed);
    const usualTotal = usualPerDay == null ? null : cents(usualPerDay * length);
    const projected = cents(used + (sofar / elapsed) * daysLeft);
    // Small differences are noise: the gap must also be at least 1% of the wallet.
    const high = usualByNow > 0 && sofar >= factor * usualByNow && sofar - usualByNow >= 0.01 * spendable;
    const overLimit = limit > 0 && projected > limit + 0.005;
    if (!high && !overLimit) return null;
    const left = cents(overLimit ? limit - used : usualTotal - sofar);
    return {
      name: b.name, bid: b.id, high, overLimit, sofar, used, limit, usualByNow, usualTotal, daysLeft, left,
      ratio: high ? sofar / usualByNow : null,
      perDay: cents(left / (daysLeft || 1)), // shown only while left > 0
      excess: cents(overLimit ? projected - limit : sofar - usualByNow),
      biggest: [...es].sort((x, y) => y.amount - x.amount).slice(0, 2),
    };
  }).filter(Boolean).sort((a, b) => b.excess - a.excess);

  const rate = budgets.reduce((s, b) => s + sum(dayToDay(b, day)), 0) / elapsed;
  let cut = null;
  if (rate > 0 && daysLeft > 0 && remaining < rate * daysLeft) {
    const allowed = Math.max(0, remaining) / daysLeft;
    const share = 1 - allowed / rate; // fraction of day-to-day spending to drop
    const top = budgets.map((b) => ({ b, name: b.name, bid: b.id, perDay: cents(sum(dayToDay(b, day)) / elapsed) }))
      .filter((c) => c.perDay > 0).sort((a, b) => b.perDay - a.perDay).slice(0, 3)
      .map(({ b, ...c }) => ({ ...c, target: cents(Math.min(c.perDay * (1 - share), Math.max(0, allotted(w, b) - spent(b)) / daysLeft)) }));
    cut = { percent: Math.round(share * 100), allowed: cents(allowed), top };
  }
  return { cut, items };
};

// The words for one advice item: what is wrong, and what to do about it.
export const adviceText = (a, end) => {
  const title = a.high ? `${a.ratio.toFixed(1)}× your usual pace` : 'On pace to pass its limit';
  const detail = a.high
    ? `${money(a.sofar)} so far, about ${money(a.usualByNow)} by now in past periods${a.overLimit ? `, and on pace to pass its ${money(a.limit)} limit` : ''}`
    : `${money(a.used)} of ${money(a.limit)} used with ${plural(a.daysLeft, 'day')} to go`;
  const goal = a.overLimit ? `its ${money(a.limit)} limit` : `your usual ${money(a.usualTotal)}`;
  const tip = a.left <= 0 ? `Already past ${goal}. Hold off until ${fmtShort(end)} where you can`
    : a.daysLeft ? `Keep it to ${money(a.perDay)}/day to stay within ${goal}`
      : `Keep today under ${money(a.left)} to stay within ${goal}`;
  return { title, detail, tip };
};

// Saved data: each wallet under its own key plus a list of their ids. Android can't read back one saved value over
// about 2 MB, which all data under a single key reaches after roughly 20,000 expenses.
export const OLD_KEY = 'wallets:v1'; // everything in one value, before this layout
export const INDEX_KEY = 'wallets:v2';
export const walletKey = (id) => `wallet:${id}`;
// What to write for `wallets`, given `saved` (Map of id to the wallet object last written): the wallets that changed,
// then the id list last, so a write cut short never lists a wallet that isn't there yet; and the keys to delete.
export const savePlan = (saved, wallets) => {
  const ids = wallets.map((w) => w.id);
  const set = wallets.filter((w) => saved.get(w.id) !== w).map((w) => [walletKey(w.id), JSON.stringify(w)]);
  set.push([INDEX_KEY, JSON.stringify(ids)]);
  const remove = [...saved.keys()].filter((id) => !ids.includes(id)).map(walletKey);
  return { set, remove };
};

// Backup file name with the date and time, so a second backup the same day gets its own file (iOS won't overwrite).
export const backupName = (at = new Date()) => `wallets-backup-${ymd(at)}-${pad(at.getHours())}${pad(at.getMinutes())}.json`;

// Backup file: all wallets as JSON, tagged so a restore can tell it apart from any other file. Receipt photos aren't included.
export const backupText = (wallets, at = new Date()) =>
  JSON.stringify({ app: 'wallets', version: 1, exportedAt: at.toISOString(), wallets });

// Reads a backup file. Returns { wallets } or { error }. Checks every record, so a wrong or damaged file never replaces good data.
export const readBackup = (text) => {
  let data;
  try { data = JSON.parse(text); } catch { return { error: "This file isn't a Wallets backup." }; }
  if (data?.app !== 'wallets') return { error: "This file isn't a Wallets backup." };
  const num = (n) => typeof n === 'number' && Number.isFinite(n);
  const str = (s) => typeof s === 'string';
  const day = (s) => str(s) && isDay(s);
  // Both dates or neither (wallets from before dates were required), and in order: screens count the days between them.
  const range = (w) => (!w.start && !w.end) || (day(w.start) && day(w.end) && w.start <= w.end);
  // Expenses hold a day, or a full timestamp in older data.
  const when = (s) => day(s) || (str(s) && s.length > 10 && !Number.isNaN(Date.parse(s)));
  const ws = data.wallets;
  const ok = Array.isArray(ws) && ws.every((w) => str(w?.id) && str(w.name) && num(w.amount) && range(w)
    && (w.extras === undefined || (Array.isArray(w.extras) && w.extras.every((x) => str(x?.id) && num(x.amount) && day(x.date))))
    && Array.isArray(w.budgets) && w.budgets.every((b) => str(b?.id) && str(b.name) && num(b.value)
      && ['percent', 'amount'].includes(b.mode)
      && Array.isArray(b.expenses) && b.expenses.every((e) => str(e?.id) && num(e.amount) && when(e.date)
        && (e.photo == null || str(e.photo)))));
  return ok ? { wallets: ws } : { error: 'This backup is damaged, so nothing was changed.' };
};

// Pie slices: spending per category (budgets grouped by name across wallets) plus what's left unspent, largest first.
// Categories past `max` fold into "Other" so slice colors never cycle.
export const categoryShares = (wallets, max = 7) => {
  const by = spentByCategory(wallets);
  const cats = Object.entries(by).map(([name, value]) => ({ name, value })).filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);
  const kept = cats.length > max ? cats.slice(0, max - 1) : cats;
  const rest = cats.slice(kept.length).reduce((t, c) => t + c.value, 0);
  if (rest > 0) kept.push({ name: 'Other', value: rest });
  // Overspent wallets add no unspent money rather than cancelling other wallets' leftovers.
  const unspent = wallets.reduce((t, w) => t + Math.max(0, summary(w).remaining), 0);
  return unspent > 0 ? [...kept, { name: 'Unspent', value: unspent, unspent: true }] : kept;
};
