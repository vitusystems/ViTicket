import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QR({ value, size = 160 }: { value: string; size?: number }) {
  const [url, setUrl] = useState<string>('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, color: { dark: '#0B1410', light: '#E7EFE9' } })
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(''));
    return () => {
      alive = false;
    };
  }, [value, size]);
  return (
    <div style={{ width: size, height: size }} className="rounded-lg bg-[#E7EFE9] p-1.5 shrink-0">
      {url ? <img src={url} alt={`QR code ${value}`} className="w-full h-full" data-testid={`img-qr-${value}`} /> : <div className="w-full h-full vt-pulse bg-[#cfdcd3] rounded" />}
    </div>
  );
}
