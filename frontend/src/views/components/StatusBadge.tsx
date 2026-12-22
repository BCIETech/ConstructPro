import React from 'react';
import { Badge } from '@/components/ui/badge';

interface StatusBadgeProps {
  status: string;
  style?: React.CSSProperties;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, style, className = '' }) => {
  let badgeClass = 'erp-badge-draft';


  switch (status) {
    case 'Draft':
      badgeClass = 'erp-badge-draft';
      break;
    case 'Inquiry':
      badgeClass = 'erp-badge-blue';
      break;
    case 'Discussion':
      badgeClass = 'erp-badge-purple';
      break;
    case 'Negotiation':
      badgeClass = 'erp-badge-amber';
      break;
    case 'Accepted':
    case 'Approved':
    case 'Closed Won':
    case 'Completed':
    case 'Reserved':
    case 'Delivered':
    case 'Paid':
    case 'On track':
      badgeClass = 'erp-badge-emerald';
      break;
    case 'Starting':
    case 'Incoming Project':
    case 'Incoming':
    case 'Confirmed':
    case 'Scheduled':
    case 'Unpaid':
    case 'Ready to Produce':
      badgeClass = 'erp-badge-blue';
      break;
    case 'In Progress':
    case 'Inprogress':
    case 'Waiting Deposit':
    case 'Waiting Payment':
    case 'In Production':
    case 'Out for Delivery':
    case 'In Transit':
    case 'Partially Delivered':
    case 'Partially Paid':
    case 'Expired':
    case 'Needs to close':
      badgeClass = 'erp-badge-amber';
      break;
    case 'Won':
    case 'Ready to Deposit':
      badgeClass = 'erp-badge-emerald';
      break;
    case 'Lost':
      badgeClass = 'erp-badge-rose';
      break;
    case 'Pending Approval':
      badgeClass = 'erp-badge-amber';
      break;
    case 'Overdue':
    case 'Behind':
      badgeClass = 'erp-badge-rose';
      break;
    case 'Quotation':
    case 'Sent':
      badgeClass = 'erp-badge-quotation';
      break;
    case 'Material Preparation':
    case 'Issued':
    case 'Converted':
      badgeClass = 'erp-badge-purple';
      break;
    case 'Production':
    case 'Installation':
    case 'Ready for Delivery':
      badgeClass = 'erp-badge-blue';
      break;
    case 'Closed':
    case 'Upcoming':
      badgeClass = 'erp-badge-draft';
      break;
    case 'Cancelled':
    case 'Canceled':
    case 'Rejected':
    case 'Closed Lost':
    case 'Shortage':
      badgeClass = 'erp-badge-rose';
      break;
    default:
      badgeClass = 'erp-badge-draft';
  }

  const variant = ({ draft: 'default', quotation: 'blue' } as Record<string, string>)[badgeClass.slice(10)] ?? badgeClass.slice(10);
  return <Badge variant={variant as 'default'} className={`font-normal ${className}`} style={style}>{status}</Badge>;
};
