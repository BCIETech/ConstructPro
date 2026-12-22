import { useEffect } from 'react';
import { toast } from 'sonner';

const MAX = 3;
const open: (string | number)[] = [];

/** Toast helpers: at most 3 on screen, a 4th one closes the oldest. */
function show(kind: 'success' | 'error' | 'info', message: string) {
  const id = toast[kind](message, { onDismiss: t => { const i = open.indexOf(t.id); if (i >= 0) open.splice(i, 1); }, onAutoClose: t => { const i = open.indexOf(t.id); if (i >= 0) open.splice(i, 1); } });
  open.push(id);
  while (open.length > MAX) toast.dismiss(open.shift());
}

export const notify = {
  success: (m: string) => show('success', m),
  error: (m: string) => show('error', m),
  info: (m: string) => show('info', m),
};

/** Shows a form or page error as a toast, then clears it so the same message can show again. */
export function useErrorToast(error: string | null | undefined, clear: (v: null) => void) {
  useEffect(() => {
    if (error) { show('error', error); clear(null); }
  }, [error, clear]);
}
