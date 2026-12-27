import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
}

export const QrCodeCanvas: React.FC<QrCodeCanvasProps> = ({ value, size = 208 }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;

    let cancelled = false;
    setError(null);

    QRCode.toCanvas(
      canvas,
      value,
      {
        width: size,
        margin: 2,
        color: {
          dark: '#0B1215',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        if (!cancelled && err) {
          setError('Unable to generate QR code.');
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (error) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white text-xs text-slate-500 text-center p-4"
        style={{ width: size, height: size }}
      >
        {error}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2.5">
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        aria-label={`QR code for ${value}`}
        className="block rounded-md"
      />
    </div>
  );
};
