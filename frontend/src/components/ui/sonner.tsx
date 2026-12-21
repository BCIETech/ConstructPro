import { Toaster as Sonner } from 'sonner';

export const Toaster = () => (
  <Sonner position="top-right" visibleToasts={3} duration={4000} closeButton richColors />
);
