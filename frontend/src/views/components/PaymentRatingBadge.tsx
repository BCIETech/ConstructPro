import React from 'react';

const RATING_COLORS: Record<string, { bg: string; title: string }> = {
  A: { bg: '#16a34a', title: 'Excellent – always pays on time' },
  B: { bg: '#2563eb', title: 'Good – slightly late (1–15 days)' },
  C: { bg: '#d97706', title: 'Watch – late 16–30 days' },
  D: { bg: '#dc2626', title: 'High risk – more than 30 days late' },
  New: { bg: '#94a3b8', title: 'New customer – no payment history yet' },
};

interface PaymentRatingBadgeProps {
  rating: string;
  size?: 'sm' | 'lg';
}

export const PaymentRatingBadge: React.FC<PaymentRatingBadgeProps> = ({ rating, size = 'sm' }) => {
  const meta = RATING_COLORS[rating] || RATING_COLORS.New;
  const dim = size === 'lg' ? 56 : 26;
  const fontSize = size === 'lg' ? (rating === 'New' ? 16 : 26) : rating === 'New' ? 9 : 12;

  return (
    <span
      title={meta.title}
      style={{
        width: `${dim}px`,
        height: `${dim}px`,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        color: '#ffffff',
        backgroundColor: meta.bg,
        fontSize: `${fontSize}px`,
        flexShrink: 0,
        verticalAlign: 'middle',
      }}
    >
      {rating}
    </span>
  );
};
