import React from 'react';
import { Modal } from './Modal';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface FormDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  onSubmit: (e: React.FormEvent) => void;
  submitText?: string;
  submitVariant?: React.ComponentProps<typeof Button>['variant'];
  saving?: boolean;
  error?: string | null;
  columns?: 1 | 2 | 3;
  maxWidth?: string;
  /** Adds a full-screen toggle to the header. */
  expandable?: boolean;
  /** Extra footer buttons, shown left of Cancel (e.g. "Create anyway"). */
  extraActions?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Standard form dialog: padded body, field grid, error line, Cancel / Submit footer.
 * Use it for any create/edit form; only build a custom dialog when the layout really differs.
 */
export const FormDialog: React.FC<FormDialogProps> = ({
  isOpen, onClose, title, onSubmit, submitText = 'Save', submitVariant, saving, error, columns = 2, maxWidth, expandable, extraActions, children,
}) => (
  <Modal isOpen={isOpen} onClose={onClose} title={title} expandable={expandable} maxWidth={maxWidth ?? (columns === 1 ? '480px' : columns === 2 ? '680px' : '860px')}>
    <form onSubmit={onSubmit}>
      <div className="erp-modal-body" style={{ padding: '24px', gap: '18px' }}>
        <div className={cn('grid gap-x-5 gap-y-5', columns === 1 && 'grid-cols-1', columns === 2 && 'grid-cols-1 sm:grid-cols-2', columns === 3 && 'grid-cols-1 sm:grid-cols-3')}>
          {children}
        </div>
        {error && <div style={{ color: 'var(--erp-text-error)', fontSize: '13px', fontWeight: 600 }}>{error}</div>}
      </div>
      <div className="erp-modal-footer" style={{ padding: '16px 24px' }}>
        {extraActions}
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant={submitVariant} disabled={saving}>{saving ? 'Saving...' : submitText}</Button>
      </div>
    </form>
  </Modal>
);

interface FormFieldProps {
  label: string;
  required?: boolean;
  /** Span every column (e.g. address, notes). */
  full?: boolean;
  /** Shown on the right of the label row (e.g. a shortcut link). */
  action?: React.ReactNode;
  children: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({ label, required, full, action, children }) => (
  <div className={cn('flex flex-col gap-2', full && 'col-span-full')}>
    <div className="flex items-center justify-between gap-2">
      <Label className="text-[13px] font-semibold text-foreground">
        {label}{required && <span className="text-destructive"> *</span>}
      </Label>
      {action}
    </div>
    {children}
  </div>
);
