import React from 'react';
import { Link } from '@tanstack/react-router';
import { Check } from 'lucide-react';

export interface FlowStep {
  title: string;
  subtitle: string;
  state: 'done' | 'part' | 'cur' | '';
  to?: string;
}

interface DocumentFlowStepperProps {
  steps: FlowStep[];
  /** When set, steps are clickable (select only) instead of linking. */
  onSelect?: (index: number) => void;
  selected?: number;
}

export const DocumentFlowStepper: React.FC<DocumentFlowStepperProps> = ({ steps, onSelect, selected }) => {
  const dotBg = (s: FlowStep['state']) => {
    if (s === 'done') return '#16a34a';
    if (s === 'part') return '#f59e0b';
    if (s === 'cur') return 'var(--erp-primary)';
    return '#e2e8f0';
  };
  const dotColor = (s: FlowStep['state']) => (s ? '#ffffff' : 'var(--erp-text-muted)');

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '6px',
        backgroundColor: 'var(--erp-surface)',
        border: '1px solid var(--erp-border)',
        borderRadius: 'var(--erp-radius-card)',
        padding: '12px 16px',
        marginBottom: '16px',
      }}
    >
      {steps.map((step, idx) => (
        <React.Fragment key={step.title}>
          {idx > 0 && (
            <div
              style={{
                flex: 1,
                minWidth: '16px',
                height: '2px',
                backgroundColor: 'var(--erp-border)',
              }}
            />
          )}
          <div
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            onClick={onSelect ? () => onSelect(idx) : undefined}
            onKeyDown={onSelect ? e => { if (e.key === 'Enter' || e.key === ' ') onSelect(idx); } : undefined}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px',
              ...(onSelect ? { cursor: 'pointer', borderRadius: '8px' } : {}),
              ...(selected === idx ? { outline: '2px solid var(--erp-primary)', outlineOffset: '2px' } : {}),
            }}
          >
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '12px',
                fontWeight: 700,
                backgroundColor: dotBg(step.state),
                color: dotColor(step.state),
                flexShrink: 0,
              }}
            >
              {step.state === 'done' ? <Check size={14} /> : idx + 1}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', lineHeight: 1.3 }}>
              <div style={{ fontWeight: 700, color: 'var(--erp-text-main)', fontSize: '13px' }}>
                {step.title}
              </div>
              {step.to && !onSelect ? (
                <Link to={step.to} style={{ color: 'var(--erp-primary)', textDecoration: 'none' }}>
                  {step.subtitle}
                </Link>
              ) : (
                <span>{step.subtitle || 'N/A'}</span>
              )}
            </div>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
};
