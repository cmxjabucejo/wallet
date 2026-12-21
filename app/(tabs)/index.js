import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useWallets } from '../../lib/store';
import { fmtShort, forecast, lastsLabel, money, paceOf, plural, summary, timeline, today, walletBasis, walletsFor } from '../../lib/budget';
import { Advice, Bar, Chip, Forecast, useAppTheme } from '../../lib/ui';

export default function Wallets() {
  const { wallets, loading, removeWallet } = useWallets();
  const { s, colors } = useAppTheme();
  const current = walletsFor(wallets, today()); // several when wallets overlap

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={s.list}
      data={wallets}
      keyExtractor={(w) => w.id}
      ListHeaderComponent={wallets.length > 0 && (
        <View style={{ gap: 8 }}>
          {current.map((w) => (
            <View key={w.id} style={{ gap: 8 }}>
              <Forecast w={w} {...walletBasis(w)} title={`Now · ${w.name}`} />
              <Advice wallets={wallets} w={w} />
            </View>
          ))}
          <Text style={s.h2}>All wallets</Text>
        </View>
      )}
      ListEmptyComponent={<Text style={s.empty}>{loading ? 'Loading…' : 'No wallets yet. Tap + to add one.'}</Text>}
      ListFooterComponent={wallets.length > 0 && (
        <Text style={[s.tiny, { textAlign: 'center', lineHeight: 18 }]}>
          The tick on a bar is an even pace for today{'\n'}Long-press a wallet to delete it
        </Text>
      )}
      ListFooterComponentStyle={{ paddingBottom: 56 }}
      renderItem={({ item: w }) => {
        const sum = summary(w);
        const basis = walletBasis(w);
        const f = forecast(w, basis.expenses, basis.total);
        return (
          <Pressable onPress={() => router.push(`/wallet/${w.id}`)}
            onLongPress={() => removeWallet(w)}>
            <View style={s.item}>
              <View style={s.row}>
                <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{w.name}</Text>
                {f && <Chip phase={f.phase} />}
              </View>
              <View style={[s.row, { alignItems: 'baseline' }]}>
                <Text style={[s.stat, sum.remaining < 0 && { color: colors.danger }]}>{money(sum.remaining)} left</Text>
                <Text style={s.muted}>of {money(sum.spendable)}</Text>
              </View>
              <Bar ratio={sum.used / (sum.spendable || 1)} pace={paceOf(w)} />
              <Text style={s.tiny}>
                {f ? `${fmtShort(w.start)} – ${fmtShort(w.end)} · ${timeline(w, f)}${f.phase === 'Active' ? ` · ${lastsLabel(f)}` : ''}` : 'No date range'}
                {` · ${plural(w.budgets.length, 'budget')}`}
              </Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}
