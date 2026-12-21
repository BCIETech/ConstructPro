import React from 'react';
import { ChevronRight, Building2 } from 'lucide-react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useAuth, ROLE_META } from '../../context/AuthContext';
import type { UserRole } from '../../models/salesPhase1';

interface HeaderProps {
  currentPath: string;
  onRefresh?: () => void;
  isLoading?: boolean;
}

function getBreadcrumb(path: string, role: UserRole): { parent?: { label: string; to: string }; title: string } {
  if (path.startsWith('/target')) return { title: role === 'Sales' ? 'My Target' : 'Target & Quota' };
  if (path.startsWith('/customers/')) return { parent: { label: 'Customers', to: '/customers' }, title: 'Customer Profile' };
  if (path.startsWith('/customers')) return { title: role === 'Sales' ? 'My Customers' : 'Customers' };
  if (path === '/quotations/new') return { parent: { label: 'Quotations', to: '/quotations' }, title: 'New Quotation' };
  if (/^\/quotations\/\d+\/edit/.test(path)) return { parent: { label: 'Quotations', to: '/quotations' }, title: 'Edit Quotation' };
  if (path.startsWith('/quotations/')) return { parent: { label: 'Quotations', to: '/quotations' }, title: 'Quotation' };
  if (path.startsWith('/quotations')) return { title: role === 'Sales' ? 'My Quotations' : 'Quotations' };
  if (path.startsWith('/orders/')) return { parent: { label: 'Sales Orders', to: '/orders' }, title: 'Sales Order' };
  if (path.startsWith('/orders')) return { title: role === 'Sales' ? 'My Sales Orders' : 'Sales Orders' };
  if (path.startsWith('/production')) return { title: role === 'Production' ? 'Production Board' : 'Production Status' };
  if (path.startsWith('/deliveries/')) return { parent: { label: 'Delivery Notes', to: '/deliveries' }, title: 'Delivery Note' };
  if (path.startsWith('/deliveries')) return { title: 'Delivery Notes' };
  if (path.startsWith('/invoices/')) return { parent: { label: 'Invoices', to: '/invoices' }, title: 'Invoice' };
  if (path.startsWith('/invoices')) return { title: role === 'Sales' ? 'My Customers Invoices' : 'Invoices' };
  if (path.startsWith('/payments')) return { title: 'Payments & Receipts' };
  if (path.startsWith('/settings/payment-terms')) return { title: 'Payment Terms' };
  if (path.startsWith('/settings/company-profile')) return { title: 'Company Profile' };
  if (role === 'Sales') return { title: 'My Day' };
  if (role === 'Sales Manager') return { title: 'Team Dashboard' };
  if (role === 'Accountant') return { title: 'Collection' };
  return { title: 'Dashboard' };
}

export const Header: React.FC<HeaderProps> = ({ currentPath }) => {
  const { users, currentUser, role, roleMeta, switchUser } = useAuth();
  const navigate = useNavigate();
  const crumb = getBreadcrumb(currentPath, role);

  const handleUserChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextUsername = e.target.value;
    const nextUser = users.find(u => u.username === nextUsername);
    switchUser(nextUsername);
    if (nextUser) {
      const nextMeta = ROLE_META[nextUser.role as UserRole] || ROLE_META.Owner;
      navigate({ to: nextMeta.home });
    }
  };

  return (
    <header className="erp-header">
      <div className="erp-header-left">
        <div className="erp-breadcrumb">
          <Link
            to={roleMeta.home}
            style={{
              textDecoration: 'none',
              color: 'inherit',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '15px',
            }}
          >
            <span
              style={{
                width: '22px',
                height: '22px',
                backgroundColor: roleMeta.color,
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '5px',
                flexShrink: 0,
              }}
            >
              <Building2 size={13} />
            </span>
            <span className="erp-brand-header-name" style={{ fontWeight: 600 }}>
              Depo Wattana
            </span>
          </Link>
          <ChevronRight size={14} style={{ color: 'var(--erp-text-light)' }} />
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
        <span
          className="erp-badge"
          title={roleMeta.info}
          style={{
            backgroundColor: `${roleMeta.color}18`,
            color: roleMeta.color,
            borderColor: `${roleMeta.color}40`,
            fontSize: '12px',
            fontWeight: 600,
          }}
        >
          {role} · {roleMeta.info}
        </span>

        <select
          aria-label="Switch active role account"
          value={currentUser?.username || 'owner'}
          onChange={handleUserChange}
          className="erp-input"
          style={{ width: 'auto', minWidth: '175px', height: '34px', padding: '4px 10px', fontSize: '13px' }}
        >
          {users.map(u => (
            <option key={u.username} value={u.username}>
              {u.full_name} – {u.role}
            </option>
          ))}
        </select>
      </div>
    </header>
  );
};
