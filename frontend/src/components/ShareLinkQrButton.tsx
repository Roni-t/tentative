import React, { useState } from 'react';
import { QrCode } from 'lucide-react';
import { QrLink, QrModal } from './QrModal';

interface ShareLinkQrButtonProps {
  shareToken: string;
  eventTitle: string;
  className?: string;
}

// For someone who opened an event's share link: shows that same link as a QR code to pass on.
// Only use this with the group share token. A personal invite link must not be passed around.
export const ShareLinkQrButton: React.FC<ShareLinkQrButtonProps> = ({ shareToken, eventTitle, className }) => {
  const [qr, setQr] = useState<QrLink | null>(null);

  return (
    <>
      <button
        type="button"
        onClick={() =>
          setQr({
            title: 'Share with a QR code',
            note: `Scan to add your times for ${eventTitle}.`,
            link: `${window.location.origin}/share/${shareToken}/respond`,
          })
        }
        className={className ?? 'pill pill-dark !py-2 !px-4 !text-xs cursor-pointer'}
      >
        <QrCode className="w-3.5 h-3.5" />
        <span>QR code</span>
      </button>
      <QrModal qr={qr} onClose={() => setQr(null)} />
    </>
  );
};
