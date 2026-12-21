import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../models/salesPhase1';

import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from './NotificationBell';
interface HeaderProps {
  currentPath: string;
  onRefresh?: () => void;
  isLoading?: boolean;
}

function getBreadcrumb(path: string, role: UserRole): { parent?: { label: string; to: string }; title: string } {
  if (path.startsWith('/target')) return { title: role === 'Sales' ? 'Target' : 'Target & Quota' };
  if (path.startsWith('/customers/')) return { parent: { label: 'Customers', to: '/customers' }, title: 'Customer Profile' };
  if (path.startsWith('/customers')) return { title: 'Customers' };
  if (path.startsWith('/quotations/')) return { parent: { label: 'Quotations', to: '/quotations' }, title: 'Quotation' };
  if (path.startsWith('/quotations')) return { title: 'Quotations' };
  if (path.startsWith('/orders/')) return { parent: { label: 'Orders', to: '/orders' }, title: 'Order' };
  if (path.startsWith('/orders')) return { title: 'Orders' };
  if (path.startsWith('/production')) return { title: role === 'Project Manager' ? 'Production Board' : 'Production Status' };
  if (path.startsWith('/deliveries/')) return { parent: { label: 'Delivery Notes', to: '/deliveries' }, title: 'Delivery Note' };
  if (path.startsWith('/deliveries')) return { title: 'Delivery Notes' };
  if (path.startsWith('/invoices/')) return { parent: { label: 'Invoices', to: '/invoices' }, title: 'Invoice' };
  if (path.startsWith('/invoices')) return { title: role === 'Sales' ? 'Customer Invoices' : 'Invoices' };
  if (path.startsWith('/payments')) return { title: 'Receipts' };
  if (path.startsWith('/settings/payment-terms')) return { title: 'Payment Terms' };
  if (path.startsWith('/settings/company-profile')) return { title: 'Company Profile' };
  if (role === 'Sales') return { title: 'Report' };
  return { title: 'Dashboard' };
}

export const Header: React.FC<HeaderProps> = ({ currentPath }) => {
  const { role } = useAuth();
  const crumb = getBreadcrumb(currentPath, role);

  return (
    <header className="erp-header">
      <div className="erp-header-left">
        <div className="erp-breadcrumb">
          {crumb.parent && (
            <>
              <Link to={crumb.parent.to} style={{ textDecoration: 'none', color: 'var(--erp-text-muted)', fontSize: '14px' }}>
                {crumb.parent.label}
              </Link>
              <ChevronRight size={14} style={{ color: 'var(--erp-text-light)' }} />
            </>
          )}
          <span className="erp-breadcrumb-active">{crumb.title}</span>
        </div>
      </div>

      <div className="erp-header-right" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        {role !== 'Project Manager' && <GlobalSearch />}

        <NotificationBell />
      </div>
    </header>
  );
};
