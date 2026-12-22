// Run: node lib/budget.check.mjs
import assert from 'node:assert';
import { allotted, summary, budgetError, amountError, rangeError, walletFor, walletsFor, isDay, dayOf, moveExpense, expenseRows, parseAmount,
  forecast, walletBasis, daysBetween, relDay, categoryShares, reservedIn,
  nextWallet, carryTargets, savePlan, INDEX_KEY, OLD_KEY, recurringFor, budgetAlert, categoryTrends, spendingAdvice, adviceText, backupText, backupName, readBackup, parseTime, fmtTime, cents, money, phaseOf, deleteWallet,
  photoName, usedPhotoNames, freeFor, timeline, lastsLabel, plural, spent, paceOf } from './budget.js';

const w = {
  id: 'a',
  name: 'Oct',
  amount: 1000,
  start: '2026-10-01',
  end: '2026-10-31',
  budgets: [
    { id: 'b1', mode: 'percent', value: 50, expenses: [{ amount: 120, date: '2026-10-05' }, { amount: 30, date: '2026-10-20' }] },
    { id: 'b2', mode: 'amount', value: 200, expenses: [] },
  ],
};
assert.equal(allotted(w, w.budgets[0]), 500);
assert.deepEqual(summary(w), { totalAllotted: 700, unallocated: 300, totalSpent: 150, total: 1000, reserved: 0, spendable: 1000, used: 150, remaining: 850 });
// Income can be allotted; money carried out only lowers what's left.
assert.deepEqual(summary({ ...w, extras: [{ amount: 200 }, { amount: -50 }] }), { totalAllotted: 700, unallocated: 500, totalSpent: 150, total: 1150, reserved: 0, spendable: 1150, used: 150, remaining: 1000 });
assert.equal(budgetError({ ...w, extras: [{ amount: 200 }] }, 'amount', 500), null);
assert.ok(budgetError({ ...w, extras: [{ amount: 200 }] }, 'amount', 501));
assert.equal(budgetError(w, 'percent', 30), null);
assert.equal(budgetError(w, 'amount', 300), null);
assert.ok(budgetError(w, 'percent', 31));
assert.ok(budgetError(w, 'amount', 301));
assert.ok(budgetError(w, 'percent', 0));
assert.equal(budgetError(w, 'percent', 80, 'b1'), null); // editing b1 frees its own 50%
assert.ok(budgetError(w, 'percent', 81, 'b1'));
assert.equal(amountError(w, 400), null); // 50% of 400 + 200 = 400
assert.ok(amountError(w, 399));

const ws = [w, { id: 'n', name: 'Nov', start: '2026-11-01', end: '2026-11-30', budgets: [] }];
assert.equal(walletFor(ws, '2026-10-31').id, 'a');
assert.equal(walletFor(ws, '2026-11-01').id, 'n');
assert.equal(walletFor(ws, '2026-12-01'), undefined);
assert.ok(rangeError(ws, 'a', '', ''));
assert.equal(rangeError(ws, 'a', '2026-10-05', '2026-10-20'), null);
assert.ok(rangeError(ws, 'a', '2026-10-06', '2026-10-31')); // expense on 10-05 left outside
assert.equal(rangeError(ws, 'a', '2026-10-01', '2026-11-01'), null); // overlapping Nov is allowed
const side = { id: 'x', name: 'Side gig', start: '2026-10-20', end: '2026-11-10', budgets: [] };
assert.deepEqual(walletsFor([...ws, side], '2026-11-05').map((x) => x.id), ['n', 'x']);
assert.deepEqual(walletsFor([...ws, side], '2026-10-05').map((x) => x.id), ['a']);
assert.deepEqual(walletsFor(ws, '2026-12-01'), []);
assert.ok(rangeError(ws, 'a', '2026-10-31', '2026-10-01'));
assert.ok(rangeError(ws, 'a', '2026-10-01', ''));
assert.ok(isDay('2026-02-28') && !isDay('2026-02-30') && !isDay('2026-1-01'));
assert.equal(dayOf('2026-10-05'), '2026-10-05');

const ms = [{ id: 'a', budgets: [{ id: 'x', expenses: [{ id: 'e', note: 'n', amount: 5, date: '2026-10-01' }] }] },
  { id: 'b', budgets: [{ id: 'y', expenses: [] }] }];
const moved = moveExpense(ms, 'a', 'x', 'e', { wid: 'b', bid: 'y', amount: 7, date: '2026-11-02' });
assert.equal(moved[0].budgets[0].expenses.length, 0);
assert.deepEqual(moved[1].budgets[0].expenses, [{ id: 'e', note: 'n', amount: 7, date: '2026-11-02' }]);
const same = moveExpense(ms, 'a', 'x', 'e', { wid: 'a', bid: 'x', note: 'm' });
assert.equal(same[0].budgets[0].expenses[0].note, 'm');
assert.deepEqual(expenseRows([w]).map((r) => r.day), ['2026-10-20', '2026-10-05']);
assert.equal(moveExpense(ms, 'a', 'x', 'nope', { wid: 'b', bid: 'y' }), ms);

const f = forecast(w, walletBasis(w).expenses, 1000, '2026-10-20');
assert.equal(f.phase, 'Active');
assert.equal(f.elapsed, 20);
assert.equal(f.rate, 7.5);
assert.equal(f.lasts, 113); // 850 left / 7.5 a day
assert.equal(f.runOut, '2027-02-10');
assert.equal(f.projected, 232.5);
assert.equal(f.points.length, 31);
assert.equal(f.points[4].value, 120);
assert.equal(f.points[19].value, 150);
assert.ok(f.points[20].future && !f.points[19].future);
assert.equal(f.points[30].value, 232.5);
assert.equal(forecast(w, walletBasis(w).expenses, 100, '2026-10-20').lasts, 0); // overspent
const up = forecast(w, [], 1000, '2026-09-01');
assert.equal(up.phase, 'Upcoming');
assert.equal(up.lasts, Infinity);
assert.equal(forecast(w, [], 1000, '2026-12-01').daysToEnd, 0);
assert.equal(forecast({ budgets: [] }, [], 1), null);
assert.equal(daysBetween('2026-03-01', '2026-04-01'), 31);
assert.equal(relDay('2026-10-19', '2026-10-20'), 'Yesterday');

assert.equal(parseAmount('1,234.567'), 1234.57);
assert.ok(Number.isNaN(parseAmount('abc')));
assert.equal(parseAmount('12,50'), 12.5); // decimal comma
assert.equal(parseAmount('12,5'), 12.5);
assert.equal(parseAmount(' 7,05 '), 7.05);
assert.equal(parseAmount(',5'), 0.5); // no leading zero
assert.equal(parseAmount(',50'), 0.5);
assert.ok(Number.isNaN(parseAmount('1.234,56'))); // a comma after a dot: refused, not read as 1.23
assert.equal(parseAmount('.5'), 0.5);
assert.equal(parseAmount('1,234'), 1234); // thousands
assert.equal(parseAmount('1,234,567.8'), 1234567.8);
assert.equal(parseAmount('12.50'), 12.5);
const nw = { ...w, budgets: w.budgets.map((b) => ({ ...b, name: b.id })) };
const two = [nw, { id: 'z', amount: 100, budgets: [{ name: 'b1', mode: 'amount', value: 50, expenses: [{ amount: 150, date: '' }] }] }];
assert.deepEqual(categoryShares([nw]), [{ name: 'b1', value: 150 }, { name: 'Unspent', value: 850, unspent: true }]);
assert.deepEqual(categoryShares(two).map((c) => c.value), [300, 850]); // overspent wallet adds no unspent
const many = { amount: 10, budgets: [1, 2, 3].map((n) => ({ name: 'c' + n, expenses: [{ amount: n }] })) };
assert.deepEqual(categoryShares([many], 2).map((c) => [c.name, c.value]), [['c3', 3], ['Other', 3], ['Unspent', 4]]);

const oct = { id: 'o', start: '2026-10-01', end: '2026-10-31', budgets: [{ name: 'Rent', expenses: [
  { note: 'Rent', amount: 400, date: '2026-10-01', recurring: true }, { note: 'Fix', amount: 50, date: '2026-10-02' },
  { note: 'Gym', amount: 30, date: '2026-10-31', recurring: true }] }, { name: 'Food', expenses: [{ amount: 80, date: '2026-10-03' }] }] };
const nov = { id: 'n', start: '2026-11-01', end: '2026-11-30', budgets: [{ name: 'Food', expenses: [{ amount: 20, date: '2026-11-03' }] }, { name: 'Fun', expenses: [] }] };
const sep = { id: 's', start: '2026-09-01', end: '2026-09-30', budgets: [] };
const wsr = [nov, oct, sep];
assert.equal(nextWallet(wsr, sep).id, 'o');
assert.equal(nextWallet(wsr, nov), undefined);
// Carry-over: every wallet starting while the next one runs, so a side wallet created first doesn't hide the salary.
const cNov = { id: 'cn', start: '2026-11-01', end: '2026-11-30', budgets: [] };
const cGig = { id: 'cg', start: '2026-12-01', end: '2026-12-10', budgets: [] };
const cSal = { id: 'cs', start: '2026-12-02', end: '2026-12-31', budgets: [] };
const cFeb = { id: 'cf', start: '2027-02-01', end: '2027-02-28', budgets: [] };
assert.deepEqual(carryTargets([cNov, cFeb, cGig, cSal], cNov).map((x) => x.id), ['cg', 'cs']);
assert.deepEqual(carryTargets([cNov, cFeb, cGig, cSal], cSal).map((x) => x.id), ['cf']);
assert.deepEqual(carryTargets([cNov, cGig], cGig), []);
assert.deepEqual(recurringFor(wsr, nov, 'Rent'), [
  { note: 'Rent', amount: 400, recurring: true, date: '2026-11-01' },
  { note: 'Gym', amount: 30, recurring: true, date: '2026-11-30' }]); // Oct 31 -> day 31 is past Nov 30, capped
assert.deepEqual(recurringFor(wsr, nov, 'Food'), []);
assert.deepEqual(recurringFor(wsr, sep, 'Rent'), []);
// A side wallet without Rent, ending later than Oct, doesn't hide Oct's rent.
const gig = { id: 'g', start: '2026-10-20', end: '2026-10-25', budgets: [{ name: 'Gig', expenses: [] }] };
assert.deepEqual(recurringFor([...wsr, gig], nov, 'Rent'), recurringFor(wsr, nov, 'Rent'));
// A wallet overlapping Nov already copied Rent: only Gym, which it lacks, is copied again.
const half = { id: 'h', start: '2026-11-15', end: '2026-12-14', budgets: [{ name: 'Rent', expenses: [{ note: 'Rent', amount: 400, date: '2026-11-15', recurring: true }] }] };
assert.deepEqual(recurringFor([...wsr, half], nov, 'Rent').map((e) => e.note), ['Gym']);
assert.equal(budgetAlert('Food', 100, 50, 70), null);
assert.ok(budgetAlert('Food', 100, 70, 80).includes('80%'));
assert.ok(budgetAlert('Food', 100, 90, 120).includes('over budget by 20.00'));
assert.ok(budgetAlert('Food', 100, 50, 120).includes('over')); // jumps straight past 100: one alert, the worse one
assert.equal(budgetAlert('Food', 100, 110, 130), null); // already over
assert.equal(budgetAlert('Food', 100, 85, 90), null); // already past 80
// Trends: oldest period first, the shown wallet last; categories with no spending in any period are left out.
const tr = categoryTrends(wsr, nov);
assert.deepEqual(tr.periods.map((p) => p.id), ['o', 'n']); // Sep has no category in common with Nov
assert.deepEqual(tr.rows, [
  { name: 'Food', values: [80, 20], now: 20, before: 80 }, { name: 'Rent', values: [480, 0], now: 0, before: 480 }]);
// A side wallet in between, with none of Nov's categories, isn't taken for the previous period.
const side2 = { id: 'x', start: '2026-10-15', end: '2026-10-25', budgets: [{ name: 'Supplies', expenses: [{ amount: 50, date: '2026-10-16' }] }] };
assert.deepEqual(categoryTrends([...wsr, side2], nov).rows.find((r) => r.name === 'Food'), { name: 'Food', values: [80, 20], now: 20, before: 80 });
// Viewing the side wallet itself: no earlier wallet shares Supplies, so there's nothing to compare.
assert.equal(categoryTrends([...wsr, side2], side2), null);
assert.deepEqual(categoryTrends(wsr, nov, 2).periods.map((p) => p.id), ['o', 'n']);
assert.equal(categoryTrends(wsr, oct), null); // Sep had no budgets, so there's nothing to compare Oct with
assert.equal(categoryTrends(wsr, sep), null); // nothing earlier to compare with
assert.equal(categoryTrends([{ budgets: [] }], { budgets: [] }), null); // no date range

// Savings: b2 (200) becomes savings. Its allotment is set aside; a 50 withdrawal shrinks the reserve, not what's available.
const sv = { ...w, budgets: [w.budgets[0], { ...w.budgets[1], name: 'Save', savings: true }] };
assert.equal(reservedIn(sv, sv.budgets[1]), 200);
assert.deepEqual(summary(sv), { totalAllotted: 700, unallocated: 300, totalSpent: 150, total: 1000, reserved: 200, spendable: 800, used: 150, remaining: 650 });
const sv2 = { ...sv, budgets: [sv.budgets[0], { ...sv.budgets[1], expenses: [{ amount: 50 }] }] };
assert.equal(summary(sv2).remaining, 650);
assert.equal(summary(sv2).reserved, 150);
// Withdrawing 50 from savings leaves the money to spend, day-to-day spending and what's left all unchanged.
assert.deepEqual([summary(sv2).spendable, summary(sv2).used, summary(sv2).remaining], [800, 150, 650]);
const sv3 = { ...sv, budgets: [sv.budgets[0], { ...sv.budgets[1], expenses: [{ amount: 260 }] }] }; // overdrawn savings
assert.equal(reservedIn(sv3, sv3.budgets[1]), 0);
assert.equal(summary(sv3).remaining, 590);
// Pie: savings shows what it set aside; Unspent is only the available money.
assert.deepEqual(categoryShares([{ ...sv, budgets: sv.budgets.map((b) => ({ ...b, name: b.name ?? 'Food' })) }]).map((c) => [c.name, c.value]),
  [['Unspent', 650], ['Save', 200], ['Food', 150]].sort((a, b) => (a[0] === 'Unspent') - (b[0] === 'Unspent') || b[1] - a[1]));

// Float drift: 0.10 + 0.20 spent of 0.30 is exactly used up, not "-0.00".
const fl = { amount: 0.3, start: '2026-11-01', end: '2026-11-30', budgets: [{ mode: 'amount', value: 0.3, expenses: [{ amount: 0.1, date: '2026-11-01' }, { amount: 0.2, date: '2026-11-01' }] }] };
assert.equal(Object.is(summary(fl).remaining, 0), true);
assert.equal(forecast(fl, walletBasis(fl).expenses, 0.3, '2026-11-02').left, 0);
assert.equal(money(-0), '0.00');
assert.equal(money(-0.001), '0.00');
assert.equal(money(0.1 + 0.2 - 0.3 - 0.0000001), '0.00');
assert.ok(Object.is(cents(-0.004), 0)); // never -0
assert.equal(allotted({ amount: 1000.01 }, { mode: 'percent', value: 33 }), 330);
assert.equal(spent({ expenses: [{ amount: 0.1 }, { amount: 0.2 }] }), 0.3);
assert.equal(money(1234.5).replace(/[^\d.]/g, ''), '1234.50');

// Future-dated expenses (recurring copies) count as used but don't raise the daily rate.
const nv = { start: '2026-11-01', end: '2026-11-30', budgets: [] };
const ff = forecast(nv, [{ amount: 400, date: '2026-11-01' }, { amount: 30, date: '2026-11-30' }], 1000, '2026-11-02');
assert.equal(ff.used, 430);
assert.equal(ff.left, 570);
assert.equal(ff.rate, 200); // 400 over 2 days, the Nov 30 gym not included
assert.equal(ff.points[1].value, 400);
assert.equal(ff.points[2].value, 600); // no jump: today's 400 plus one projected day
assert.equal(ff.points[29].value, 400 + 200 * 28 + 30); // the committed 30 lands on its own day
assert.equal(ff.projected, ff.points[29].value);
const only = forecast(nv, [{ amount: 30, date: '2026-11-30' }], 1000, '2026-11-02');
assert.equal(only.rate, 0); // nothing spent yet, only a scheduled expense
assert.equal(only.used, 30);
assert.equal(lastsLabel(only), 'no daily spending yet');
assert.equal(forecast(nv, [{ amount: 30, date: '2026-11-30' }], 1000, '2026-12-05').rate, 1); // ended: everything is past
assert.equal(phaseOf(nv, '2026-10-31'), 'Upcoming');
assert.equal(phaseOf(nv, '2026-11-30'), 'Active');
assert.equal(phaseOf(nv, '2026-12-01'), 'Ended');
assert.equal(timeline(nv, forecast(nv, [], 0, '2026-11-02')), 'Day 2 of 30 · 28 days to go');
assert.equal(plural(1, 'day') + plural(2, 'day'), '1 day2 days');
assert.equal(paceOf(nv, '2026-11-15'), 0.5);
assert.equal(paceOf(nv, '2026-11-30'), 1);
assert.equal(paceOf(nv, '2026-12-01'), null);
assert.equal(paceOf(nv, '2026-10-31'), null);
assert.equal(paceOf({ budgets: [] }, '2026-11-15'), null);

// Deleting a wallet takes back the other half of its rollovers; income and other wallets are untouched.
const ro = [
  { id: 'o', budgets: [], extras: [{ id: 'r1', amount: -200 }, { id: 'i1', amount: 50 }] },
  { id: 'n', budgets: [], extras: [{ id: 'r1', amount: 200 }, { id: 'r2', amount: -10 }] },
  { id: 'd', budgets: [], extras: [{ id: 'r2', amount: 10 }] },
  { id: 'x', budgets: [] },
];
const del = deleteWallet(ro, ro[1]);
assert.deepEqual(del.map((w) => w.id), ['o', 'd', 'x']);
assert.deepEqual(del[0].extras, [{ id: 'i1', amount: 50 }]);
assert.deepEqual(del[1].extras, []);
assert.equal(del[2], ro[3]); // untouched wallets are kept as they are
assert.deepEqual(deleteWallet(ro, ro[3]).map((w) => w.extras), ro.slice(0, 3).map((w) => w.extras));

// Photos: old expenses hold a full uri, new ones a file name. Both keep their file from being cleaned up.
assert.equal(photoName('file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/receipts/1733-abc.jpg'), '1733-abc.jpg');
assert.equal(photoName('1765.jpg'), '1765.jpg');
const used = usedPhotoNames([{ budgets: [{ expenses: [
  { photo: 'file:///data/user/0/com.cmx_jabucejo.wallets/files/receipts/1733-a%20b.jpg' }, { photo: '1765.jpg' }, { photo: null }, {},
  { photo: 'file:///x/receipts/bad%E0%A4%A.jpg' }] }] }]);
for (const n of ['1733-a%20b.jpg', '1733-a b.jpg', '1765.jpg', 'bad%E0%A4%A.jpg']) assert.ok(used.has(n), n);
assert.equal(used.has('other.jpg'), false);
assert.equal(usedPhotoNames([]).size, 0);

// Data saved by the previous build must load and compute without errors, and nothing may change it.
const freeze = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && freeze(v)); return Object.freeze(o); };
const saved = freeze(JSON.parse(JSON.stringify([
  { id: 'old', name: 'Old', amount: 500, budgets: [{ id: 'ob', name: 'Food', mode: 'amount', value: 100,
    expenses: [{ id: 'oe', note: 'Lunch', amount: 12.5, date: '2026-09-10T11:00:00.000Z' }] }] }, // no range, ISO date, no extras
  { id: 'oct', name: 'Oct', amount: 1000, start: '2026-10-01', end: '2026-10-31',
    extras: [{ id: 'r', note: 'Carried to Nov', amount: -300, date: '2026-10-31' }],
    budgets: [{ id: 'ob2', name: 'Rent', mode: 'percent', value: 40, savings: false, expenses: [
      { id: 'e1', note: 'Rent', amount: 400, date: '2026-10-01', recurring: true,
        photo: 'file:///var/mobile/Containers/Data/Application/OLD/Documents/receipts/1-a.jpg' }] },
      { id: 'sv', name: 'Save', mode: 'amount', value: 300, savings: true, expenses: [] }] },
  { id: 'nov', name: 'Nov', amount: 900, start: '2026-11-01', end: '2026-11-30',
    extras: [{ id: 'r', note: 'Carried from Oct', amount: 300, date: '2026-11-01' }],
    budgets: [{ id: 'nb', name: 'Rent', mode: 'amount', value: 400, expenses: [] }] },
])));
const before = JSON.stringify(saved);
for (const sw of saved) {
  const sm = summary(sw);
  assert.ok(Object.values(sm).every(Number.isFinite), sw.id);
  forecast(sw, walletBasis(sw).expenses, walletBasis(sw).total, '2026-11-15');
  freeFor(sw, sw.budgets[0].id);
  amountError(sw, sw.amount);
}
assert.deepEqual(summary(saved[1]), { totalAllotted: 700, unallocated: 300, totalSpent: 400, total: 700, reserved: 300, spendable: 400, used: 400, remaining: 0 });
assert.equal(summary(saved[2]).total, 1200);
expenseRows(saved); categoryShares(saved); categoryTrends(saved, saved[2]); recurringFor(saved, saved[2], 'Rent');
usedPhotoNames(saved); moveExpense(saved, 'oct', 'ob2', 'e1', { wid: 'oct', bid: 'ob2', note: 'x' });
const afterDelete = deleteWallet(saved, saved[2]);
assert.deepEqual(afterDelete[1].extras, []); // Oct gets its 300 back
assert.equal(summary(afterDelete[1]).remaining, 300);
assert.equal(JSON.stringify(saved), before); // nothing above changed the saved data

// Backup: what is saved reads back the same; anything else is refused with a message and changes nothing.
const bt = backupText(saved, new Date('2026-12-09T10:00:00Z'));
assert.deepEqual(readBackup(bt), { wallets: JSON.parse(before) });
assert.equal(JSON.parse(bt).exportedAt, '2026-12-09T10:00:00.000Z');
assert.ok(readBackup('not json').error);
assert.ok(readBackup('{"wallets": []}').error); // not tagged as ours
assert.ok(readBackup(JSON.stringify({ app: 'wallets', wallets: {} })).error);
const bad = (fn) => { const d = JSON.parse(bt); fn(d.wallets); return readBackup(JSON.stringify(d)).error; };
assert.ok(bad((w) => { w[1].budgets[0].expenses[0].amount = '400'; }));
assert.ok(bad((w) => { delete w[1].budgets[0].expenses; }));
assert.ok(bad((w) => { w[1].budgets[0].mode = 'x'; }));
assert.ok(bad((w) => { w[1].extras = [{ id: 'r' }]; }));
assert.ok(bad((w) => { w[0].amount = null; }));
assert.ok(bad((w) => { w.push(null); }));
assert.deepEqual(readBackup(backupText([])), { wallets: [] }); // an empty backup is valid
// Dates a screen would crash on are refused.
const dated = saved.findIndex((x) => x.start);
assert.ok(dated >= 0);
assert.ok(bad((w) => { delete w[dated].end; })); // start without end
assert.ok(bad((w) => { w[dated].end = '2020-01-01'; })); // end before start
assert.ok(bad((w) => { w[dated].start = '2026-13-01'; }));
assert.ok(bad((w) => { w[dated].budgets[0].expenses[0].date = ''; }));
assert.ok(bad((w) => { w[dated].budgets[0].expenses[0].date = '2026/11/03'; })); // 10 characters but not a day
assert.ok(bad((w) => { w[dated].budgets[0].expenses[0].photo = 5; }));
assert.ok(bad((w) => { w[dated].extras = [{ id: 'x', amount: 5 }]; })); // income without a date
assert.ok(!bad((w) => { w[dated].budgets[0].expenses[0].date = '2026-11-03T08:00:00.000Z'; })); // older timestamps still read
assert.ok(!bad((w) => { w.push({ id: 'n', name: 'Undated', amount: 5, start: '', end: '', budgets: [] }); })); // pre-dates wallets

// Backup names carry the time, so two backups on one day don't collide.
assert.equal(backupName(new Date(2026, 11, 9, 7, 5)), 'wallets-backup-2026-12-09-0705.json');

// Reminder times: 'HH:MM', and the bare hour older builds saved.
assert.deepEqual(parseTime('22'), { hour: 22, minute: 0 });
assert.deepEqual(parseTime('7:30'), { hour: 7, minute: 30 });
assert.deepEqual(parseTime('0:05'), { hour: 0, minute: 5 });
for (const t of [null, '', '24:00', '12:60', 'x', '12:5']) assert.equal(parseTime(t), null);
assert.match(fmtTime({ hour: 21, minute: 30 }), /9.30|21.30/);

// Recurring expenses (rent) count as used but not toward the daily rate, so one big bill doesn't fake a run-out.
const rent = forecast(nv, [{ amount: 900, date: '2026-11-01', recurring: true }, { amount: 20, date: '2026-11-01' },
  { amount: 20, date: '2026-11-02' }], 1000, '2026-11-02');
assert.equal(rent.used, 940);
assert.equal(rent.rate, 20); // 40 over 2 days; the 900 rent left out
assert.equal(rent.lasts, 3); // 60 left at 20/day, not 0 days
const billsOnly = forecast(nv, [{ amount: 900, date: '2026-11-01', recurring: true }], 1000, '2026-11-02');
assert.equal(billsOnly.rate, 0);
assert.equal(lastsLabel(billsOnly), 'no daily spending yet');

// Spending advice: categories running faster than usual or past their limit, and how much to cut when money runs out early.
const mk = (id, name, start, end, budgets) => ({ id, name, amount: 2000, start, end, budgets });
const ex = (amount, date, extra = {}) => ({ id: `${amount}-${date}`, note: `n${amount}`, amount, date, ...extra });
const groceries = (expenses) => ({ id: 'g', name: 'Groceries', mode: 'amount', value: 400, expenses });
const octA = mk('o', 'Oct', '2026-10-01', '2026-10-31', [groceries([ex(310, '2026-10-10')])]);
const novA = mk('v', 'Nov', '2026-11-01', '2026-11-30', [groceries([ex(300, '2026-11-10')])]);
const decA = mk('d', 'Dec', '2026-12-01', '2026-12-31', [
  { id: 'r', name: 'Rent', mode: 'amount', value: 1000, expenses: [ex(1000, '2026-12-01', { recurring: true })] },
  { id: 'e', name: 'Eating out', mode: 'amount', value: 100, expenses: [ex(60, '2026-12-05')] },
  groceries([ex(150, '2026-12-03'), ex(100, '2026-12-08')]),
  { id: 's', name: 'Savings', mode: 'amount', value: 300, savings: true, expenses: [ex(300, '2026-12-02')] },
]);
const advWs = [octA, novA, decA];
// Side wallets without Groceries don't crowd earlier months out of the usual pace: Oct (20/day) and Nov (10/day) both count.
const octB = mk('o', 'Oct', '2026-10-01', '2026-10-31', [groceries([ex(620, '2026-10-10')])]);
const gigA = mk('ga', 'Gig A', '2026-11-05', '2026-11-20', []);
const gigB = mk('gb', 'Gig B', '2026-11-15', '2026-11-25', []);
assert.equal(spendingAdvice([octB, novA, gigA, gigB, decA], decA, '2026-12-10').items.find((i) => i.name === 'Groceries').usualByNow, 150);
const adv = spendingAdvice(advWs, decA, '2026-12-10');
// Rent (a fixed bill) and savings never show up; biggest overspend first.
assert.deepEqual(adv.items.map((i) => i.name), ['Groceries', 'Eating out']);
const gr = adv.items[0];
assert.equal(gr.usualByNow, 100); // past periods: 10/day, day 10
assert.equal(gr.ratio, 2.5);
assert.ok(gr.high && gr.overLimit); // 25/day heads to 775 against a 400 limit
assert.equal(gr.left, 150);
assert.equal(gr.perDay, 7.14); // 150 over the 21 days left
assert.deepEqual(gr.biggest.map((e) => e.amount), [150, 100]);
const eo = adv.items[1];
assert.ok(!eo.high && eo.overLimit); // no history, but 6/day passes its 100 limit
assert.equal(eo.perDay, 1.9);
const gt = adviceText(gr, decA.end);
assert.equal(gt.title, '2.5× your usual pace');
assert.match(gt.tip, /^Keep it to 7\.14\/day to stay within its 400\.00 limit$/);
assert.equal(adviceText(eo, decA.end).title, 'On pace to pass its limit');
// 390 left for 21 days is 18.57/day, but day-to-day spending runs 31/day (the 300 savings withdrawal and the rent
// don't count): cut about 40%. Each category's new daily amount is its share of that, or less when its own limit needs
// less, so it matches the item below: Groceries 150 left of its limit (7.14/day), Eating out 40 (1.90/day).
assert.equal(adv.cut.percent, 40);
assert.equal(adv.cut.allowed, 18.57);
assert.deepEqual(adv.cut.top.map((c) => [c.name, c.perDay, c.target]), [['Groceries', 25, 7.14], ['Eating out', 6, 1.9]]);
// With roomy category limits, the targets are the plain 40% share and add up to what's allowed.
const roomy = { ...decA, budgets: decA.budgets.map((b) => (['Groceries', 'Eating out'].includes(b.name) ? { ...b, value: 1000 } : b)) };
const roomyCut = spendingAdvice([octA, novA, roomy], roomy, '2026-12-10').cut;
assert.deepEqual(roomyCut.top.map((c) => c.target), [14.98, 3.59]);
assert.equal(cents(roomyCut.top.reduce((t, c) => t + c.target, 0)), roomyCut.allowed);
// The wallet projection leaves out the 300 savings withdrawal: it runs on day-to-day spending (31/day, rent excluded as a
// bill) and ends with exactly what the wallet has left. Counting the withdrawal made it 61/day and ran out days early.
const basis = walletBasis(decA);
assert.equal(basis.total, 1700);
assert.ok(!basis.expenses.some((e) => e.note === 'n300'));
const wf = forecast(decA, basis.expenses, basis.total, '2026-12-10');
assert.equal(wf.left, summary(decA).remaining);
assert.equal(wf.rate, 31);
assert.equal(wf.lasts, 12);
// No withdrawals: the projection's money is what the wallet can spend.
assert.equal(walletBasis(roomy).total, walletBasis(decA).total);
assert.equal(walletBasis(w).total, summary(w).spendable);
// Withdrawn past its allotment: still ends with exactly what's left.
const overdrawn = { ...decA, budgets: decA.budgets.map((b) => (b.savings ? { ...b, expenses: [ex(500, '2026-12-02')] } : b)) };
const ob = walletBasis(overdrawn);
assert.equal(forecast(overdrawn, ob.expenses, ob.total, '2026-12-10').left, summary(overdrawn).remaining);

// Quiet when there's nothing to say: too early, not active, or spending as usual.
assert.deepEqual(spendingAdvice(advWs, decA, '2026-12-04'), { cut: null, items: [] });
assert.deepEqual(spendingAdvice(advWs, novA, '2026-12-10'), { cut: null, items: [] });
assert.deepEqual(spendingAdvice(advWs, { ...decA, start: undefined }, '2026-12-10'), { cut: null, items: [] });
const calm = mk('d', 'Dec', '2026-12-01', '2026-12-31', [groceries([ex(90, '2026-12-04')])]);
assert.deepEqual(spendingAdvice([octA, novA, calm], calm, '2026-12-10'), { cut: null, items: [] });
// Slightly above usual (124 vs 100 by now, under 1.25×) isn't flagged.
const bit = mk('d', 'Dec', '2026-12-01', '2026-12-31', [groceries([ex(124, '2026-12-04')])]);
assert.equal(spendingAdvice([octA, novA, bit], bit, '2026-12-10').items.length, 0);
// 2.5× usual, but only 15 more than usual by now: under 1% of the 2000 wallet, so it's noise.
const tinyOct = mk('o', 'Oct', '2026-10-01', '2026-10-31', [groceries([ex(31, '2026-10-10')])]);
const tinyNov = mk('v', 'Nov', '2026-11-01', '2026-11-30', [groceries([ex(30, '2026-11-10')])]);
const tinyDec = mk('d', 'Dec', '2026-12-01', '2026-12-31', [groceries([ex(25, '2026-12-04')])]);
assert.equal(spendingAdvice([tinyOct, tinyNov, tinyDec], tinyDec, '2026-12-10').items.length, 0);
const tinyMore = { ...tinyDec, budgets: [groceries([ex(35, '2026-12-04')])] }; // 25 more than usual: flagged
assert.equal(spendingAdvice([tinyOct, tinyNov, tinyMore], tinyMore, '2026-12-10').items[0].ratio, 3.5);
// Already past the limit: hold off.
const over = spendingAdvice(advWs, { ...decA, budgets: [groceries([ex(450, '2026-12-03')])] }, '2026-12-10').items[0];
assert.equal(over.left, -50);
assert.match(adviceText(over, decA.end).tip, /^Already past its 400\.00 limit\. Hold off until /);

// Saving: only changed wallets are written, the id list always and last; deleted wallets' keys are removed.
const pA = { id: 'A', budgets: [] }, pB = { id: 'B', budgets: [] }, pC = { id: 'C', budgets: [] };
const first = savePlan(new Map(), [pA, pB]);
assert.deepEqual(first.set.map(([k]) => k), ['wallet:A', 'wallet:B', INDEX_KEY]);
assert.deepEqual(JSON.parse(first.set[2][1]), ['A', 'B']);
assert.deepEqual(first.remove, []);
const pB2 = { ...pB, name: 'edited' };
const next = savePlan(new Map([['A', pA], ['B', pB]]), [pB2, pC]);
assert.deepEqual(next.set.map(([k]) => k), ['wallet:B', 'wallet:C', INDEX_KEY]); // A unchanged-and-gone, B edited, C new
assert.deepEqual(JSON.parse(next.set[1][1]), pC);
assert.deepEqual(JSON.parse(next.set[2][1]), ['B', 'C']);
assert.deepEqual(next.remove, ['wallet:A']);
assert.deepEqual(savePlan(new Map([['A', pA]]), [pA]).set.map(([k]) => k), [INDEX_KEY]); // nothing changed
assert.notEqual(INDEX_KEY, OLD_KEY);

console.log('budget checks passed');
