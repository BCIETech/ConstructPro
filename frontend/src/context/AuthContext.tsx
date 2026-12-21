import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, setActiveUserId } from '../controllers/apiClient';
import type { AppUser, NavCounts, UserRole } from '../models/salesPhase1';

export interface RoleMeta {
  home: string;
  color: string;
  info: string;
  allowedPrefixes: string[];
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  Owner: {
    home: '/dashboard',
    color: '#7c3aed',
    info: 'Sees everything',
    allowedPrefixes: [
      '/dashboard',
      '/target',
      '/customers',
      '/quotations',
      '/orders',
      '/production',
      '/deliveries',
      '/invoices',
      '/payments',
      '/settings',
    ],
  },
  'Sales Manager': {
    home: '/dashboard',
    color: '#0e7ac4',
    info: 'Whole sales team – no payment entry or settings',
    allowedPrefixes: [
      '/dashboard',
      '/target',
      '/customers',
      '/quotations',
      '/orders',
      '/production',
      '/invoices',
    ],
  },
  Sales: {
    home: '/dashboard',
    color: '#16a34a',
    info: 'Own customers, quotes and orders only',
    allowedPrefixes: [
      '/dashboard',
      '/target',
      '/customers',
      '/quotations',
      '/orders',
      '/production',
      '/invoices',
    ],
  },
  Accountant: {
    home: '/dashboard',
    color: '#d97706',
    info: 'Invoices and payments – no quotations or production',
    allowedPrefixes: [
      '/dashboard',
      '/invoices',
      '/payments',
      '/customers',
      '/orders',
      '/settings/payment-terms',
    ],
  },
  Production: {
    home: '/production',
    color: '#dc2626',
    info: 'Workshop status & delivery only – no prices',
    allowedPrefixes: ['/production', '/deliveries'],
  },
};

const PERM_MAP: Record<string, UserRole[]> = {
  manage_quotes: ['Owner', 'Sales Manager', 'Sales'],
  manage_customers: ['Owner', 'Sales Manager', 'Sales'],
  manage_production: ['Owner', 'Production'],
  manage_deliveries: ['Owner', 'Production'],
  record_payment: ['Owner', 'Accountant'],
  send_reminder: ['Owner', 'Sales Manager', 'Sales', 'Accountant'],
  export_invoices: ['Owner', 'Sales Manager', 'Accountant'],
  manage_settings: ['Owner'],
  manage_quotas: ['Owner'],
  view_prices: ['Owner', 'Sales Manager', 'Sales', 'Accountant'],
};

interface AuthContextValue {
  users: AppUser[];
  currentUser: AppUser | null;
  role: UserRole;
  roleMeta: RoleMeta;
  navCounts: NavCounts;
  switchUser: (username: string) => void;
  refreshNavCounts: () => Promise<void>;
  can: (permission: string) => boolean;
  canAccessPath: (path: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STORAGE_KEY = 'wattana_active_user';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [activeUsername, setActiveUsername] = useState<string>(
    () => localStorage.getItem(STORAGE_KEY) || 'owner'
  );
  const [navCounts, setNavCounts] = useState<NavCounts>({
    quotes: 0,
    production: 0,
    deliveries: 0,
    invoices: 0,
  });

  // Synchronously set API header before child effects fire
  setActiveUserId(activeUsername);

  const refreshNavCounts = useCallback(async () => {
    try {
      const counts = await api.get<NavCounts>('/sales-dashboard/nav-counts');
      setNavCounts(counts);
    } catch {
      // Ignore transient nav badge error
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    api
      .get<AppUser[]>('/users/')
      .then(list => {
        if (!mounted) return;
        setUsers(list);
        if (list.length > 0 && !list.some(u => u.username === activeUsername)) {
          const fallback = list[0].username;
          setActiveUsername(fallback);
          setActiveUserId(fallback);
          localStorage.setItem(STORAGE_KEY, fallback);
        }
      })
      .catch(() => {
        // Handled gracefully
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setActiveUserId(activeUsername);
    refreshNavCounts();
  }, [activeUsername, refreshNavCounts]);

  const currentUser = users.find(u => u.username === activeUsername) || users[0] || null;
  const role: UserRole = (currentUser?.role as UserRole) || 'Owner';
  const roleMeta = ROLE_META[role] || ROLE_META.Owner;

  const switchUser = useCallback((username: string) => {
    setActiveUserId(username);
    localStorage.setItem(STORAGE_KEY, username);
    setActiveUsername(username);
  }, []);

  const can = useCallback(
    (permission: string) => {
      const allowed = PERM_MAP[permission] || [];
      return allowed.includes(role);
    },
    [role]
  );

  const canAccessPath = useCallback(
    (path: string) => {
      return roleMeta.allowedPrefixes.some(prefix => path === prefix || path.startsWith(prefix + '/'));
    },
    [roleMeta]
  );

  return (
    <AuthContext.Provider
      value={{
        users,
        currentUser,
        role,
        roleMeta,
        navCounts,
        switchUser,
        refreshNavCounts,
        can,
        canAccessPath,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
