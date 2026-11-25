import React, { useRef, useState } from 'react';
import { Camera, Link2, Trash2, Upload, User } from 'lucide-react';
import { Language } from '../types';

export interface UserPhotoUploaderProps {
  value: string;
  onChange: (nextPhotoUrl: string) => void;
  language: Language;
  fallbackSrc?: string;
  labelBn?: string;
  labelEn?: string;
  helperBn?: string;
  helperEn?: string;
  disabled?: boolean;
  compact?: boolean;
}

const MAX_DATA_URL_CHARS = 58000;

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const attempts: Array<{ size: number; quality: number }> = [
          { size: 220, quality: 0.76 },
          { size: 180, quality: 0.68 },
          { size: 144, quality: 0.6 },
          { size: 112, quality: 0.52 },
        ];

        const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - minSide) / 2));
        const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - minSide) / 2));

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable'));
          return;
        }

        for (const attempt of attempts) {
          canvas.width = attempt.size;
          canvas.height = attempt.size;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, attempt.size, attempt.size);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, attempt.size, attempt.size);
          const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
          if (dataUrl.length <= MAX_DATA_URL_CHARS) {
            URL.revokeObjectURL(objectUrl);
            resolve(dataUrl);
            return;
          }
        }

        URL.revokeObjectURL(objectUrl);
        reject(new Error('IMAGE_TOO_LARGE'));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('INVALID_IMAGE'));
    };
    img.src = objectUrl;
  });
}

export const UserPhotoUploader: React.FC<UserPhotoUploaderProps> = ({
  value,
  onChange,
  language,
  fallbackSrc,
  labelBn = 'প্রোফাইল ছবি (ঐচ্ছিক)',
  labelEn = 'Profile Photo (Optional)',
  helperBn = 'JPG, PNG বা WebP আপলোড করুন — স্বয়ংক্রিয়ভাবে রিসাইজ ও অপ্টিমাইজ হবে।',
  helperEn = 'Upload JPG, PNG, or WebP — automatically cropped and optimized.',
  disabled = false,
  compact = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [imgBroken, setImgBroken] = useState(false);

  const previewSrc = !imgBroken && value ? value : fallbackSrc || '';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        language === 'bn'
          ? 'অনুগ্রহ করে সঠিক ছবি ফাইল (JPG, PNG, WebP) নির্বাচন করুন।'
          : 'Please select a valid image file (JPG, PNG, WebP).'
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(
        language === 'bn'
          ? 'ছবির সাইজ ১০ MB-এর কম হতে হবে।'
          : 'Image file size must be under 10 MB.'
      );
      return;
    }

    setErrorMsg(null);
    setProcessing(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      setImgBroken(false);
      onChange(compressed);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'IMAGE_TOO_LARGE') {
        setErrorMsg(
          language === 'bn'
            ? 'ছবিটি অপ্টিমাইজ করার পরও বড় হয়ে গেছে। অন্য একটি ছবি দিন।'
            : 'Image remained too large after compression. Please try another photo.'
        );
      } else {
        setErrorMsg(
          language === 'bn'
            ? 'ছবিটি পড়া যায়নি। অনুগ্রহ করে অন্য একটি ছবি চেষ্টা করুন।'
            : 'Could not process image. Please try another file.'
        );
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!/^(https?:\/\/|\/|data:image\/)/i.test(trimmed)) {
      setErrorMsg(
        language === 'bn'
          ? 'সঠিক HTTPS ছবির লিংক দিন (যেমন: https://...)'
          : 'Enter a valid HTTPS image URL (e.g. https://...)'
      );
      return;
    }
    if (trimmed.length > 60000) {
      setErrorMsg(
        language === 'bn' ? 'ছবির লিংকটি অতিরিক্ত বড়।' : 'Image URL is too long.'
      );
      return;
    }
    setErrorMsg(null);
    setImgBroken(false);
    onChange(trimmed);
    setUrlDraft('');
    setShowUrlInput(false);
  };

  return (
    <div
      className={`rounded-xl border border-orange-200/75 dark:border-orange-900/45 bg-orange-50/45 dark:bg-slate-950/60 ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
        {/* Clickable Avatar Preview */}
        <button
          type="button"
          disabled={disabled || processing}
          onClick={() => inputRef.current?.click()}
          title={language === 'bn' ? 'ছবি নির্বাচন করুন' : 'Choose photo'}
          className={`group relative shrink-0 overflow-hidden rounded-xl border-2 border-orange-300/80 dark:border-orange-500/40 bg-white dark:bg-slate-900 shadow-sm transition-transform hover:scale-[1.02] disabled:opacity-60 cursor-pointer ${
            compact ? 'w-16 h-16' : 'w-20 h-20'
          }`}
        >
          {previewSrc ? (
            <img
              src={previewSrc}
              alt={language === 'bn' ? labelBn : labelEn}
              referrerPolicy="no-referrer"
              onError={() => setImgBroken(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-orange-100 to-amber-50 dark:from-orange-950/60 dark:to-slate-900 text-orange-600 dark:text-orange-400">
              <User className={compact ? 'w-7 h-7' : 'w-8 h-8'} />
            </div>
          )}
          <div className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[10px] font-semibold gap-0.5">
            <Camera className="w-4 h-4" />
            <span>{language === 'bn' ? 'বদলান' : 'Change'}</span>
          </div>
        </button>

        {/* Controls */}
        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? labelBn : labelEn}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {language === 'bn' ? helperBn : helperEn}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={disabled || processing}
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => inputRef.current?.click()}
              className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {processing
                ? language === 'bn'
                  ? 'প্রসেস হচ্ছে...'
                  : 'Processing...'
                : value
                ? language === 'bn'
                  ? 'ছবি পরিবর্তন'
                  : 'Change Photo'
                : language === 'bn'
                ? 'ছবি আপলোড'
                : 'Upload Photo'}
            </button>

            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => {
                setShowUrlInput((prev) => !prev);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
              {language === 'bn' ? 'ছবির লিংক' : 'Image URL'}
            </button>

            {value && (
              <button
                type="button"
                disabled={disabled || processing}
                onClick={() => {
                  setImgBroken(false);
                  setErrorMsg(null);
                  onChange('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {language === 'bn' ? 'মুছুন' : 'Remove'}
              </button>
            )}
          </div>

          {showUrlInput && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyUrl();
                  }
                }}
                placeholder="https://example.com/photo.jpg"
                className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 font-mono"
              />
              <button
                type="button"
                onClick={handleApplyUrl}
                className="rounded-lg bg-slate-900 dark:bg-orange-600 hover:bg-slate-800 dark:hover:bg-orange-500 text-white px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
              >
                {language === 'bn' ? 'যুক্ত করুন' : 'Apply'}
              </button>
            </div>
          )}

          {errorMsg && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>
      </div>
    </div>
  );
};
