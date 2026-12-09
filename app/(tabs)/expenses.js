import { useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useWallets } from '../../lib/store';
import { allotted, expenseRows, money, paceOf, plural, relDay, spent, summary, today, walletExpenses, walletFor } from '../../lib/budget';
import { Bar, Card, CategoryPie, ExpenseItem, Forecast, Input, Row, Segmented, Trends, useAppTheme } from '../../lib/ui';

// All expenses across wallets. Adding and editing happen in the /expense modal.
export default function Expenses() {
  const { wallets, loading, removeExpense } = useWallets();
  const { s, colors } = useAppTheme();
  const [picked, setFilter] = useState('all');
  const [q, setQ] = useState('');
  // A deleted wallet's filter falls back to All.
  const filter = wallets.some((x) => x.id === picked) ? picked : 'all';

  const all = expenseRows(wallets);
  const inWallet = filter === 'all' ? all : all.filter((r) => r.w.id === filter);
  const needle = q.trim().toLowerCase();
  const rows = needle ? inWallet.filter((r) => `${r.e.note} ${r.b.name}`.toLowerCase().includes(needle)) : inWallet;
  const total = rows.reduce((t, r) => t + r.e.amount, 0);
  const shown = wallets.find((x) => x.id === filter);
  const sum = shown && summary(shown);

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={s.list}
      data={rows}
      keyExtractor={(r) => r.e.id}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          {wallets.length > 0 && (
            <Segmented options={[['all', 'All'], ...wallets.map((x) => [x.id, x.name])]} value={filter} onChange={setFilter} />
          )}
          <Card>
            <Row label={`${needle ? `Matching "${q.trim()}"` : 'Spent'} (${plural(rows.length, 'expense')})`} value={money(total)} />
            {shown && (
              <>
                <Row label="Wallet remaining" value={money(sum.remaining)} color={sum.remaining < 0 ? colors.danger : undefined} />
                <Bar ratio={sum.totalSpent / (sum.spendable || 1)} pace={paceOf(shown)} />
                {shown.budgets.map((y) => (
                  <Row key={y.id} label={y.name} value={`${money(spent(y))} / ${money(allotted(shown, y))}`}
                    color={spent(y) > allotted(shown, y) ? colors.danger : undefined} />
                ))}
              </>
            )}
          </Card>
          <CategoryPie wallets={shown ? [shown] : wallets} title={shown ? `Where it went · ${shown.name}` : 'Where it went · All wallets'} />
          {/* With All selected, trends follow the wallet covering today. */}
          <Trends wallets={wallets} w={shown ?? walletFor(wallets, today())} />
          {shown && <Forecast w={shown} expenses={walletExpenses(shown)} total={sum.spendable} />}
          {inWallet.length > 0 && <Input placeholder="Search notes or categories" value={q} onChangeText={setQ} clearButtonMode="while-editing" />}
          {rows.length > 0 && <Text style={s.h2}>{needle ? 'Matches' : 'Newest first'}</Text>}
        </View>
      }
      ListEmptyComponent={<Text style={s.empty}>{loading ? 'Loading…' : needle && inWallet.length ? 'No expenses match' : 'No expenses yet. Tap + to add one.'}</Text>}
      ListFooterComponent={rows.length > 0 && <Text style={[s.tiny, { textAlign: 'center' }]}>Tap an expense to edit it, long-press to delete it</Text>}
      ListFooterComponentStyle={{ paddingTop: 8, paddingBottom: 56 }}
      renderItem={({ item: r }) => (
        <ExpenseItem e={r.e} detail={`${relDay(r.day)} · ${r.w.name} › ${r.b.name}`} onDelete={() => removeExpense(r.w.id, r.b.id, r.e)} />
      )}
    />
  );
}
