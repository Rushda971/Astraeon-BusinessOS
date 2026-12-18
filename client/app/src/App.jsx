import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';

const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const InventoryPage = lazy(() => import('./pages/Inventory'));
const Employees = lazy(() => import('./pages/Employees'));
const Reports = lazy(() => import('./pages/Reports'));
const Sales = lazy(() => import('./pages/Sales'));
const Orders = lazy(() => import('./pages/Orders'));
const KitchenBoard = lazy(() => import('./pages/KitchenBoard'));
const MenuProducts = lazy(() => import('./pages/MenuProducts'));
const InventorySetup = lazy(() => import('./pages/InventorySetup'));
const InventoryPurchasing = lazy(() => import('./pages/InventoryPurchasing'));
const Customers = lazy(() => import('./pages/Customers'));
const UserManagement = lazy(() => import('./pages/UserManagement'));
const AuditLog = lazy(() => import('./pages/AuditLog.jsx'));
const Settings = lazy(() => import('./pages/Settings'));
const RecipesSafety = lazy(() => import('./pages/RecipesSafety'));
const Finance = lazy(() => import('./pages/Finance'));
const Reservations = lazy(() => import('./pages/Reservations'));

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
        <Suspense fallback={<div className="app-loading" role="status">Loading workspace…</div>}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']}>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedRoute permission="inventory:manage">
                <InventoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employees"
            element={
              <ProtectedRoute permission="employees:read">
                <Employees />
              </ProtectedRoute>
            }
          />
          <Route path="/customers" element={<ProtectedRoute permission="customers:read"><Customers /></ProtectedRoute>} />
          <Route
            path="/reports"
            element={
              <ProtectedRoute permissionsAny={['reports:read', 'reports:sales:read', 'reports:inventory:read']}>
                <Reports />
              </ProtectedRoute>
            }
          />
          <Route path="/sales" element={<ProtectedRoute permission="sales:read"><Sales /></ProtectedRoute>} />
          <Route path="/orders" element={<ProtectedRoute permission="orders:read"><Orders /></ProtectedRoute>} />
          <Route path="/kitchen" element={<ProtectedRoute permission="orders:prepare"><KitchenBoard /></ProtectedRoute>} />
          <Route path="/inventory-setup" element={<ProtectedRoute permission="inventory:manage"><InventorySetup /></ProtectedRoute>} />
          <Route path="/purchasing" element={<ProtectedRoute permission="inventory:manage"><InventoryPurchasing /></ProtectedRoute>} />
          <Route path="/finance" element={<ProtectedRoute permission="finance:read"><Finance /></ProtectedRoute>} />
          <Route path="/reservations" element={<ProtectedRoute permission="dining:read"><Reservations /></ProtectedRoute>} />
          <Route path="/menu" element={<ProtectedRoute permission="menu:read"><MenuProducts /></ProtectedRoute>} />
          <Route path="/recipes-safety" element={<ProtectedRoute permissionsAny={['recipes:read', 'food-safety:read']}><RecipesSafety /></ProtectedRoute>} />
          <Route path="/users" element={<ProtectedRoute permission="users:manage"><UserManagement /></ProtectedRoute>} />
          <Route path="/audit" element={<ProtectedRoute permission="audit:read"><AuditLog /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute allowedRoles={['OWNER']}><Settings /></ProtectedRoute>} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        </Suspense>
        </AuthProvider>
      </HashRouter>
    </MotionConfig>
  );
}
