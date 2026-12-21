import React, { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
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
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useAuth, ROLE_META } from '../../context/AuthContext';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
  badgeKey?: 'quotes' | 'production' | 'deliveries' | 'invoices' | 'billing';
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
          { to: '/orders', label: 'Orders', icon: <ShoppingBag className="erp-nav-item-icon" />, badgeKey: 'billing', badgeRed: true },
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
          { to: '/payments', label: 'Receipts', icon: <CreditCard className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Settings',
        items: [
          { to: '/settings/payment-terms', label: 'Payment Terms', icon: <Settings className="erp-nav-item-icon" /> },
        ],
      },
    ];
  }

  if (role === 'Sales') {
    return [
      {
        label: 'Work',
        items: [
          { to: '/dashboard', label: 'Report', icon: <LayoutDashboard className="erp-nav-item-icon" /> },
          { to: '/target', label: 'Target', icon: <BarChart3 className="erp-nav-item-icon" /> },
        ],
      },
      {
        label: 'Sales',
        items: [
          { to: '/customers', label: 'Customers', icon: <Users className="erp-nav-item-icon" /> },
          { to: '/quotations', label: 'Quotations', icon: <FileText className="erp-nav-item-icon" />, badgeKey: 'quotes' },
          { to: '/orders', label: 'Orders', icon: <ShoppingBag className="erp-nav-item-icon" />, badgeKey: 'billing', badgeRed: true },
          { to: '/production', label: 'Production Status', icon: <Package className="erp-nav-item-icon" />, badgeKey: 'production' },
        ],
      },
      {
        label: 'Billing',
        items: [
          { to: '/invoices', label: 'Customer Invoices', icon: <Receipt className="erp-nav-item-icon" />, badgeKey: 'invoices', badgeRed: true },
          { to: '/payments', label: 'Receipts', icon: <CreditCard className="erp-nav-item-icon" /> },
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
  const { currentUser, users, switchUser, role, roleMeta, navCounts } = useAuth();
  const navigate = useNavigate();
  const [switchOpen, setSwitchOpen] = useState(false);
  const handleSwitch = (username: string, nextRole: UserRole) => {
    setSwitchOpen(false);
    switchUser(username);
    navigate({ to: (ROLE_META[nextRole] || ROLE_META.Owner).home });
  };
  const groups = getNavGroups(role);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const initials = (currentUser?.full_name || role)
    .split(' ')
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="flex w-[260px] shrink-0 flex-col bg-[#ee3928] text-white max-md:w-[68px]">
      {/* Brand */}
      <div className="flex items-center justify-center px-5 pt-6 pb-5 max-md:px-0">
        <img src="/logo.png" alt="Home Services" className="size-24 rounded-[18px] object-cover max-md:size-10 max-md:rounded-[12px]" />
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
                          ? 'bg-[#b82a1b] font-semibold text-white'
                          : 'text-white/80 hover:bg-white/10 hover:text-white'
                      )}
                    >
                      <span className="flex size-5 shrink-0 items-center justify-center [&_svg]:size-5">{item.icon}</span>
                      <span className="flex-1 truncate max-md:hidden">{item.label}</span>
                      {count > 0 && (
                        <Badge variant="default" className="!bg-white !text-[#ee3928] max-md:hidden">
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

      {/* Signed-in user – click to switch account */}
      <Popover open={switchOpen} onOpenChange={setSwitchOpen}>
        <PopoverTrigger
          aria-label="Switch user"
          className="m-3 flex cursor-pointer items-center gap-3 rounded-[14px] border-0 bg-white/10 p-3 text-left text-white hover:bg-white/20 max-md:justify-center max-md:p-2"
        >
          <div
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white"
            style={{ backgroundColor: roleMeta.color }}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1 max-md:hidden">
            <div className="truncate text-[14px] font-semibold">{currentUser?.full_name || 'Guest'}</div>
            <div className="truncate text-[12px] text-white/60">{role}</div>
          </div>
          <ChevronUp className="size-4 shrink-0 text-white/60 max-md:hidden" />
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-60 p-1">
          <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Switch user</div>
          {users.map(u => (
            <button
              key={u.username}
              type="button"
              onClick={() => handleSwitch(u.username, u.role as UserRole)}
              className={cn(
                'flex w-full cursor-pointer items-center justify-between rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-[13.5px] hover:bg-accent',
                u.username === currentUser?.username && 'font-semibold'
              )}
            >
              <span className="truncate">{u.full_name}</span>
              <span className="shrink-0 text-[12px] text-muted-foreground">{u.role}</span>
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </aside>
  );
};
