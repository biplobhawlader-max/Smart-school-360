import React, { useState } from 'react';
import { ASSETS } from '../lib/seedData';

export type InstitutionLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

interface InstitutionLogoProps {
  src?: string | null;
  alt?: string;
  size?: InstitutionLogoSize;
  variant?: 'circle' | 'rounded';
  className?: string;
}

const SIZE_CLASSES: Record<InstitutionLogoSize, string> = {
  xs: 'w-6 h-6',
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-16 h-16',
  '2xl': 'w-24 h-24',
};

export const DEFAULT_INSTITUTION_LOGO_PATH =
  '/assets/aistudio/Gemini_Generated_Image_wkgr1fwkgr1fwkgr_dd23fcc3.jfif';

export const InstitutionLogo: React.FC<InstitutionLogoProps> = ({
  src,
  alt = "Dreamer's School & College Logo",
  size = 'sm',
  variant = 'circle',
  className = '',
}) => {
  const [failedCustom, setFailedCustom] = useState(false);

  const trimmed = typeof src === 'string' ? src.trim() : '';
  const effectiveSrc = !failedCustom && trimmed.length > 0 ? trimmed : ASSETS.institutionLogo;
  const isOfficialCrest =
    effectiveSrc === ASSETS.institutionLogo || effectiveSrc === DEFAULT_INSTITUTION_LOGO_PATH;

  const radiusClass = variant === 'circle' ? 'rounded-full' : 'rounded-xl';

  return (
    <div
      className={`${SIZE_CLASSES[size]} ${radiusClass} overflow-hidden bg-white border border-emerald-900/15 shadow-xs flex items-center justify-center shrink-0 ${className}`}
    >
      <img
        src={effectiveSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => {
          if (effectiveSrc !== ASSETS.institutionLogo) {
            setFailedCustom(true);
          }
        }}
        className={
          isOfficialCrest
            ? 'w-full h-full object-cover object-center scale-[1.16]'
            : 'w-full h-full object-contain p-0.5'
        }
      />
    </div>
  );
};
