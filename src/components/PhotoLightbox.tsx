import React from 'react';
import { ExternalLink, X } from 'lucide-react';
import { resolveImageUrls } from '../utils/image';

interface PhotoLightboxProps {
  url: string;
  title?: string;
  onClose: () => void;
}

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({ url, title, onClose }) => {
  if (!url) return null;
  const { fullUrl } = resolveImageUrls(url);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-white">
          <p className="truncate font-bold text-base">{title || '財產照片檢視'}</p>
          <div className="flex items-center gap-2">
            {!url.startsWith('data:') && (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-slate-700"
              >
                <ExternalLink className="h-4 w-4" />
                開啟原圖
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-800 p-2 text-slate-200 hover:bg-slate-700"
              aria-label="關閉預覽"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto bg-black p-2">
          <img
            src={fullUrl}
            alt={title || '財產照片'}
            className="max-h-[75vh] w-auto rounded-lg object-contain"
          />
        </div>
      </div>
    </div>
  );
};
