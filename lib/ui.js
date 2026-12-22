import { createContext, useContext, useEffect, useState } from 'react';
import { Appearance, Platform, Pressable, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@expo/ui/community/datetime-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle, Path } from 'react-native-svg';
import { router } from 'expo-router';
import { adviceText, categoryShares, categoryTrends, fmtDay, fmtShort, fmtTime, forecast, lastsLabel, money, parseDay, spendingAdvice, timeline, ymd } from './budget';
import { photoUri } from './device';

// Graphite neutrals; the one accent is ledger-ink green, also used for "good" states so green means one thing.
export const palettes = {
  light: { bg: '#fafafa', card: '#ffffff', raised: '#f4f4f5', track: '#e8e8ea', text: '#171717', secondary: '#525252', muted: '#737373',
    primary: '#2f6b4f', onPrimary: '#ffffff', danger: '#dc2626', ok: '#2f6b4f', line: 'rgba(23,23,23,0.08)' },
  dark: { bg: '#141415', card: '#19191b', raised: '#232325', track: '#2c2c2f', text: '#ededed', secondary: '#a1a1a6', muted: '#85858b',
    primary: '#7cc29b', onPrimary: '#0f1a14', danger: '#ee6267', ok: '#7cc29b', line: 'rgba(237,237,237,0.08)' },
};

const hair = StyleSheet.hairlineWidth;
const num = { fontVariant: ['tabular-nums'] };
const makeStyles = (c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  list: { padding: 16, gap: 8, paddingBottom: 32 },
  card: { backgroundColor: c.card, borderRadius: 16, padding: 16, gap: 12, borderWidth: hair, borderColor: c.line },
  item: { backgroundColor: c.card, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, gap: 8, borderWidth: hair, borderColor: c.line },
  input: { backgroundColor: c.raised, borderWidth: hair, borderColor: c.line, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 12, fontSize: 15, color: c.text },
  btn: { backgroundColor: c.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: c.onPrimary, fontWeight: '500', fontSize: 15 },
  track: { height: 6, borderRadius: 3, backgroundColor: c.track, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '500', color: c.text },
  label: { fontSize: 13, fontWeight: '500', color: c.secondary },
  h2: { fontSize: 13, fontWeight: '500', color: c.secondary, marginTop: 16, marginLeft: 4 },
  stat: { fontSize: 17, fontWeight: '500', color: c.text, ...num },
  big: { fontSize: 32, fontWeight: '500', color: c.text, ...num },
  muted: { color: c.secondary, fontSize: 13 },
  tiny: { color: c.muted, fontSize: 12 },
  bold: { fontWeight: '500', color: c.text, ...num },
  empty: { color: c.muted, textAlign: 'center', padding: 24 },
});
const styles = { light: makeStyles(palettes.light), dark: makeStyles(palettes.dark) };

const THEME_KEY = 'theme';
const ThemeCtx = createContext(null);

// mode is the user's choice ('system' | 'light' | 'dark'); scheme is what's actually shown.
export function AppThemeProvider({ children }) {
  const [mode, setModeState] = useState('system');
  const system = useColorScheme() ?? 'light';

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((m) => m && setModeState(m)).catch(() => {});
  }, []);

  // Native override keeps alerts, keyboards and pickers in the same scheme. Web has no override.
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme?.(mode === 'system' ? 'auto' : mode);
  }, [mode]);

  const setMode = (m) => {
    setModeState(m);
    AsyncStorage.setItem(THEME_KEY, m).catch(() => {});
  };
  const scheme = mode === 'system' ? system : mode;
  return (
    <ThemeCtx.Provider value={{ mode, setMode, scheme, colors: palettes[scheme], s: styles[scheme] }}>
      {children}
    </ThemeCtx.Provider>
  );
}

export const useAppTheme = () => useContext(ThemeCtx);

export const Card = (p) => {
  const { s } = useAppTheme();
  return <View style={s.card} {...p} />;
};
export const Input = (p) => {
  const { s, colors, scheme } = useAppTheme();
  return <TextInput placeholderTextColor={colors.muted} keyboardAppearance={scheme} style={s.input} {...p} />;
};
export const Button = ({ title, onPress }) => {
  const { s } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [s.btn, pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] }]}>
      <Text style={s.btnText}>{title}</Text>
    </Pressable>
  );
};
// Segmented single-choice control; at least three to a row, long labels take the room they need. options: [[value, label], ...]
export const Segmented = ({ options, value, onChange }) => {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={{ flexGrow: 1, minWidth: '30%', maxWidth: '100%', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, alignItems: 'center',
              backgroundColor: on ? colors.primary : 'transparent', borderColor: on ? colors.primary : colors.track }}>
            <Text numberOfLines={1} style={{ color: on ? colors.onPrimary : colors.text, fontWeight: '500', fontSize: 14 }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};
// Progress bar. `pace` (0 to 1, optional) draws a tick where spending would be today if spread evenly over the period.
export const Bar = ({ ratio, pace }) => {
  const { s, colors } = useAppTheme();
  const pct = (v) => Math.round(v * 100);
  return (
    <View accessible accessibilityLabel={`${pct(ratio)}% used${pace != null ? `, ${pct(pace)}% of the period gone` : ''}`}
      style={{ justifyContent: 'center' }}>
      <View style={s.track}>
        <View style={[s.fill, { width: `${Math.min(ratio, 1) * 100}%`, backgroundColor: ratio > 1 ? colors.danger : colors.primary }]} />
      </View>
      {pace != null && (
        <View style={{ position: 'absolute', left: `${pace * 100}%`, marginLeft: -1, width: 2, height: 12, borderRadius: 1, backgroundColor: colors.text }} />
      )}
    </View>
  );
};
export const Row = ({ label, value, color }) => {
  const { s } = useAppTheme();
  return <View style={s.row}><Text style={s.muted}>{label}</Text><Text style={[s.bold, color && { color }]}>{value}</Text></View>;
};
export const ErrorText = ({ children }) => {
  const { colors } = useAppTheme();
  return children ? <Text style={{ color: colors.danger }}>{children}</Text> : null;
};
// Text button, or an Ionicons icon when `icon` is given (title is then its accessibility label).
// `quiet` icons take the secondary text color, so only the main action wears the accent.
export const HeaderButton = ({ title, icon, onPress, quiet }) => {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} hitSlop={8} style={{ paddingHorizontal: 8 }}>
      {icon
        ? <Ionicons name={icon} size={24} color={quiet ? colors.secondary : colors.primary} />
        : <Text style={{ color: colors.primary, fontSize: 15, fontWeight: '500' }}>{title}</Text>}
    </Pressable>
  );
};
// Date input on 'YYYY-MM-DD' strings ('' = unset). The Expo picker has no web build, so web uses the browser's own date input.
export const DateField = ({ value, onChange, placeholder, min, max }) => {
  const { s, colors, scheme } = useAppTheme();
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'web') {
    return (
      <input type="date" value={value} min={min} max={max} aria-label={placeholder} onChange={(e) => onChange(e.target.value)}
        style={{ padding: 12, fontSize: 15, borderRadius: 10, border: `1px solid ${colors.line}`, color: colors.text,
          background: colors.raised, colorScheme: scheme, fontFamily: 'inherit' }} />
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={placeholder} onPress={() => setOpen(!open)} style={s.input}>
        <Text style={{ fontSize: 15, color: value ? colors.text : colors.muted }}>{value ? fmtDay(value) : placeholder}</Text>
      </Pressable>
      {/* Android shows a dialog on mount; iOS shows an inline calendar until a day is picked. */}
      {open && (
        <DateTimePicker mode="date" value={value ? parseDay(value) : new Date()}
          minimumDate={min ? parseDay(min) : undefined} maximumDate={max ? parseDay(max) : undefined}
          onValueChange={(_, d) => { setOpen(false); onChange(ymd(d)); }} onDismiss={() => setOpen(false)} />
      )}
    </View>
  );
};

// Time input on { hour, minute }. Phone only: the reminder it sets doesn't exist on web.
export const TimeField = ({ value, onChange, label }) => {
  const { s, colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${fmtTime(value)}`} onPress={() => setOpen(!open)} style={s.input}>
        <Text style={{ fontSize: 15, color: colors.text }}>{fmtTime(value)}</Text>
      </Pressable>
      {open && (
        <DateTimePicker mode="time" value={new Date(2000, 0, 1, value.hour, value.minute)}
          onValueChange={(_, d) => { setOpen(false); onChange({ hour: d.getHours(), minute: d.getMinutes() }); }}
          onDismiss={() => setOpen(false)} />
      )}
    </View>
  );
};

export const Stat = ({ label, value, sub, color }) => {
  const { s } = useAppTheme();
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={s.label} numberOfLines={1}>{label}</Text>
      <Text style={[s.stat, color && { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {!!sub && <Text style={s.tiny} numberOfLines={1}>{sub}</Text>}
    </View>
  );
};

// Wallet phase: a status dot and its name. Only an active wallet's dot is filled with the accent.
export const Chip = ({ phase }) => {
  const { s, colors } = useAppTheme();
  const active = phase === 'Active';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5,
        borderColor: active ? colors.primary : colors.muted, backgroundColor: active ? colors.primary : 'transparent' }} />
      <Text style={[s.tiny, active && { color: colors.secondary }]}>{phase}</Text>
    </View>
  );
};

// Cumulative spend per day: accent bars are actual, neutral bars are projected, the line is the limit.
// Red appears only where spending crosses the limit: solid when it already has, faint where it is projected to.
const CHART_H = 112;
const ProjectionChart = ({ w, f, limit }) => {
  const { s, colors } = useAppTheme();
  const max = Math.max(limit, ...f.points.map((p) => p.value)) || 1;
  const dot = (color, opacity = 1) => <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color, opacity }} />;
  const over = (p) => p.value > limit + 0.005;
  return (
    <View style={{ gap: 8 }} accessible
      accessibilityLabel={`Spending chart: ${money(f.used)} spent, ${money(f.projected)} projected by ${fmtShort(w.end)}, limit ${money(limit)}`}>
      <View style={{ height: CHART_H, flexDirection: 'row', alignItems: 'flex-end', gap: f.points.length > 45 ? 0 : 2 }}>
        {f.points.map((p) => (
          <View key={p.day} style={{ flex: 1, height: Math.max(1, (p.value / max) * CHART_H), borderTopLeftRadius: 2, borderTopRightRadius: 2,
            backgroundColor: over(p) ? colors.danger : p.future ? colors.track : colors.primary, opacity: over(p) && p.future ? 0.35 : 1 }} />
        ))}
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: (limit / max) * CHART_H, height: 1, backgroundColor: colors.text, opacity: 0.4 }} />
      </View>
      <View style={s.row}>
        <Text style={s.tiny}>{fmtShort(w.start)}</Text>
        <Text style={s.tiny}>{fmtShort(w.end)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>{dot(colors.primary)}<Text style={s.tiny}>Spent</Text></View>
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>{dot(colors.track)}<Text style={s.tiny}>Projected</Text></View>
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <View style={{ width: 12, height: 1, backgroundColor: colors.text, opacity: 0.4 }} /><Text style={s.tiny}>Limit {money(limit)}</Text>
        </View>
      </View>
    </View>
  );
};

// Projection card for `total` money spent through `expenses` over w's range. Renders nothing for wallets without a range.
// "Lasts" is the one figure that turns red; the sentence below explains it in the secondary color.
export const Forecast = ({ w, expenses, total, title = 'Projection' }) => {
  const { s, colors } = useAppTheme();
  const f = forecast(w, expenses, total);
  if (!f) return null;
  const short = f.rate > 0 && f.lasts < f.daysToEnd;
  const verdict =
    f.left < -0.005 ? [`Over by ${money(-f.left)}.`, colors.danger]
      : f.phase === 'Ended' ? [`Period ended with ${money(f.left)} unspent.`, colors.secondary]
        : f.rate === 0 ? [f.used > 0 ? `No day-to-day spending yet. ${money(f.left)} left.` : 'No spending yet. The full amount is available.', colors.secondary]
          : short ? [`At this pace it runs out ${fmtShort(f.runOut)}, ${f.daysToEnd - f.lasts} days early. Keep to ${money(f.left / f.daysToEnd)}/day to make it.`, colors.secondary]
            : [`On track. About ${money(total - f.projected)} left on ${fmtShort(w.end)}.`, colors.secondary];
  return (
    <Card>
      <View style={s.row}>
        <Text style={s.label}>{title}</Text>
        <Text style={s.tiny}>{timeline(w, f)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {f.phase !== 'Ended' && (
          <Stat label="Lasts" color={f.left <= 0 || short ? colors.danger : undefined}
            value={f.left <= 0 ? '0 days' : f.rate > 0 ? `${f.lasts} days` : '—'}
            sub={f.runOut && f.left > 0 ? `until ${fmtShort(f.runOut)}` : lastsLabel(f)} />
        )}
        <Stat label="Daily avg" value={money(f.rate)} sub={`over ${f.elapsed} days`} />
        <Stat label="Projected" value={money(f.projected)}
          sub={`${Math.round((f.projected / (total || 1)) * 100)}% of limit`} />
      </View>
      <ProjectionChart w={w} f={f} limit={total} />
      <Text style={{ color: verdict[1], fontSize: 13, lineHeight: 20 }}>{verdict[0]}</Text>
    </Card>
  );
};

// Where to cut back in active wallet w. Shown only when spending runs ahead of the money, the usual pace or a limit.
// Each category row opens its budget, where the expenses to rethink are listed.
export const Advice = ({ wallets, w }) => {
  const { s, colors } = useAppTheme();
  const { cut, items } = spendingAdvice(wallets, w);
  if (!cut && !items.length) return null;
  return (
    <Card>
      <Text style={s.label}>Where to cut back</Text>
      {cut && (
        <View style={{ gap: 8 }}>
          <Text style={s.muted}>
            To make the money last to {fmtShort(w.end)}, spend about {cut.percent}% less day to day, {money(cut.allowed)}/day in all
          </Text>
          {cut.top.map((c) => (
            <Row key={c.bid} label={c.name} value={`${money(c.perDay)} → ${money(c.target)}/day`} />
          ))}
        </View>
      )}
      {items.map((a) => {
        const t = adviceText(a, w.end);
        return (
          <Pressable key={a.bid} accessibilityRole="button" accessibilityHint="Opens the budget" style={{ gap: 4 }}
            onPress={() => router.push(`/budget/${w.id}/${a.bid}`)}>
            <View style={s.row}>
              <Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1}>{a.name}</Text>
              <Text style={{ color: colors.danger, fontSize: 13 }}>{t.title}</Text>
            </View>
            <Text style={s.tiny}>{t.detail}</Text>
            <Text style={s.muted}>{t.tip}</Text>
            {a.biggest.length > 0 && (
              <Text style={s.tiny} numberOfLines={1}>Biggest: {a.biggest.map((e) => `${e.note} ${money(e.amount)}`).join(' · ')}</Text>
            )}
          </Pressable>
        );
      })}
    </Card>
  );
};

// Fixed categorical order (validated light/dark sets); never cycled, categoryShares folds the rest into "Other".
const SERIES = {
  light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6'],
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9'],
};
const PIE = 120;
const R = PIE / 2;
const pt = (a) => `${R + R * Math.sin(a)} ${R - R * Math.cos(a)}`;

// Pie of where `wallets`' money went: one slice per category plus the unspent amount, with a legend of amounts and shares.
// shortcut: colors follow size rank, so switching the filter can repaint a category; key colors by name if that confuses.
export const CategoryPie = ({ wallets, title = 'Where it went' }) => {
  const { s, colors, scheme } = useAppTheme();
  const shares = categoryShares(wallets);
  const total = shares.reduce((t, c) => t + c.value, 0);
  if (!total) return null;
  let a = 0;
  const slices = shares.map((c, i) => {
    const start = a;
    a += (c.value / total) * 2 * Math.PI;
    return { ...c, start, end: a, color: c.unspent ? colors.track : SERIES[scheme][i] };
  });
  const pct = (v) => `${Math.round((v / total) * 100)}%`;
  return (
    <Card>
      <Text style={s.label}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <View accessible accessibilityLabel={`Pie chart: ${shares.map((c) => `${c.name} ${pct(c.value)}`).join(', ')}`}>
          <Svg width={PIE} height={PIE}>
            {slices.length === 1
              ? <Circle cx={R} cy={R} r={R} fill={slices[0].color} />
              : slices.map((c, i) => (
                <Path key={i} fill={c.color} stroke={colors.card} strokeWidth={2} strokeLinejoin="round"
                  d={`M${R} ${R} L${pt(c.start)} A${R} ${R} 0 ${c.end - c.start > Math.PI ? 1 : 0} 1 ${pt(c.end)} Z`} />
              ))}
          </Svg>
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          {slices.map((c, i) => (
            <View key={i} style={[s.row, { justifyContent: 'flex-start' }]}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.color }} />
              <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{c.name}</Text>
              <Text style={s.tiny}>{pct(c.value)}</Text>
              <Text style={[s.bold, { fontSize: 13 }]}>{money(c.value)}</Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
};

// Small icons after an expense's note: repeats every period, has a receipt photo.
const ExpenseMarks = ({ e }) => {
  const { colors } = useAppTheme();
  return (
    <>
      {e.recurring && <Ionicons name="repeat" size={14} color={colors.muted} accessibilityLabel="Repeats every period" />}
      {!!e.photo && !!photoUri(e.photo) && <Ionicons name="camera-outline" size={14} color={colors.muted} accessibilityLabel="Has receipt photo" />}
    </>
  );
};

// One expense in a list: note, a detail line with its marks, and the amount. Tap edits it, long-press deletes it.
export const ExpenseItem = ({ e, detail, onDelete }) => {
  const { s } = useAppTheme();
  return (
    <Pressable onPress={() => router.push(`/expense?edit=${e.id}`)} onLongPress={onDelete}>
      <View style={[s.item, s.row]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.bold} numberOfLines={1}>{e.note}</Text>
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <Text style={[s.tiny, { flexShrink: 1 }]} numberOfLines={1}>{detail}</Text>
            <ExpenseMarks e={e} />
          </View>
        </View>
        <Text style={s.bold}>-{money(e.amount)}</Text>
      </View>
    </Pressable>
  );
};

// Spending per category over the last few periods: one small column per period, the current one in the accent,
// each row scaled to its own peak so its shape reads at a glance. The change is against the previous period.
const COL = 8;
const COL_H = 24;
export const Trends = ({ wallets, w }) => {
  const { s, colors } = useAppTheme();
  const t = w && categoryTrends(wallets, w);
  if (!t || !t.rows.length) return null;
  const month = (p) => parseDay(p.start).toLocaleDateString(undefined, { month: 'short' });
  const last = t.periods.length - 1;
  return (
    <Card>
      <View style={s.row}>
        <Text style={s.label} numberOfLines={1}>Trend by category</Text>
        <Text style={s.tiny}>{month(t.periods[0])} – {month(t.periods[last])}</Text>
      </View>
      {t.rows.map((r) => {
        const peak = Math.max(...r.values) || 1;
        const d = r.now - r.before;
        return (
          <View key={r.name} style={[s.row, { gap: 12 }]} accessible
            accessibilityLabel={`${r.name}: ${r.values.map((v, i) => `${month(t.periods[i])} ${money(v)}`).join(', ')}`}>
            <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: COL_H }}>
              {r.values.map((v, i) => (
                <View key={i} style={{ width: COL, borderRadius: 2, height: v ? Math.max(2, (v / peak) * COL_H) : 2,
                  backgroundColor: !v ? colors.track : i === last ? colors.primary : colors.muted, opacity: v && i !== last ? 0.4 : 1 }} />
              ))}
            </View>
            <View style={{ minWidth: 72, alignItems: 'flex-end' }}>
              <Text style={[s.bold, { fontSize: 13 }]}>{money(r.now)}</Text>
              <Text style={{ fontSize: 12, fontVariant: ['tabular-nums'],
                color: d > 0.005 ? colors.danger : d < -0.005 ? colors.ok : colors.muted }}>
                {Math.abs(d) < 0.005 ? 'same' : `${d > 0 ? '▲' : '▼'} ${money(Math.abs(d))}`}
              </Text>
            </View>
          </View>
        );
      })}
      <Text style={s.tiny}>Change is against {t.periods[last - 1].name}</Text>
    </Card>
  );
};
