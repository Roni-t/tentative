import React from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Copy } from 'lucide-react';
import { Modal } from './Modal';
import { useToast } from '../context/ToastContext';

export interface QrLink {
  title: string;
  note: string;
  link: string;
}

interface QrModalProps {
  qr: QrLink | null;
  onClose: () => void;
}

// Shows a link as a QR code, for people in the same room to scan with their camera.
// The code is drawn in the browser, so the link is never sent to another website.
export const QrModal: React.FC<QrModalProps> = ({ qr, onClose }) => {
  const { showToast } = useToast();
  if (!qr) return null;

  // While testing on your own computer, a phone cannot open a "localhost" link
  const onlyThisComputer = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(qr.link);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(qr.link);
      showToast('Link copied', 'success');
    } catch {
      showToast('Could not copy. Copy it by hand instead.', 'error');
    }
  };

  // Placed on the document body so it covers the whole screen, including the top bar
  return createPortal(
    <div className="relative z-[60]">
      <Modal isOpen onClose={onClose} title={qr.title}>
        <div className="flex flex-col items-center text-center space-y-4">
          <p className="text-sm text-zinc-300">{qr.note}</p>
          {/* Black on white with a white border, which phone cameras read most reliably */}
          <div className="rounded-2xl bg-white p-4 w-full max-w-[17rem]">
            <QRCodeSVG value={qr.link} size={240} level="M" className="w-full h-auto" title="QR code for the link" />
          </div>
          <p className="text-xs font-mono text-zinc-500 break-all">{qr.link}</p>
          {onlyThisComputer && (
            <p className="text-xs text-amber-300">
              This is a local test link, so other phones cannot open it. It will work once the app is online.
            </p>
          )}
          <button type="button" onClick={copy} className="pill pill-dark !py-2 !px-4 !text-xs cursor-pointer">
            <Copy className="w-3.5 h-3.5" />
            <span>Copy link</span>
          </button>
        </div>
      </Modal>
    </div>,
    document.body
  );
};
