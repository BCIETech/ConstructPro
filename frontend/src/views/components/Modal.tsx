import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Maximize2, Minimize2 } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  style?: React.CSSProperties;
  /** Show a button that toggles full screen. */
  expandable?: boolean;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  maxWidth,
  style,
  expandable,
  children,
}) => {
  const [mounted, setMounted] = useState<boolean>(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  if (!isOpen || !mounted) return null;

  const modalNode = (
    <div
      className="erp-modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100vw',
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
      }}
    >
      <div
        className="erp-modal"
        style={{
          margin: 'auto',
          ...(maxWidth ? { maxWidth } : {}),
          ...style,
          transition: 'max-width .3s ease, max-height .3s ease, min-height .3s ease, border-radius .3s ease',
          ...(full ? { maxWidth: '100vw', minHeight: '100vh', maxHeight: '100vh', borderRadius: 0 } : { minHeight: 0 }),
        }}
        onClick={e => e.stopPropagation()}
      >
        <div className="erp-modal-header">
          <h3 className="erp-modal-title">{title}</h3>
          {expandable && (
            <button
              type="button"
              onClick={() => setFull(f => !f)}
              className="erp-modal-close-btn"
              style={{ marginLeft: 'auto', marginRight: '6px' }}
              aria-label={full ? 'Exit full screen' : 'Full screen'}
              title={full ? 'Exit full screen' : 'Full screen'}
            >
              {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          )}
          <button
            onClick={onClose}
            className="erp-modal-close-btn"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
};
