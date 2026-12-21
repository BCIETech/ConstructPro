import React, { useState } from 'react';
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
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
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

  // Project Manager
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
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const initials = (currentUser?.full_name || role)
    .split(' ')
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="flex w-[260px] shrink-0 flex-col bg-[#0b4a2e] text-white max-md:w-[68px]">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 pt-6 pb-5 max-md:justify-center max-md:px-0">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-[#22c55e] text-white">
          <Building2 size={22} />
        </div>
        <div className="min-w-0 max-md:hidden">
          <div className="truncate text-[19px] leading-tight font-bold">Depo Wattana</div>
          <div className="truncate text-[12px] text-white/60">Build Better Together</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {groups.map(group => {
          const isClosed = !!closed[group.label];
          return (
            <React.Fragment key={group.label}>
              <button
                type="button"
                aria-expanded={!isClosed}
                onClick={() => setClosed(c => ({ ...c, [group.label]: !c[group.label] }))}
                className="mt-2 flex shrink-0 cursor-pointer items-center justify-between rounded-lg border-0 bg-transparent px-4 py-1.5 text-[11px] font-semibold tracking-wider text-white/45 uppercase hover:text-white/80 max-md:hidden"
              >
                {group.label}
                <ChevronDown size={14} className={cn('transition-transform', isClosed && '-rotate-90')} />
              </button>
              {!isClosed &&
                group.items.map(item => {
                  const isActive =
                    currentPath === item.to ||
                    (item.to !== '/dashboard' && currentPath.startsWith(item.to + '/'));
                  const count = item.badgeKey ? navCounts[item.badgeKey] : 0;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      title={item.label}
                      className={cn(
                        'flex h-10 shrink-0 items-center gap-3 rounded-[14px] px-4 text-[14.5px] font-medium no-underline transition-colors max-md:justify-center max-md:px-0',
                        isActive
                          ? 'bg-[#1f8a4c] font-semibold text-white'
                          : 'text-white/80 hover:bg-white/10 hover:text-white'
                      )}
                    >
                      <span className="flex size-5 shrink-0 items-center justify-center [&_svg]:size-5">{item.icon}</span>
                      <span className="flex-1 truncate max-md:hidden">{item.label}</span>
                      {count > 0 && (
                        <Badge variant={item.badgeRed ? 'rose' : 'emerald'} className="max-md:hidden">
                          {count}
                        </Badge>
                      )}
                    </Link>
                  );
                })}
            </React.Fragment>
          );
        })}
      </nav>

      {/* Signed-in user */}
      <div className="m-3 flex items-center gap-3 rounded-[14px] bg-white/10 p-3 max-md:justify-center max-md:p-2">
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white"
          style={{ backgroundColor: roleMeta.color }}
        >
          {initials}
        </div>
        <div className="min-w-0 max-md:hidden">
          <div className="truncate text-[14px] font-semibold">{currentUser?.full_name || 'Guest'}</div>
          <div className="truncate text-[12px] text-white/60">{role}</div>
        </div>
      </div>
    </aside>
  );
};
