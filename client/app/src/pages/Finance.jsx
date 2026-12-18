import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import '../styles/finance.css';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const categories = ['FOOD', 'BEVERAGE', 'RENT', 'UTILITIES', 'PAYROLL', 'SUPPLIES', 'MAINTENANCE', 'DELIVERY_FEES', 'MARKETING', 'TAX', 'OTHER'];
const methods = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'OTHER'];
const today = new Date().toISOString().slice(0, 10);
const initialFrom = () => { const date = new Date(); date.setDate(date.getDate() - 29); return date.toISOString().slice(0, 10); };
const number = (value) => Number(value || 0);
const dateQuery = (from, to) => new URLSearchParams({ from, to }).toString();

export default function Finance() {
  const { user } = useAuth();
  const canManageExpenses = user?.permissions?.includes('finance:expenses:manage');
  const [from, setFrom] = useState(initialFrom), [to, setTo] = useState(today);
  const [report, setReport] = useState(null), [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [form, setForm] = useState({ category: 'FOOD', description: '', amount: '', vendor: '', paymentMethod: 'CASH', incurredAt: today, reference: '', notes: '' });

  const load = async () => {
    setLoading(true); setError('');
    try {
      const suffix = dateQuery(from, to);
      const [finance, expenseData] = await Promise.all([
        apiRequest(`/api/reports/finance?${suffix}`, { authenticated: true }),
        apiRequest(`/api/finance/expenses?${suffix}`, { authenticated: true }),
      ]);
      setReport(finance.data); setExpenses(expenseData.data.expenses || []);
    } catch (e) { setError(e.message || 'Finance data could not be loaded.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [from, to]);

  const summary = report?.summary || {};
  const daily = report?.daily || [];
  const chartData = useMemo(() => daily.map((row) => ({ ...row, label: row.day.slice(5) })), [daily]);
  const submitExpense = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      await apiRequest('/api/finance/expenses', { method: 'POST', authenticated: true, body: JSON.stringify({ ...form, amount: form.amount }) });
      setForm((current) => ({ ...current, description: '', amount: '', vendor: '', reference: '', notes: '' }));
      setNotice('Expense saved and included in profit reporting.'); await load();
    } catch (e) { setError(e.message || 'Expense could not be saved.'); }
    finally { setSaving(false); }
  };
  const voidExpense = async (expense) => {
    const reason = window.prompt(`Reason for voiding ${expense.description}?`);
    if (!reason?.trim()) return;
    setError(''); setNotice('');
    try {
      await apiRequest(`/api/finance/expenses/${expense.id}/void`, { method: 'POST', authenticated: true, body: JSON.stringify({ reason: reason.trim() }) });
      setNotice('Expense voided and retained in audit history.'); await load();
    } catch (e) { setError(e.message || 'Expense could not be voided.'); }
  };
  const exportCsv = () => {
    if (!report) return;
    const rows = [['Date', 'Sales (pre-tax)', 'Tax', 'Cost of goods', 'Gross profit', 'Expenses', 'Waste', 'Operating profit', 'Receipts', 'Refunds', 'Net cash movement'], ...daily.map((row) => [row.day, row.netSales, row.salesTax, row.costOfGoods, row.grossProfit ?? '', row.expenses, row.waste, row.operatingProfit ?? '', row.receipts, row.refunds, row.netCashMovement])];
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `finance-${from}-to-${to}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  const metrics = [
    ['Net sales', money.format(number(summary.netSales)), 'Completed sales before tax'],
    ['Cost of goods', money.format(number(summary.costOfGoods)), `${summary.cogsCoverage?.costedLines || 0} of ${summary.cogsCoverage?.totalLines || 0} lines costed`],
    ['Gross profit', summary.grossProfit === null ? 'Incomplete' : money.format(number(summary.grossProfit)), summary.grossMargin === null ? 'Needs complete cost data' : `${number(summary.grossMargin).toFixed(1)}% margin`],
    ['Operating costs', money.format(number(summary.expenses) + number(summary.waste)), 'Expenses plus recorded waste'],
    ['Operating profit', summary.operatingProfit === null ? 'Incomplete' : money.format(number(summary.operatingProfit)), summary.operatingMargin === null ? 'Needs complete costs and waste' : `${number(summary.operatingMargin).toFixed(1)}% margin`],
    ['Net cash movement', money.format(number(summary.netCashMovement)), `${money.format(number(summary.cashReceived))} received · ${money.format(number(summary.refunds))} refunded`],
  ];

  return <div className="dashboard-shell"><Sidebar /><motion.main className="finance-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <header className="finance-header"><div><span className="eyebrow">Finance &amp; profitability</span><h1>Finance</h1><p>Track money collected, operating costs, and profit using recorded sales, costs, waste, and expenses.</p></div><div className="finance-range"><label>From<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} /></label><button className="secondary-button" onClick={exportCsv} disabled={!report}>Export CSV</button></div></header>
    {error && <div className="form-message form-message--error" role="alert">{error}<button onClick={() => setError('')}>×</button></div>}{notice && <div className="form-message form-message--success" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
    {summary.unknownBalanceCount > 0 && <div className="finance-alert"><strong>{summary.unknownBalanceCount} historical partial payment(s) need reconciliation.</strong><span>The original system saved the payment status but not the amount received, so these balances are excluded from the customer balance total.</span></div>}
    {summary.cogsCoverage?.uncostedLines > 0 && <div className="finance-alert"><strong>Some sales lines do not have a cost.</strong><span>{summary.cogsCoverage.uncostedLines} line(s) are missing ingredient or inventory cost; gross and operating profit stay blank until cost data is complete. Estimated historical costs: {summary.cogsCoverage.estimatedLines || 0}.</span></div>}
    {summary.cogsCoverage?.estimatedLines > 0 && <div className="finance-alert"><strong>Profit includes estimated ingredient costs.</strong><span>{summary.cogsCoverage.estimatedLines} line(s) use the inventory cost available at the time of sale or a historical backfill. FIFO lot purchase costs are not yet stored as the sale cost snapshot.</span></div>}
    {summary.unknownBalanceCount > 0 && <p className="finance-balance">Known outstanding customer balances: <strong>{money.format(number(summary.outstandingCustomerBalance))}</strong></p>}
    <section className="finance-metrics" aria-label="Financial summary">{metrics.map(([label, value, detail]) => <article key={label}><span>{label}</span><strong>{loading ? '—' : value}</strong><small>{detail}</small></article>)}</section>
    <section className="finance-panel"><header><div><span className="eyebrow">Daily performance</span><h2>Sales, costs, and cash movement</h2></div><span>{report?.range?.from} — {report?.range?.to}</span></header>{loading ? <div className="finance-empty">Loading finance report…</div> : <div className="finance-chart"><ResponsiveContainer><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" /><YAxis tickFormatter={(value) => `₹${value}`} /><Tooltip labelFormatter={(value) => `Date ${value}`} formatter={(value, name) => [money.format(number(value)), name]} /><Bar dataKey="netSales" name="Net sales" fill="#416f4a" radius={[4, 4, 0, 0]} /><Bar dataKey="costOfGoods" name="Cost of goods" fill="#c89448" radius={[4, 4, 0, 0]} /><Bar dataKey="expenses" name="Expenses" fill="#b96352" radius={[4, 4, 0, 0]} /><Bar dataKey="netCashMovement" name="Net cash movement" fill="#557a9b" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>}</section>
    <div className="finance-columns"><section className="finance-panel"><header><div><span className="eyebrow">Expense ledger</span><h2>Recorded expenses</h2></div><span>{expenses.filter((expense) => !expense.voidedAt).length} active entries</span></header><div className="finance-table-wrap"><table><thead><tr><th>Date</th><th>Category / description</th><th>Vendor</th><th>Method</th><th>Amount</th><th>Status</th>{canManageExpenses && <th />}</tr></thead><tbody>{expenses.length ? expenses.map((expense) => <tr key={expense.id} className={expense.voidedAt ? 'is-voided' : ''}><td>{new Date(expense.incurredAt).toLocaleDateString()}</td><td><strong>{expense.category}</strong><small>{expense.description}</small></td><td>{expense.vendor || '—'}</td><td>{expense.paymentMethod}</td><td>{money.format(number(expense.amount))}</td><td>{expense.voidedAt ? `Voided: ${expense.voidReason}` : 'Active'}</td>{canManageExpenses && <td>{!expense.voidedAt && <button className="finance-text-button" onClick={() => voidExpense(expense)}>Void</button>}</td>}</tr>) : <tr><td colSpan={canManageExpenses ? 7 : 6}>No expenses in this date range.</td></tr>}</tbody></table></div></section>
    <section className="finance-panel finance-expense-form"><header><div><span className="eyebrow">Expense entry</span><h2>Add an expense</h2></div></header>{canManageExpenses ? <form onSubmit={submitExpense}><label>Category<select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label><label>Description<input required maxLength="240" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label><div className="finance-form-row"><label>Amount (₹)<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label><label>Date<input required type="date" value={form.incurredAt} onChange={(e) => setForm({ ...form, incurredAt: e.target.value })} /></label></div><div className="finance-form-row"><label>Payment method<select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>{methods.map((method) => <option key={method}>{method}</option>)}</select></label><label>Vendor<input maxLength="160" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} /></label></div><label>Reference<input maxLength="120" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></label><label>Notes<textarea rows="2" maxLength="1000" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save expense'}</button></form> : <p className="finance-empty">You have read-only access to this finance report. Expense entry is restricted to owners and managers.</p>}</section></div>
  </motion.main></div>;
}
