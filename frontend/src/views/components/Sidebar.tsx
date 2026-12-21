import React from 'react';
import { Link } from '@tanstack/react-router';
import {
  LayoutDashboard,
  BarChart3,
  Users,
  FileText,
  ShoppingBag,
  Package,
  Truck,
  Receipt,
  CreditCard,
  Settings,
  Building2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../models/salesPhase1';

interface SidebarProps {
  currentPath: string;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badgeKey?: 'quotes' | 'production' | 'deliveries' | 'invoices';
  badgeRed?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

function getNavGroups(role: UserRole): NavGroup[] {
  if (role === 'Owner') {
    return [
      {
        label: 'Overview',
        items: [
          { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="erp-nav-item-icon" /> },
          { to: '/target', label: 'Target & Quota', icon: <BarChart3 className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Sales',
        items: [
          { to: '/customers', label: 'Customers', icon: <Users className="erp-nav-item-icon" /> },
          { to: '/quotations', label: 'Quotations', icon: <FileText className="erp-nav-item-icon" />, badgeKey: 'quotes' },
          { to: '/orders', label: 'Sales Orders', icon: <ShoppingBag className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Production & Delivery',
        items: [
          { to: '/production', label: 'Production Status', icon: <Package className="erp-nav-item-icon" />, badgeKey: 'production' },
          { to: '/deliveries', label: 'Delivery Notes', icon: <Truck className="erp-nav-item-icon" />, badgeKey: 'deliveries' },
        ],
      },
      {
        label: 'Billing',
        items: [
          { to: '/invoices', label: 'Invoices', icon: <Receipt className="erp-nav-item-icon" />, badgeKey: 'invoices', badgeRed: true },
          { to: '/payments', label: 'Payments & Receipts', icon: <CreditCard className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Settings',
        items: [
          { to: '/settings/payment-terms', label: 'Payment Terms', icon: <Settings className="erp-nav-item-icon" /> },
          { to: '/settings/company-profile', label: 'Company Profile', icon: <Building2 className="erp-nav-item-icon" /> },
        ],
      },
    ];
  }

  if (role === 'Sales Manager') {
    return [
      {
        label: 'Overview',
        items: [
          { to: '/dashboard', label: 'Team Dashboard', icon: <LayoutDashboard className="erp-nav-item-icon" /> },
          { to: '/target', label: 'Target & Quota', icon: <BarChart3 className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Sales',
        items: [
          { to: '/customers', label: 'Customers', icon: <Users className="erp-nav-item-icon" /> },
          { to: '/quotations', label: 'Quotations', icon: <FileText className="erp-nav-item-icon" />, badgeKey: 'quotes' },
          { to: '/orders', label: 'Sales Orders', icon: <ShoppingBag className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Follow-up',
        items: [
          { to: '/production', label: 'Production Status', icon: <Package className="erp-nav-item-icon" />, badgeKey: 'production' },
          { to: '/invoices', label: 'Invoices', icon: <Receipt className="erp-nav-item-icon" />, badgeKey: 'invoices', badgeRed: true },
        ],
      },
    ];
  }

  if (role === 'Sales') {
    return [
      {
        label: 'My Work',
        items: [
          { to: '/dashboard', label: 'My Day', icon: <LayoutDashboard className="erp-nav-item-icon" /> },
          { to: '/target', label: 'My Target', icon: <BarChart3 className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Sales',
        items: [
          { to: '/customers', label: 'My Customers', icon: <Users className="erp-nav-item-icon" /> },
          { to: '/quotations', label: 'My Quotations', icon: <FileText className="erp-nav-item-icon" />, badgeKey: 'quotes' },
          { to: '/orders', label: 'My Sales Orders', icon: <ShoppingBag className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Follow-up',
        items: [
          { to: '/production', label: 'My Orders Status', icon: <Package className="erp-nav-item-icon" />, badgeKey: 'production' },
          { to: '/invoices', label: 'My Customers Invoices', icon: <Receipt className="erp-nav-item-icon" />, badgeKey: 'invoices', badgeRed: true },
        ],
      },
    ];
  }

  if (role === 'Accountant') {
    return [
      {
        label: 'Overview',
        items: [
          { to: '/dashboard', label: 'Collection', icon: <LayoutDashboard className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Billing',
        items: [
          { to: '/invoices', label: 'Invoices', icon: <Receipt className="erp-nav-item-icon" />, badgeKey: 'invoices', badgeRed: true },
          { to: '/payments', label: 'Payments & Receipts', icon: <CreditCard className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Reference',
        items: [
          { to: '/customers', label: 'Customers', icon: <Users className="erp-nav-item-icon" /> },
          { to: '/orders', label: 'Sales Orders', icon: <ShoppingBag className="erp-nav-item-icon" /> },
          { to: '/settings/payment-terms', label: 'Payment Terms', icon: <Settings className="erp-nav-item-icon" /> },
        ],
      },
    ];
  }

  // Production
  return [
    {
      label: 'Workshop',
      items: [
        { to: '/production', label: 'Production Board', icon: <Package className="erp-nav-item-icon" />, badgeKey: 'production' },
        { to: '/deliveries', label: 'Delivery Notes', icon: <Truck className="erp-nav-item-icon" />, badgeKey: 'deliveries' },
      ],
    },
  ];
}

export const Sidebar: React.FC<SidebarProps> = ({ currentPath }) => {
  const { currentUser, role, roleMeta, navCounts } = useAuth();
  const groups = getNavGroups(role);

  return (
    <aside className="erp-sidebar">
      <div className="erp-brand-header">
        <div className="erp-brand-logo" style={{ backgroundColor: roleMeta.color }}>
          <Building2 size={16} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="erp-brand-title" style={{ lineHeight: 1.2 }}>
            Depo Wattana
          </div>
          <div
            className="erp-nav-text"
            style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {currentUser ? `${currentUser.full_name} · ${role}` : 'Sales App · Phase 1'}
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', paddingBottom: '16px' }}>
        {groups.map(group => (
          <React.Fragment key={group.label}>
            <div className="erp-nav-section-label" style={{ padding: '12px 16px 4px', margin: 0 }}>
              {group.label}
            </div>
            <ul className="erp-nav-list" style={{ flex: 'none', overflowY: 'visible' }}>
              {group.items.map(item => {
                const isActive =
                  currentPath === item.to ||
                  (item.to !== '/dashboard' && currentPath.startsWith(item.to + '/'));
                const count = item.badgeKey ? navCounts[item.badgeKey] : 0;
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className={`erp-nav-item ${isActive ? 'active' : ''}`}
                      style={{ textDecoration: 'none' }}
                    >
                      {item.icon}
                      <span className="erp-nav-text" style={{ flex: 1 }}>
                        {item.label}
                      </span>
                      {count > 0 && (
                        <span
                          className="erp-nav-text"
                          style={{
                            marginLeft: 'auto',
                            backgroundColor: item.badgeRed ? '#b91c1c' : '#334155',
                            color: '#ffffff',
                            borderRadius: '10px',
                            fontSize: '11px',
                            padding: '1px 7px',
                            fontWeight: 600,
                          }}
                        >
                          {count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </React.Fragment>
        ))}
      </div>
    </aside>
  );
};
