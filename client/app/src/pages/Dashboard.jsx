import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Area, AreaChart, CartesianGrid, Label, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Sidebar from '../components/Sidebar';
import ScrollWave from '../components/ScrollWave';
import MetricCard from '../components/MetricCard';
import { getDashboardNotifications } from '../utils/dashboardNotifications';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sellerPhotos = [
  [/butter chicken/i, 'butter-chicken.jpg'], [/palak paneer/i, 'palak-paneer.jpg'], [/masala dosa/i, 'masala-dosa.jpg'],
  [/biryani/i, 'hyderabadi-biryani.jpg'], [/chole bhature/i, 'chole-bhature.jpg'], [/hakka noodles/i, 'hakka-noodles.jpg'],
  [/chicken tikka/i, 'chicken-tikka.jpg'], [/mushroom/i, 'mushroom-pepper-fry-photo.jpg'], [/gulab jamun/i, 'gulab-jamun.jpg'],
  [/mango lassi/i, 'mango-lassi.jpg'], [/filter coffee/i, 'filter-coffee.jpg'], [/brownie/i, 'chocolate-brownie.jpg'],
  [/salad/i, 'garden-salad.jpg'], [/roti|naan|bread/i, 'tandoori-roti-photo.jpg'], [/chickpea bowl/i, 'chickpea-bowl-photo.jpg'],
  [/tomato soup/i, 'tomato-soup-photo.jpg'],
];
const sellerPhoto = (name = '') => `/menu/${sellerPhotos.find(([pattern]) => pattern.test(name))?.[1] || 'chickpea-bowl-photo.jpg'}`;
const rangeDays = { '7D': 7, '30D': 30, '90D': 90, '1Y': 365 };
const sparklinePoints = (values) => {
  const numbers = values.map((value) => Number(value) || 0);
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const span = max - min || 1;
  return numbers.map((value, index) => `${4 + index * 96 / Math.max(numbers.length - 1, 1)},${24 - (value - min) / span * 19}`).join(' ');
};
const makeTrend = (salesByDay, orders, range) => {
  const days = rangeDays[range] || 7;
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - days + 1);
  const bucketSize = days / 7;
  const buckets = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + Math.floor(index * bucketSize));
    return { day: date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), revenue: 0, orders: 0 };
  });
  const bucketIndex = (date) => Math.min(6, Math.max(0, Math.floor((date - start) / 86400000 / bucketSize)));
  for (const order of orders) {
    const date = new Date(order.createdAt);
    if (date >= start && date <= now) buckets[bucketIndex(date)].orders += 1;
  }
  for (const row of salesByDay) {
    const date = new Date(`${row.day}T00:00:00`);
    if (date >= start && date <= now) buckets[bucketIndex(date)].revenue += Number(row.revenue) || 0;
  }
  return buckets;
};

function Icon({ name }) {
  const paths = { search: 'm21 21-4.35-4.35M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z', bell: 'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 22h4', plus: 'M12 5v14M5 12h14' };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [range, setRange] = useState('7D');
  const reportTo = new Date();
  const reportFrom = new Date(Date.UTC(reportTo.getUTCFullYear(), reportTo.getUTCMonth(), reportTo.getUTCDate()));
  reportFrom.setUTCDate(reportFrom.getUTCDate() - (rangeDays[range] || 7) + 1);
  const reportPath = `/api/reports/sales?from=${reportFrom.toISOString().slice(0, 10)}&to=${reportTo.toISOString().slice(0, 10)}`;
  const { data: employeesPayload, loading: employeesLoading, error: employeesError } = useApi('/api/employees?limit=100', { authenticated: true });
  const { data: salesReport, loading: salesLoading, error: salesError } = useApi(reportPath, { authenticated: true });
  const { data: salesSummaryPayload, loading: salesSummaryLoading, error: salesSummaryError } = useApi('/api/sales/summary', { authenticated: true });
  const { data: ordersPayload, loading: ordersLoading, error: ordersError } = useApi('/api/orders?limit=100', { authenticated: true });
  const { data: inventorySummaryPayload, loading: inventoryLoading, error: inventoryError } = useApi('/api/inventory/summary', { authenticated: true });
  const movementFrom = reportFrom;
  const movementTo = new Date(reportTo);
  movementTo.setDate(movementTo.getDate() + 1);
  const { data: movementPayload } = useApi(`/api/inventory/movements?from=${movementFrom.toISOString().slice(0, 10)}&to=${movementTo.toISOString().slice(0, 10)}`, { authenticated: true });
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef(null);
  const [readNotifications, setReadNotifications] = useState(() => {
    try { return JSON.parse(localStorage.getItem('astraeon-read-notifications') || '[]'); }
    catch { return []; }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef(null);
  const employees = Array.isArray(employeesPayload) ? employeesPayload : employeesPayload?.employees || [];
  const salesByDay = salesReport?.daily || [];
  const orderRecords = ordersPayload?.orders || [];
  const inventorySummary = inventorySummaryPayload?.summary || {};
  const salesSummary = salesSummaryPayload?.summary || {};
  const lowStockItems = inventorySummaryPayload?.lowStockItems || [];
  const stockAlerts = lowStockItems.slice(0, 4).map((item) => { const available = Number(item.availableStock ?? item.currentStock); return ['📦', item.name, `${available} usable ${item.unit} · reorder at ${Number(item.minimumStock) || 0}`, available === 0 ? 'Out of stock' : 'Low stock']; });
  const notifications = getDashboardNotifications(lowStockItems, orderRecords);
  const unreadNotifications = notifications.filter(({ id }) => !readNotifications.includes(id));
  const markNotificationsRead = () => {
    const ids = notifications.map(({ id }) => id);
    const next = [...new Set([...readNotifications, ...ids])];
    setReadNotifications(next);
    localStorage.setItem('astraeon-read-notifications', JSON.stringify(next));
  };
  useEffect(() => {
    if (!notificationsOpen) return undefined;
    const closeOnOutsideClick = (event) => { if (!notificationsRef.current?.contains(event.target)) setNotificationsOpen(false); };
    const closeOnEscape = (event) => { if (event.key === 'Escape') setNotificationsOpen(false); };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [notificationsOpen]);
  const loading = employeesLoading || salesLoading || salesSummaryLoading || ordersLoading || inventoryLoading;
  const orders = orderRecords.slice(0, 4).map((order) => {
    const itemCount = order.items?.length || 0;
    return [
      order.orderNumber, order.customerName || 'Walk-in customer', `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`, currency.format(Number(order.totalAmount) || 0),
      order.status.charAt(0) + order.status.slice(1).toLowerCase(), new Date(order.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
    ];
  });
  const trend = useMemo(() => makeTrend(salesByDay, orderRecords, range), [salesByDay, orderRecords, range]);
  const displayedOrders = orders;
  const sellerTotals = new Map();
  // Only menu products are dishes. Raw inventory lines (such as onions and
  // peppers) are ingredients and should never appear in the best-sellers list.
  for (const order of orderRecords) if (order.status === 'COMPLETED') for (const item of order.items || []) {
    if (!item.menuProduct?.name) continue;
    const name = item.menuProduct.name;
    const current = sellerTotals.get(name) || { quantity: 0, revenue: 0 };
    current.quantity += Number(item.quantity) || 0;
    current.revenue += Number(item.totalPrice) || 0;
    sellerTotals.set(name, current);
  }
  const realSellers = [...sellerTotals.entries()].sort((a, b) => b[1].quantity - a[1].quantity).slice(0, 4).map(([name, value], index, list) => [
    ['🍽️', '🥣', '🍲', '🥗'][index], name, value.quantity, currency.format(value.revenue), list.length ? Math.round(value.quantity / list[0][1].quantity * 100) : 0,
  ]);
  const movementRows = movementPayload?.movements || [];
  const inventoryCurrentValue = Number(inventorySummary.totalInventoryValue) || 0;
  const metricDays = rangeDays[range] || 7;
  const metricStart = new Date(reportFrom);
  metricStart.setHours(0, 0, 0, 0);
  const metricDates = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(metricStart);
    day.setDate(metricStart.getDate() + Math.ceil((index + 1) * metricDays / 7) - 1);
    day.setHours(23, 59, 59, 999);
    return day;
  });
  const inventoryTrend = metricDates.map((day) => {
    const changesSince = movementRows.reduce((total, movement) => {
      if (new Date(movement.createdAt) <= day) return total;
      const quantity = Number(movement.quantity) || 0;
      const unitCost = Number(movement.unitCost) || 0;
      if (movement.type === 'IN') return total + quantity * unitCost;
      if (movement.type === 'ADJUSTMENT') return total + ((Number(movement.newStock) || 0) - (Number(movement.previousStock) || 0)) * unitCost;
      return total - quantity * unitCost;
    }, 0);
    return Math.max(0, inventoryCurrentValue - changesSince);
  });
  const errors = [employeesError, salesError, salesSummaryError, ordersError, inventoryError].filter(Boolean);
  const hasError = errors.length > 0;
  const searchPages = [['Overview', '/dashboard'], ['Sales', '/sales'], ['Orders', '/orders'], ['Inventory', '/inventory'], ['Menu & products', '/menu'], ['Customers', '/customers'], ['Employees', '/employees'], ['Reports', '/reports'], ['Account settings', '/settings']];
  const searchResults = searchPages.filter(([label]) => label.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const totalStock = Number(inventorySummary.healthyStockCount || 0) + Number(inventorySummary.lowStockCount || 0) + Number(inventorySummary.outOfStockCount || 0);
  const healthyPercent = totalStock ? Math.round(Number(inventorySummary.healthyStockCount || 0) / totalStock * 100) : 0;
  const lowPercent = totalStock ? Math.round(Number(inventorySummary.lowStockCount || 0) / totalStock * 100) : 0;
  const criticalPercent = totalStock ? 100 - healthyPercent - lowPercent : 0;
  const active = employees.filter((employee) => employee.status === 'ACTIVE').length;
  const totalEmployees = Number(employeesPayload?.pagination?.total) || employees.length;
  const name = user?.fullName || user?.name || 'Rushda';
  const greeting = useMemo(() => name.split(' ')[0], [name]);
  const initials = name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  const roleLabel = (user?.role || 'User').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  const signOut = () => { logout(); navigate('/login'); };
  useEffect(() => {
    const onShortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); searchRef.current?.focus(); }
      if (event.key === 'Escape') setSearchQuery('');
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  return <div className="dashboard-shell">
    <Sidebar />
    <motion.main className="dashboard" initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.35 }}>
      <header className="dashboard-header">
        <div className="dashboard-header__intro"><div className="dashboard-breadcrumb"><span>Dashboard</span><i>/</i><strong>Overview</strong></div><span className="eyebrow eyebrow--muted">Good morning, {greeting}</span><h1>Here&apos;s what&apos;s happening<br /><em>in your restaurant today.</em></h1><p>Track sales, manage inventory and grow your business with clarity.</p></div>
        <div className="dashboard-header__tools">
          <div className="dashboard-search-wrap"><label className="dashboard-search"><Icon name="search" /><input ref={searchRef} type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search pages..." aria-label="Search pages" /><kbd>Ctrl K</kbd></label>{searchQuery && <div className="dashboard-search-results" role="listbox" aria-label="Search results">{searchResults.length ? searchResults.map(([label, path]) => <button type="button" role="option" aria-selected="false" key={path} onClick={() => { navigate(path); setSearchQuery(''); }}>{label}</button>) : <span>No matching pages</span>}</div>}</div>
          <div className="notifications-wrap" ref={notificationsRef}>
            <button className="header-icon-button" type="button" aria-label={`Notifications${unreadNotifications.length ? `, ${unreadNotifications.length} unread` : ''}`} aria-expanded={notificationsOpen} aria-controls="dashboard-notifications" onClick={() => setNotificationsOpen((open) => !open)}><Icon name="bell" />{unreadNotifications.length > 0 && <b>{unreadNotifications.length > 9 ? '9+' : unreadNotifications.length}</b>}</button>
            {notificationsOpen && <section className="notifications-popover" id="dashboard-notifications" aria-label="Notifications">
              <header><div><strong>Notifications</strong><small>{unreadNotifications.length ? `${unreadNotifications.length} new` : 'You’re all caught up'}</small></div><button type="button" disabled={!unreadNotifications.length} onClick={markNotificationsRead}>Mark all read</button></header>
              {notifications.length ? <ul>{notifications.slice(0, 8).map((item) => <li key={item.id} className={`${item.tone}${readNotifications.includes(item.id) ? ' is-read' : ''}`}><Link to={item.href} onClick={() => { const next = [...new Set([...readNotifications, item.id])]; setReadNotifications(next); localStorage.setItem('astraeon-read-notifications', JSON.stringify(next)); setNotificationsOpen(false); }}><i aria-hidden="true" /><span><strong>{item.title}</strong><small>{item.detail}</small></span></Link></li>)}</ul> : <div className="notifications-empty"><span aria-hidden="true">✓</span><strong>All clear</strong><p>Low stock and pending orders will appear here.</p></div>}
              {notifications.length > 8 && <Link className="notifications-more" to="/inventory" onClick={() => setNotificationsOpen(false)}>View inventory alerts</Link>}
            </section>}
          </div>
          <div className="profile-wrap"><button className="profile-button" type="button" onClick={() => setProfileOpen(!profileOpen)} aria-expanded={profileOpen}><span className="profile-avatar">{initials}<i /></span><span><strong>{name}</strong><small>{roleLabel}</small></span><span className="profile-chevron">⌄</span></button>{profileOpen && <div className="profile-menu"><button type="button" onClick={() => navigate('/settings')}>Account settings</button><button type="button" onClick={signOut}>Sign out</button></div>}</div>
        </div>
      </header>
      <div className="dashboard-actions"><button className="secondary-button" type="button" onClick={() => navigate('/reports')}>View reports</button><button className="primary-button" type="button" onClick={() => navigate('/orders')}><Icon name="plus" />Create order</button></div>
      {loading ? <p className="loading-state" role="status">Loading business overview...</p> : hasError ? <section className="dashboard-error" role="alert"><strong>Some dashboard data could not be loaded.</strong><p>{errors[0].message || 'Check your connection and try again.'}</p><button type="button" className="secondary-button" onClick={() => window.location.reload()}>Reload dashboard</button></section> : <>
        <section className="metrics-grid" aria-label="Business metrics">
          <MetricCard title="Sales value" value={salesSummary.totalRevenue == null ? 'N/A' : currency.format(Number(salesSummary.totalRevenue) || 0)} detail="completed sales, including unpaid" icon="revenue" tone="tomato" points={salesByDay.length ? sparklinePoints(trend.map((point) => point.revenue)) : undefined} sparkLabel={range} />
          <MetricCard title="Total orders" value={ordersPayload?.pagination?.total ?? (ordersPayload ? orders.length : 'N/A')} detail="recorded orders" icon="orders" tone="green" points={orderRecords.length && (ordersPayload?.pagination?.total ?? orderRecords.length) <= orderRecords.length ? sparklinePoints(trend.map((point) => point.orders)) : undefined} sparkLabel={range} />
          <MetricCard title="Inventory value" value={inventorySummary.totalInventoryValue == null ? 'N/A' : currency.format(inventoryCurrentValue)} detail="current stock value" icon="inventory" tone="green" points={movementRows.length ? sparklinePoints(inventoryTrend) : undefined} sparkLabel={range} />
          <MetricCard title="Active employees" value={employeesPayload ? `${active}/${totalEmployees}` : 'N/A'} detail="active / total employees" icon="team" tone="tomato" />
        </section>
        <section className="dashboard-main-grid">
          <article className="dashboard-panel business-overview"><div className="dashboard-panel__header"><div><h2>Business overview</h2><p>Revenue and order history from your records</p></div><div className="period-tabs">{['7D', '30D', '90D', '1Y'].map((item) => <button type="button" className={range === item ? 'is-active' : ''} onClick={() => setRange(item)} key={item}>{item}</button>)}</div></div><div className="chart-legend"><span className="revenue">Revenue (INR)</span><span className="orders">Orders (count)</span></div><div className="business-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend} margin={{ top: 14, right: 12, left: 6, bottom: 12 }}><defs><linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".18" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs><CartesianGrid vertical={false} /><XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={16} padding={{ left: 12, right: 12 }} tickMargin={12} /><YAxis yAxisId="revenue" tickLine={false} axisLine={false} width={66} tickMargin={8} domain={[0, 'auto']} tickFormatter={(value) => currency.format(value)}><Label value="Revenue" angle={-90} position="insideLeft" style={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'Inter' }} /></YAxis><YAxis yAxisId="orders" orientation="right" tickLine={false} axisLine={false} width={40} tickMargin={8} allowDecimals={false} domain={[0, 'auto']}><Label value="Orders" angle={90} position="insideRight" style={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'Inter' }} /></YAxis><Tooltip labelFormatter={(label) => `Date: ${label}`} formatter={(value, name) => [name === 'Revenue' ? currency.format(Number(value) || 0) : `${value} orders`, name]} contentStyle={{ borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--ink)', boxShadow: '0 10px 28px rgba(0,0,0,.12)' }} labelStyle={{ color: 'var(--muted)', fontWeight: 600 }} /><Area yAxisId="revenue" type="monotone" dataKey="revenue" name="Revenue" stroke="var(--accent)" strokeWidth={2.5} fill="url(#revenue-fill)" activeDot={{ r: 4, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 2 }} animationDuration={reduceMotion ? 0 : 650} /><Area yAxisId="orders" type="monotone" dataKey="orders" name="Orders" stroke="var(--success)" strokeWidth={2.2} fill="none" activeDot={{ r: 4, fill: 'var(--success)', stroke: 'var(--surface)', strokeWidth: 2 }} animationDuration={reduceMotion ? 0 : 800} /></AreaChart></ResponsiveContainer></div></article>
          <aside className="operations-column"><article className="dashboard-panel inventory-health"><div className="dashboard-panel__header"><div><h2>Inventory health</h2><p>Live stock status</p></div></div><div className="health-content"><div className={`health-donut${totalStock ? '' : ' health-donut--empty'}`} style={{ background: totalStock ? `conic-gradient(var(--success) 0 ${healthyPercent}%, var(--warning) ${healthyPercent}% ${healthyPercent + lowPercent}%, var(--danger) ${healthyPercent + lowPercent}% 100%)` : undefined }}><div><strong>{totalStock ? `${healthyPercent}%` : '—'}</strong><span>{totalStock ? 'Healthy' : 'No items'}</span></div></div><ul><li><i className="healthy" />Healthy <strong>{totalStock ? `${healthyPercent}%` : '—'}</strong></li><li><i className="low" />Low stock <strong>{totalStock ? `${lowPercent}%` : '—'}</strong></li><li><i className="critical" />Out of stock <strong>{totalStock ? `${criticalPercent}%` : '—'}</strong></li></ul></div></article><article className="dashboard-panel stock-alerts"><div className="dashboard-panel__header"><div><h2>Low stock alerts</h2><p>Items to replenish</p></div><button className="text-button" type="button" onClick={() => navigate('/inventory')}>View all</button></div><ul>{stockAlerts.length ? stockAlerts.map(([icon, item, detail, state]) => <li key={item}><span className="food-thumb">{icon}</span><span><strong>{item}</strong><small>{detail}</small></span><b className={state === 'Out of stock' ? 'critical' : ''}>{state}</b></li>) : <li className="stock-alerts__empty"><span aria-hidden="true">✓</span><p><strong>All stock levels look good!</strong><small>No low stock alerts at the moment.</small></p></li>}</ul></article></aside>
        </section>
        <section className="dashboard-bottom-grid"><article className="dashboard-panel data-panel"><div className="dashboard-panel__header"><div><h2>Recent orders</h2><p>Latest activity from your restaurant</p></div><button type="button" className="text-button" onClick={() => navigate('/orders')}>View all</button></div><div className="orders-table-wrap"><table className="orders-table"><thead><tr><th>Order ID</th><th>Customer</th><th>Items</th><th>Amount</th><th>Status</th><th>Time</th></tr></thead><tbody>{displayedOrders.map((order) => <tr key={order[0]}>{order.map((cell, index) => <td key={`${order[0]}-${index}`} className={index === 0 ? 'order-id' : index === 4 ? `order-status status-${cell.toLowerCase()}` : ''}>{cell}</td>)}</tr>)}</tbody></table>{!displayedOrders.length && <p className="empty-state">No orders yet. Create an order to see activity here.</p>}</div></article><article className="dashboard-panel data-panel best-sellers"><div className="dashboard-panel__header"><div><h2>Top selling items</h2><p>Based on completed sales</p></div><button type="button" className="text-button" onClick={() => navigate('/menu')}>View all</button></div>{realSellers.length ? <ul>{realSellers.map(([, item, units, revenue, percent], index) => <li key={item}><span className="food-thumb"><img src={sellerPhoto(item)} alt="" loading="lazy" /></span><span className="seller-name"><strong>{item}</strong><small>#{index + 1} best seller</small></span><span className="sales-bar" aria-label={`${percent}% of top item sales`}><i style={{ width: `${percent}%` }} /></span><span className="seller-units"><b>{units}</b><small>sold</small></span><b className="seller-revenue">{revenue}</b></li>)}</ul> : <p className="empty-state">Completed sales will populate this list.</p>}</article></section>
      </>}
      <ScrollWave feature />
    </motion.main>
  </div>;
}
