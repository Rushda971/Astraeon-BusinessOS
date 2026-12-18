import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { inventoryApi } from '../services/inventoryApi';
import '../styles/inventory-purchasing.css';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No expiry recorded';
const dateTime = (value) => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const dayCount = (value) => Math.ceil((new Date(value).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
const statusName = { DRAFT: 'Draft · needs approval', APPROVED: 'Approved · ready to retry', SENT: 'Sent to supplier', PARTIALLY_RECEIVED: 'Partially received', RECEIVED: 'Received', CANCELLED: 'Cancelled' };

export default function InventoryPurchasing() {
  const { user } = useAuth();
  const permissions = user?.permissions || [];
  const canApprove = permissions.includes('inventory:purchase:approve');
  const canReceive = permissions.includes('inventory:stock:write');
  const [lots, setLots] = useState([]);
  const [lotSummary, setLotSummary] = useState({});
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [receiveOrder, setReceiveOrder] = useState(null);
  const [receiveLines, setReceiveLines] = useState({});
  const [wasteBatch, setWasteBatch] = useState(null);
  const [wasteForm, setWasteForm] = useState({ quantity: '', reason: 'Expired stock', notes: '' });
  const [supplierModal, setSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [supplierForm, setSupplierForm] = useState({ name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [batchResult, orderResult, supplierResult] = await Promise.all([inventoryApi.getBatches(45), inventoryApi.getPurchaseOrders(), inventoryApi.getSuppliers()]);
      setLots(batchResult.data?.batches || []);
      setLotSummary(batchResult.data?.summary || {});
      setOrders(orderResult.data?.orders || []);
      setSuppliers(supplierResult.data?.suppliers || []);
      setError('');
    } catch (e) {
      setError(e.message || 'Inventory expiry and purchasing data could not be loaded.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const runAction = async (key, operation, success) => {
    setBusy(key); setError(''); setNotice('');
    try { const result = await operation(); setNotice(result?.message || success); await load(); return result; }
    catch (e) { setError(e.message || 'The inventory action could not be completed.'); return null; }
    finally { setBusy(''); }
  };
  const generateDrafts = () => runAction('drafts', inventoryApi.createReorderDrafts, 'Low stock drafts created.');
  const openSupplierForm = (supplier = null) => {
    setEditingSupplier(supplier);
    setSupplierForm(supplier ? { name: supplier.name || '', contactPerson: supplier.contactPerson || '', phone: supplier.phone || '', email: supplier.email || '', address: supplier.address || '', notes: supplier.notes || '' } : { name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' });
    setSupplierModal(true);
  };
  const saveSupplier = async (event) => {
    event.preventDefault();
    const action = editingSupplier ? () => inventoryApi.updateSupplier(editingSupplier.id, supplierForm) : () => inventoryApi.createSupplier(supplierForm);
    const result = await runAction('supplier', action, editingSupplier ? 'Supplier details updated.' : 'Supplier added to your directory.');
    if (result) setSupplierModal(false);
  };
  const toggleSupplier = (supplier) => runAction(`supplier-${supplier.id}`, () => inventoryApi.updateSupplier(supplier.id, { isActive: !supplier.isActive }), supplier.isActive ? 'Supplier paused. Existing order history is preserved.' : 'Supplier reactivated.');
  const sendOrder = (order) => runAction(`send-${order.id}`, () => inventoryApi.sendPurchaseOrder(order.id), 'Purchase order sent to supplier.');
  const cancelOrder = (order) => runAction(`cancel-${order.id}`, () => inventoryApi.cancelPurchaseOrder(order.id), 'Draft purchase order cancelled.');
  const showReceive = (order) => {
    setReceiveOrder(order);
    setReceiveLines(Object.fromEntries(order.lines.filter((line) => Number(line.receivedQuantity) < Number(line.requestedQuantity)).map((line) => [line.id, {
      quantity: '', lotCode: `${order.orderNumber}-${line.id}`, expiresAt: '', unitCost: line.unitCost ?? '',
    }])));
  };
  const submitReceipt = async (event) => {
    event.preventDefault();
    const lines = Object.entries(receiveLines).filter(([, line]) => Number(line.quantity) > 0).map(([lineId, line]) => ({ lineId: Number(lineId), quantity: Number(line.quantity), lotCode: line.lotCode.trim(), expiresAt: line.expiresAt || undefined, unitCost: line.unitCost === '' ? undefined : Number(line.unitCost) }));
    if (!lines.length) return setError('Enter a quantity for at least one purchase line.');
    const result = await runAction(`receive-${receiveOrder.id}`, () => inventoryApi.receivePurchaseOrder(receiveOrder.id, lines), 'Receipt recorded. Stock and lot balances updated.');
    if (result) setReceiveOrder(null);
  };
  const showWaste = (batch) => { setWasteBatch(batch); setWasteForm({ quantity: String(batch.remainingQuantity), reason: batch.expiresAt && new Date(batch.expiresAt) < new Date() ? 'Expired stock' : 'Damaged stock', notes: '' }); };
  const submitWaste = async (event) => {
    event.preventDefault();
    const result = await runAction(`waste-${wasteBatch.id}`, () => inventoryApi.wasteBatch(wasteBatch.id, { ...wasteForm, quantity: Number(wasteForm.quantity) }), 'Waste recorded and available stock adjusted.');
    if (result) setWasteBatch(null);
  };
  const expiringSoon = lots.filter((batch) => batch.expiresAt && dayCount(batch.expiresAt) >= 0).length;

  return <div className="dashboard-shell"><Sidebar /><motion.main className="expiry-page" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
    <div className="expiry-shell">
      <header className="expiry-header"><div><span className="eyebrow">Inventory operations</span><h1>Expiry & purchasing</h1><p>Track received lots, handle expiry loss, and turn low stock into supplier orders.</p></div><div className="expiry-header__actions"><button className="secondary-button" type="button" onClick={load} disabled={loading}>Refresh</button><button className="primary-button" type="button" onClick={generateDrafts} disabled={Boolean(busy)}>{busy === 'drafts' ? 'Preparing…' : 'Create low-stock drafts'}</button></div></header>
      {error && <div className="form-message form-message--error" role="alert">{error}<button type="button" onClick={() => setError('')}>×</button></div>}
      {notice && <div className="form-message form-message--success" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
      <section className="expiry-kpis"><article><span>Expired lots</span><strong>{lotSummary.expiredCount || 0}</strong><small>Still have quantity on hand</small></article><article><span>Expiring in 45 days</span><strong>{expiringSoon}</strong><small>Prioritize the nearest dates</small></article><article><span>Open purchase orders</span><strong>{orders.filter((order) => ['DRAFT', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(order.status)).length}</strong><small>Drafts and supplier orders</small></article></section>

      <section className="expiry-panel supplier-directory"><div className="expiry-panel__heading"><div><span className="eyebrow">Supplier network</span><h2>Supplier directory</h2></div><button className="primary-button" type="button" onClick={() => openSupplierForm()}>Add supplier</button></div>
        {loading ? <p className="expiry-empty">Loading supplier directory…</p> : suppliers.length ? <div className="supplier-grid">{suppliers.map((supplier) => <article className={`supplier-card${supplier.isActive ? '' : ' supplier-card--inactive'}`} key={supplier.id}><div className="supplier-card__top"><span className="supplier-avatar" aria-hidden="true">{supplier.name.slice(0, 1).toUpperCase()}</span><span className={`supplier-state${supplier.isActive ? ' is-active' : ''}`}>{supplier.isActive ? 'Active' : 'Paused'}</span></div><h3>{supplier.name}</h3><p>{supplier.contactPerson || 'No contact person'}</p><div className="supplier-contact"><span>{supplier.email || 'Email not set'}</span><span>{supplier.phone || 'Phone not set'}</span></div><div className="supplier-card__actions"><button className="text-button" type="button" onClick={() => openSupplierForm(supplier)}>Edit details</button><button className="text-button" type="button" disabled={Boolean(busy)} onClick={() => toggleSupplier(supplier)}>{supplier.isActive ? 'Pause supplier' : 'Reactivate'}</button></div></article>)}</div> : <div className="supplier-empty"><strong>No suppliers yet</strong><span>Add suppliers to connect inventory items with reorders and purchase orders.</span><button className="secondary-button" type="button" onClick={() => openSupplierForm()}>Add your first supplier</button></div>}
      </section>

      <section className="expiry-panel"><div className="expiry-panel__heading"><div><span className="eyebrow">First-expiring-first-out</span><h2>Lots needing attention</h2></div><span>{lots.length} active lots</span></div>
        {loading ? <p className="expiry-empty">Loading lot records…</p> : lots.length ? <div className="expiry-table-scroll"><table className="expiry-table"><thead><tr><th>Item & lot</th><th>Remaining</th><th>Supplier</th><th>Received</th><th>Expiry</th><th>Cost at risk</th><th /></tr></thead><tbody>{lots.map((batch) => {
          const expired = batch.expiresAt && new Date(batch.expiresAt) < new Date();
          const days = batch.expiresAt ? dayCount(batch.expiresAt) : null;
          const atRisk = Number(batch.remainingQuantity) * Number(batch.unitCost ?? batch.inventoryItem.costPerUnit ?? 0);
          return <tr key={batch.id} className={expired ? 'expiry-row--expired' : ''}><td><strong>{batch.inventoryItem.name}</strong><small>{batch.lotCode} · {batch.inventoryItem.sku}</small></td><td>{Number(batch.remainingQuantity).toLocaleString()} {batch.inventoryItem.unit}</td><td>{batch.supplier?.name || 'Opening / adjustment stock'}</td><td>{date(batch.receivedAt)}</td><td><span className={`expiry-date ${expired ? 'expiry-date--expired' : days !== null && days <= 7 ? 'expiry-date--soon' : ''}`}>{batch.expiresAt ? `${date(batch.expiresAt)}${expired ? ` · ${Math.abs(days)}d past due` : ` · ${days}d left`}` : 'No expiry recorded'}</span></td><td>{money.format(atRisk)}</td><td><button className="text-button" type="button" onClick={() => showWaste(batch)}>Record waste</button></td></tr>;
        })}</tbody></table></div> : <p className="expiry-empty">No lots with expiry dates in the selected window. Record expiry dates when receiving stock to see them here.</p>}
      </section>

      <section className="expiry-panel"><div className="expiry-panel__heading"><div><span className="eyebrow">Restock workflow</span><h2>Purchase orders</h2></div><span>Supplier contact only happens after approval.</span></div>
        {loading ? <p className="expiry-empty">Loading purchase orders…</p> : orders.length ? <div className="purchase-list">{orders.map((order) => <article className="purchase-card" key={order.id}>
          <div className="purchase-card__top"><div><span className="purchase-card__number">{order.orderNumber}</span><h3>{order.supplier.name}</h3><small>{order.supplier.email || 'Supplier email is not set'} · Created {dateTime(order.createdAt)}</small></div><span className={`purchase-status purchase-status--${order.status.toLowerCase()}`}>{statusName[order.status] || order.status}</span></div>
          <div className="purchase-lines">{order.lines.map((line) => <div key={line.id}><span><strong>{line.inventoryItem.name}</strong><small>{line.inventoryItem.sku} · {line.inventoryItem.unit}</small></span><span>{Number(line.receivedQuantity).toLocaleString()} / {Number(line.requestedQuantity).toLocaleString()} received</span><span>{line.unitCost === null ? 'Supplier quote' : `${money.format(Number(line.unitCost))} / unit`}</span></div>)}</div>
          <footer className="purchase-card__actions">{order.status === 'DRAFT' && canApprove && <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={() => sendOrder(order)}>{busy === `send-${order.id}` ? 'Sending…' : 'Approve & email supplier'}</button>}{order.status === 'APPROVED' && canApprove && <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={() => sendOrder(order)}>{busy === `send-${order.id}` ? 'Retrying…' : 'Retry supplier email'}</button>}{['SENT', 'PARTIALLY_RECEIVED'].includes(order.status) && canReceive && <button className="primary-button" type="button" onClick={() => showReceive(order)}>Record delivery</button>}{order.status === 'DRAFT' && <button className="secondary-button" type="button" disabled={Boolean(busy)} onClick={() => cancelOrder(order)}>Cancel draft</button>}{order.sentAt && <small>Sent {dateTime(order.sentAt)}</small>}</footer>
        </article>)}</div> : <p className="expiry-empty">No purchase orders yet. Create drafts from low-stock items to group them by supplier.</p>}
      </section>
    </div>

    <AnimatePresence>{supplierModal && <div className="expiry-overlay" role="presentation" onClick={() => setSupplierModal(false)}><motion.section className="expiry-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-modal-title" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} onClick={(event) => event.stopPropagation()}><header><div><span className="eyebrow">Supplier network</span><h2 id="supplier-modal-title">{editingSupplier ? 'Update supplier' : 'Add supplier'}</h2><p>Contact details are used for approved purchase orders.</p></div><button className="icon-button" type="button" aria-label="Close supplier form" onClick={() => setSupplierModal(false)}>×</button></header><form className="supplier-form" onSubmit={saveSupplier}><label>Supplier name<input required maxLength="150" value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} /></label><label>Contact person<input maxLength="150" value={supplierForm.contactPerson} onChange={(e) => setSupplierForm({ ...supplierForm, contactPerson: e.target.value })} /></label><label>Email<input type="email" maxLength="254" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} /></label><label>Phone<input type="tel" maxLength="30" value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} /></label><label className="supplier-form__wide">Address<input maxLength="500" value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} /></label><label className="supplier-form__wide">Notes<textarea maxLength="500" value={supplierForm.notes} onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })} /></label><footer><button className="secondary-button" type="button" onClick={() => setSupplierModal(false)}>Cancel</button><button className="primary-button" type="submit" disabled={Boolean(busy)}>{busy === 'supplier' ? 'Saving…' : editingSupplier ? 'Save supplier' : 'Add supplier'}</button></footer></form></motion.section></div>}
    {receiveOrder && <div className="expiry-overlay" role="presentation" onClick={() => setReceiveOrder(null)}><motion.section className="expiry-modal" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} onClick={(event) => event.stopPropagation()}><header><div><span className="eyebrow">Receive delivery</span><h2>{receiveOrder.orderNumber}</h2><p>{receiveOrder.supplier.name}</p></div><button className="icon-button" type="button" onClick={() => setReceiveOrder(null)}>×</button></header><form onSubmit={submitReceipt} className="receive-form"><div className="receive-scroll">{receiveOrder.lines.filter((line) => Number(line.receivedQuantity) < Number(line.requestedQuantity)).map((line) => {
        const value = receiveLines[line.id] || {};
        const outstanding = Number(line.requestedQuantity) - Number(line.receivedQuantity);
        return <fieldset key={line.id}><legend>{line.inventoryItem.name} · {outstanding} {line.inventoryItem.unit} outstanding</legend><label>Received quantity<input type="number" min="0" max={outstanding} step="0.001" value={value.quantity} onChange={(e) => setReceiveLines({ ...receiveLines, [line.id]: { ...value, quantity: e.target.value } })} /></label><label>Supplier lot code<input required maxLength="100" value={value.lotCode} onChange={(e) => setReceiveLines({ ...receiveLines, [line.id]: { ...value, lotCode: e.target.value } })} /></label><label>Expiry date<input type="date" value={value.expiresAt} onChange={(e) => setReceiveLines({ ...receiveLines, [line.id]: { ...value, expiresAt: e.target.value } })} /></label><label>Unit cost<input type="number" min="0" step="0.01" value={value.unitCost} onChange={(e) => setReceiveLines({ ...receiveLines, [line.id]: { ...value, unitCost: e.target.value } })} /></label></fieldset>;
      })}</div><footer><button className="secondary-button" type="button" onClick={() => setReceiveOrder(null)}>Close</button><button className="primary-button" type="submit" disabled={Boolean(busy)}>{busy === `receive-${receiveOrder.id}` ? 'Saving…' : 'Save delivery'}</button></footer></form></motion.section></div>}
    {wasteBatch && <div className="expiry-overlay" role="presentation" onClick={() => setWasteBatch(null)}><motion.section className="expiry-modal expiry-modal--narrow" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} onClick={(event) => event.stopPropagation()}><header><div><span className="eyebrow">Lot write-off</span><h2>{wasteBatch.inventoryItem.name}</h2><p>{wasteBatch.lotCode} · {wasteBatch.remainingQuantity} {wasteBatch.inventoryItem.unit} remaining</p></div><button className="icon-button" type="button" onClick={() => setWasteBatch(null)}>×</button></header><form onSubmit={submitWaste} className="waste-form"><label>Quantity to write off<input required type="number" min="0.001" max={wasteBatch.remainingQuantity} step="0.001" value={wasteForm.quantity} onChange={(e) => setWasteForm({ ...wasteForm, quantity: e.target.value })} /></label><label>Reason<select value={wasteForm.reason} onChange={(e) => setWasteForm({ ...wasteForm, reason: e.target.value })}><option>Expired stock</option><option>Damaged stock</option><option>Contamination</option><option>Quality issue</option><option>Other</option></select></label><label>Notes<textarea maxLength="400" value={wasteForm.notes} onChange={(e) => setWasteForm({ ...wasteForm, notes: e.target.value })} /></label><footer><button className="secondary-button" type="button" onClick={() => setWasteBatch(null)}>Cancel</button><button className="primary-button" type="submit" disabled={Boolean(busy)}>{busy === `waste-${wasteBatch.id}` ? 'Saving…' : 'Record waste'}</button></footer></form></motion.section></div>}</AnimatePresence>
  </motion.main></div>;
}
