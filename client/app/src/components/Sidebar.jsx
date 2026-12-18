import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import BrandMark from './BrandMark';
import { useAuth } from '../context/AuthContext';
import { inventoryApi } from '../services/inventoryApi';
import { ordersApi } from '../services/ordersApi';
import { getDashboardNotifications } from '../utils/dashboardNotifications';

const roleHome = { OWNER: '/dashboard', MANAGER: '/dashboard', HEAD_CHEF: '/kitchen', CHEF: '/kitchen', CASHIER: '/sales', INVENTORY_MANAGER: '/inventory', ACCOUNTANT: '/finance', STAFF: '/orders' };
const groups = [
  { label: 'Workspace', items: [
    { label: 'Overview', path: '/dashboard', icon: 'overview', roles: ['OWNER', 'MANAGER'] },
    { label: 'Sales', path: '/sales', icon: 'sales', permission: 'sales:read' },
    { label: 'Orders', path: '/orders', icon: 'orders', permission: 'orders:read' },
    { label: 'Menu & products', path: '/menu', icon: 'menu', permission: 'menu:read' },
    { label: 'Employees', path: '/employees', icon: 'employees', permission: 'employees:read' },
    { label: 'Inventory', path: '/inventory', icon: 'inventory', permission: 'inventory:manage' },
  ] },
  { label: 'Operations', items: [
    { label: 'Reservations & tables', path: '/reservations', icon: 'customers', permission: 'dining:read' },
    { label: 'Kitchen board', path: '/kitchen', icon: 'orders', permission: 'orders:prepare', roles: ['OWNER', 'MANAGER', 'HEAD_CHEF', 'CHEF'] },
    { label: 'Recipes & food safety', path: '/recipes-safety', icon: 'menu', permissionsAny: ['recipes:read', 'food-safety:read'] },
    { label: 'Inventory setup', path: '/inventory-setup', icon: 'settings', permission: 'inventory:manage' },
    { label: 'Expiry & purchasing', path: '/purchasing', icon: 'inventory', permission: 'inventory:manage' },
  ] },
  { label: 'Management', items: [
    { label: 'Customers', path: '/customers', icon: 'customers', permission: 'customers:read' },
    { label: 'Finance', path: '/finance', icon: 'reports', permission: 'finance:read' },
    { label: 'Reports', path: '/reports', icon: 'reports', permissionsAny: ['reports:read', 'reports:sales:read', 'reports:inventory:read'] },
    { label: 'User access', path: '/users', icon: 'employees', permission: 'users:manage' },
    { label: 'Audit log', path: '/audit', icon: 'reports', permission: 'audit:read' },
    { label: 'Settings', path: '/settings', icon: 'settings', permission: 'settings:manage' },
  ] },
];

const iconPaths = {
  overview: <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></>,
  sales: <><path d="M3 3v18h18"/><path d="m7 14 4-4 4 3 6-7"/><path d="M16 6h5v5"/></>,
  orders: <><path d="M6 3h12l3 4v14H3V7l3-4Z"/><path d="M3 7h18M8 12h8M8 16h5"/></>,
  inventory: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 8 9 5 9-5M3 8v9l9 5 9-5V8M12 13v9"/></>,
  menu: <><path d="M4 3v7M8 3v7M4 7h4M6 10v11M15 3v18M15 3c4 2 5 6 0 8"/></>,
  customers: <><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M16 4a4 4 0 0 1 0 8M18 15a5 5 0 0 1 4 5v1"/></>,
  employees: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2M9 8h.01M15 8h.01"/></>,
  reports: <><path d="M4 19V5M4 19h17"/><path d="M8 15v-4M13 15V7M18 15V9"/></>,
  settings: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></>,
};

export default function Sidebar() {
  const location = useLocation();
  const { user } = useAuth();
  const role = user?.role || 'STAFF';
  const permissions = user?.permissions || [];
  const permissionKey = permissions.join('|');
  const visibleGroups = groups.map((group) => ({ ...group, items: group.items.filter((item) => (!item.permission || permissions.includes(item.permission)) && (!item.permissionsAny || item.permissionsAny.some((permission) => permissions.includes(permission))) && (!item.roles || item.roles.includes(role))) })).filter((group) => group.items.length);
  const [workspaceUpdates, setWorkspaceUpdates] = useState({ items: [], updatedAt: null, failed: false });
  const [workspaceAlertIndex, setWorkspaceAlertIndex] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [workspacePalette, setWorkspacePalette] = useState(() => localStorage.getItem('astraeon-workspace-palette') === 'cream' ? 'cream' : 'burgundy');
  const lastTouchAt = useRef(0);
  const ignoreTouchDoubleClick = useRef(false);
  const activeWorkspaceAlert = workspaceUpdates.items.length ? workspaceUpdates.items[workspaceAlertIndex % workspaceUpdates.items.length] : null;
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('astraeon-theme');
    return ['burgundy', 'tomato', 'dark'].includes(saved) ? saved : 'burgundy';
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('astraeon-theme', theme);
  }, [theme]);
  useEffect(() => { localStorage.setItem('astraeon-workspace-palette', workspacePalette); }, [workspacePalette]);

  useEffect(() => {
    // Dashboard already owns these two data requests; avoid fetching the same
    // notifications a second time on initial load and every focus refresh.
    if (location.pathname === '/dashboard') return undefined;
    let active = true;
    const refreshWorkspaceUpdates = async () => {
      const requests = [];
      if (permissions.includes('inventory:manage')) requests.push(inventoryApi.getLowStock().then((response) => ({ type: 'stock', items: response.data?.items || [] })));
      if (permissions.includes('orders:read')) requests.push(ordersApi.getOrders({ page: 1, limit: 20 }).then((response) => ({ type: 'orders', items: response.data?.orders || [] })));
      const results = await Promise.allSettled(requests);
      if (!active) return;
      const failed = results.some((result) => result.status === 'rejected');
      const values = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
      const stock = values.find((result) => result.type === 'stock')?.items || [];
      const orders = values.find((result) => result.type === 'orders')?.items || [];
      setWorkspaceUpdates({ items: getDashboardNotifications(stock, orders), updatedAt: new Date(), failed });
    };
    refreshWorkspaceUpdates();
    const timer = window.setInterval(refreshWorkspaceUpdates, 60_000);
    window.addEventListener('focus', refreshWorkspaceUpdates);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshWorkspaceUpdates);
    };
  }, [user?.id, permissionKey, location.pathname]);

  useEffect(() => {
    setWorkspaceAlertIndex(0);
    if (workspaceUpdates.items.length < 2) return undefined;
    const timer = window.setInterval(() => setWorkspaceAlertIndex((index) => (index + 1) % workspaceUpdates.items.length), 4500);
    return () => window.clearInterval(timer);
  }, [workspaceUpdates.items.length]);

  useEffect(() => { setMobileNavOpen(false); }, [location.pathname]);

  const switchWorkspacePalette = () => setWorkspacePalette((current) => {
    return current === 'burgundy' ? 'cream' : 'burgundy';
  });
  const handleWorkspaceTouch = (event) => {
    const now = Date.now();
    if (now - lastTouchAt.current < 340) {
      event.preventDefault();
      ignoreTouchDoubleClick.current = true;
      switchWorkspacePalette();
      window.setTimeout(() => { ignoreTouchDoubleClick.current = false; }, 450);
      lastTouchAt.current = 0;
      return;
    }
    lastTouchAt.current = now;
  };

  return (
    <motion.aside
      className={`sidebar${mobileNavOpen ? ' sidebar--mobile-open' : ''}`}
      initial={{ opacity: 0, x: -18 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
    >
      <Link className="sidebar__brand" to={roleHome[role] || '/orders'} aria-label="Astraeon workspace">
        <BrandMark className="brand-mark" />
        <span><span className="brand-mark__label">Astraeon</span><small>Restaurant ERP</small></span>
      </Link>
      <button className="sidebar__mobile-toggle" type="button" aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={mobileNavOpen ? 'm6 6 12 12M18 6 6 18' : 'M4 6h16M4 12h16M4 18h16'} /></svg></button>

      <nav className="sidebar__nav" aria-label="Sidebar navigation">
        {visibleGroups.map((group) => <div className="nav-group" key={group.label}>
          <span className="nav-group__label">{group.label}</span>
          {group.items.map(({ label, path, icon }) => {
            const active = location.pathname === path;
            return <Link key={label} to={path} aria-current={active ? 'page' : undefined} className={`nav-item ${active ? 'nav-item--active' : ''}`}><span className="nav-item__icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false">{iconPaths[icon]}</svg></span>{label}</Link>;
          })}
        </div>)}
      </nav>

      <label className="theme-picker"><span>Appearance</span><select aria-label="Choose colour theme" value={theme} onChange={(event) => setTheme(event.target.value)}><option value="burgundy">Burgundy & cream</option><option value="tomato">Tomato & green</option><option value="dark">Dark mode</option></select></label>

      <section className={`sidebar__footer sidebar__footer--${workspacePalette}`} aria-label="Restaurant alerts" title="Double-click or double-tap to change this card's color" onDoubleClick={() => { if (ignoreTouchDoubleClick.current) { ignoreTouchDoubleClick.current = false; return; } switchWorkspacePalette(); }} onTouchEnd={handleWorkspaceTouch}>
        <div className="sidebar__footer-heading"><span className="sidebar__footer-label">Restaurant alerts</span><span className={`sidebar__live${workspaceUpdates.failed ? ' sidebar__live--error' : ' live-badge'}`}>{workspaceUpdates.failed ? 'Offline' : 'Live'}</span></div>
        {activeWorkspaceAlert ? <Link className={`sidebar__update sidebar__update--${activeWorkspaceAlert.tone}`} to={activeWorkspaceAlert.href} aria-label={`${activeWorkspaceAlert.title}. ${activeWorkspaceAlert.detail}`}><span className="sidebar__update-count">{workspaceUpdates.items.length > 9 ? '9+' : workspaceUpdates.items.length}</span><AnimatePresence mode="wait" initial={false}><motion.span className="sidebar__update-copy" key={activeWorkspaceAlert.id} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: .2 }}><b>{activeWorkspaceAlert.title}</b><small>{activeWorkspaceAlert.detail}</small></motion.span></AnimatePresence><span className="sidebar__update-arrow" aria-hidden="true">›</span>{workspaceUpdates.items.length > 1 && <span className="sidebar__carousel-position" aria-label={`Alert ${workspaceAlertIndex + 1} of ${workspaceUpdates.items.length}`}>{workspaceAlertIndex + 1}/{workspaceUpdates.items.length}</span>}</Link> : <div className="sidebar__update sidebar__update--clear" aria-label={workspaceUpdates.failed ? 'Offline. Alerts could not refresh.' : 'All clear. No active alerts.'}><span className="sidebar__update-check" aria-hidden="true">{workspaceUpdates.failed ? '!' : '✓'}</span><span className="sidebar__update-copy"><b>{workspaceUpdates.failed ? 'Alerts unavailable' : 'All clear'}</b></span></div>}
        <small className="sidebar__sync">{workspaceUpdates.updatedAt ? `Updated ${workspaceUpdates.updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Checking for alerts…'}</small>
      </section>
    </motion.aside>
  );
}
