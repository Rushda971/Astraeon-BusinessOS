import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { ordersApi } from '../services/ordersApi';
import '../styles/kitchen-board.css';

const statusLabels = { QUEUED: 'Waiting', PREPARING: 'Preparing', READY: 'Ready' };
const elapsedLabel = (start, end = new Date()) => {
  const seconds = Math.max(0, Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 1000));
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
};

export default function KitchenBoard() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [now, setNow] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [savingItem, setSavingItem] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    try {
      const response = await ordersApi.getKitchenBoard();
      setOrders(response.data.orders || []);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Kitchen orders could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    const refreshTimer = window.setInterval(refresh, 30000);
    const clockTimer = window.setInterval(() => setNow(new Date()), 1000);
    return () => { window.clearInterval(refreshTimer); window.clearInterval(clockTimer); };
  }, []);

  const updateDish = async (order, item, status) => {
    setSavingItem(item.id);
    setError('');
    setNotice('');
    try {
      await ordersApi.updateKitchenItemStatus(order.id, item.id, status);
      setNotice(`${item.menuProduct?.name || item.inventoryItem?.name || 'Dish'} marked ${statusLabels[status].toLowerCase()}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message || 'Dish status could not be saved.');
      await refresh();
    } finally {
      setSavingItem(null);
    }
  };

  const dishCount = orders.reduce((sum, order) => sum + order.items.length, 0);
  const lateCount = orders.reduce((sum, order) => sum + order.items.filter((item) => {
    if (item.kitchenStatus === 'READY') return false;
    const dueFrom = new Date(order.confirmedAt || order.createdAt).getTime() + Number(item.prepTimeMinutes || 15) * 60000;
    return now.getTime() > dueFrom;
  }).length, 0);

  return <div className="dashboard-shell"><Sidebar /><motion.main className="kitchen-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <header className="kitchen-header">
      <div><span className="eyebrow">Kitchen operations</span><h1>Kitchen board</h1><p>Track dish prep against the target time and keep orders moving.</p></div>
      <button className="secondary-button" type="button" onClick={refresh}>Refresh</button>
    </header>
    {error && <div className="form-message form-message--error" role="alert">{error}<button onClick={() => setError('')}>×</button></div>}
    {notice && <div className="form-message form-message--success" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
    <section className="kitchen-summary" aria-label="Kitchen queue summary">
      <article><span>Active orders</span><strong>{orders.length}</strong></article>
      <article><span>Dishes in queue</span><strong>{dishCount}</strong></article>
      <article className={lateCount ? 'is-late' : ''}><span>Past target</span><strong>{lateCount}</strong></article>
      <article><span>Last updated</span><strong>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong></article>
    </section>
    {loading ? <div className="kitchen-empty" role="status">Loading kitchen orders…</div> : orders.length ? <section className="kitchen-orders" aria-label="Active kitchen orders">
      {orders.map((order) => <article className="kitchen-order" key={order.id}>
        <header><div><span className="eyebrow">{order.orderNumber}</span><h2>{order.customerName || 'Walk-in customer'}{order.diningTable?.tableNumber && <> · Table {order.diningTable.tableNumber}</>}</h2></div><div className="kitchen-order__time"><span>Placed</span><strong>{new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong></div></header>
        <div className="kitchen-dishes">{order.items.map((item) => {
          const name = item.menuProduct?.name || item.inventoryItem?.name || 'Dish';
          const prepMinutes = Number(item.prepTimeMinutes || item.menuProduct?.prepTimeMinutes || 15);
          const deadline = new Date(order.confirmedAt || order.createdAt).getTime() + prepMinutes * 60000;
          const late = item.kitchenStatus !== 'READY' && now.getTime() > deadline;
          const elapsed = item.kitchenStatus === 'QUEUED'
            ? elapsedLabel(order.confirmedAt || order.createdAt, now)
            : item.kitchenStatus === 'PREPARING'
              ? elapsedLabel(item.startedAt || now, now)
              : elapsedLabel(item.startedAt || now, item.readyAt || now);
          return <section className={`kitchen-dish kitchen-dish--${String(item.kitchenStatus || 'QUEUED').toLowerCase()}${late ? ' kitchen-dish--late' : ''}`} key={item.id}>
            <div className="kitchen-dish__main"><div className="kitchen-dish__title"><h3>{name}</h3><span className="kitchen-pill">{statusLabels[item.kitchenStatus] || 'Waiting'}</span>{late && <span className="kitchen-late-pill">Late</span>}</div><p>Qty {item.quantity} · Target {prepMinutes} min · {item.kitchenStatus === 'READY' ? 'Actual prep' : item.kitchenStatus === 'PREPARING' ? 'Preparing for' : 'Waiting'} {elapsed}</p>{item.kitchenStatus === 'READY' && item.readyAt && <small>Ready at {new Date(item.readyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>}</div>
            {item.kitchenStatus !== 'READY' && <button className="primary-button" type="button" disabled={savingItem === item.id} onClick={() => updateDish(order, item, item.kitchenStatus === 'QUEUED' ? 'PREPARING' : 'READY')}>{savingItem === item.id ? 'Saving…' : item.kitchenStatus === 'QUEUED' ? 'Start prep' : 'Mark ready'}</button>}
          </section>;
        })}</div>
      </article>)}
    </section> : <div className="kitchen-empty"><span aria-hidden="true">✓</span><h2>Kitchen is clear</h2><p>Confirmed orders will appear here for preparation.</p></div>}
  </motion.main></div>;
}
