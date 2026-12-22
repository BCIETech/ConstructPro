import { useErrorToast } from '../../lib/notify';
import React, { useEffect, useState } from 'react';
import { FormDialog, FormField } from './FormDialog';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  isOpen: boolean;
  title: string;
  hint?: string;
  confirmText: string;
  danger?: boolean;
  submitVariant?: 'default' | 'success' | 'destructive';
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}

/** "Why?" dialog for cancel / void / reverse actions, built on FormDialog. */
export const ReasonModal: React.FC<Props> = ({ isOpen, title, hint, confirmText, danger, submitVariant, onClose, onSubmit }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useErrorToast(err, setErr);
  useEffect(() => {
    if (isOpen) { setReason(''); setErr(null); }
  }, [isOpen]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) { setErr('Please enter a short reason (at least 3 characters).'); return; }
    setBusy(true); setErr(null);
    try { await onSubmit(reason.trim()); onClose(); }
    catch (ex: any) { setErr(ex.message || 'Action failed.'); }
    finally { setBusy(false); }
  };

  return (
    <FormDialog isOpen={isOpen} onClose={onClose} title={title} columns={1} onSubmit={submit} submitText={confirmText} submitVariant={submitVariant ?? (danger ? 'destructive' : undefined)} saving={busy}>
      {hint && <div className="col-span-full text-[13px] text-muted-foreground">{hint}</div>}
      <FormField label="Reason / note" full>
        <Textarea autoFocus value={reason} placeholder="Write the reason or note" onChange={e => setReason(e.target.value)} />
      </FormField>
    </FormDialog>
  );
};
