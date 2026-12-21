import React, { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { api } from '../../controllers/apiClient';
import { useAuth } from '../../context/AuthContext';
import type { SalesOrder } from '../../models/salesPhase1';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** Top-bar bell: orders with a payment milestone that Sales still has to invoice or collect. */
export const NotificationBell: React.FC = () => {
  const { navCounts, role } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<SalesOrder[] | null>(null);
  const [open, setOpen] = useState(false);
  const isPM = role === 'Project Manager';
  const count = navCounts.billing || 0;

  const onOpenChange = async (next: boolean) => {
    setOpen(next);
    if (!next) return;
    try {
      const all = await api.get<SalesOrder[]>('/sales-orders/');
      setOrders(all.filter(o => o.payment_gate?.pending.length));
    } catch {
      setOrders([]);
    }
  };

  const go = (o: SalesOrder) => {
    setOpen(false);
    navigate({ to: isPM ? '/production' : `/orders/${o.id}` });
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`Payment notifications${count ? ` (${count})` : ''}`}
        className="relative flex size-[38px] cursor-pointer items-center justify-center rounded-lg border border-(--erp-border) bg-white text-(--erp-text-muted) hover:text-foreground"
      >
        <Bell size={17} />
        {count > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#dc2626] px-1 text-[11px] font-bold text-white">
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-96 overflow-hidden rounded-[14px] border border-slate-300 bg-white p-0 shadow-[0_12px_32px_rgba(15,23,42,0.22)] ring-0"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-4 py-3">
          <span className="text-[14px] font-bold text-slate-900">Notifications</span>
          {!!orders?.length && (
            <span className="rounded-full bg-[#dc2626] px-2 py-0.5 text-[11px] font-bold text-white">{orders.length}</span>
          )}
        </div>
        <div className="px-4 pt-2.5 pb-1 text-[11.5px] font-semibold tracking-wide text-slate-500 uppercase">
          {isPM ? 'Orders waiting for payment' : 'Invoices to create & payments to collect'}
        </div>
        <div className="max-h-90 overflow-y-auto">
          {orders === null && <div className="px-4 py-4 text-[13px] text-slate-500">Loading…</div>}
          {orders?.length === 0 && <div className="px-4 py-6 text-center text-[13px] text-slate-500">Nothing waiting. 🎉</div>}
          {orders?.map(o => {
            const gate = o.payment_gate!;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => go(o)}
                className="block w-full cursor-pointer border-0 border-b border-slate-200 bg-white px-4 py-3 text-left last:border-b-0 hover:bg-slate-100"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-slate-900">{o.order_number} · {o.customer_name}</span>
                  {gate.blocked && (
                    <span className="shrink-0 rounded-full bg-[#fef3c7] px-2 py-0.5 text-[11px] font-bold text-[#b45309]">PM waiting</span>
                  )}
                </div>
                {gate.pending.map(p => (
                  <div key={p.milestone_index} className="mt-0.5 text-[12.5px] text-slate-600">
                    {isPM ? 'Waiting for Sales' : p.invoiced ? 'Collect payment' : 'Create invoice'} · {p.label}
                  </div>
                ))}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
