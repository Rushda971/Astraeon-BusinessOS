import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const roleHome = { OWNER: '/dashboard', MANAGER: '/dashboard', HEAD_CHEF: '/kitchen', CHEF: '/kitchen', CASHIER: '/sales', INVENTORY_MANAGER: '/inventory', ACCOUNTANT: '/sales', STAFF: '/orders' };

export default function ProtectedRoute({ children, permission, permissionsAny = [], allowedRoles }) {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <p className="loading-state">Checking your session...</p>;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  const permissionAllowed = permission ? user?.permissions?.includes(permission) : permissionsAny.length ? permissionsAny.some((item) => user?.permissions?.includes(item)) : true;
  const allowed = permissionAllowed
    && (!allowedRoles || allowedRoles.includes(user?.role));
  return allowed ? children : <Navigate to={roleHome[user?.role] || '/login'} replace />;
}
