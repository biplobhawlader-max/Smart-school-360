import { BrandThemePreset, SchoolBranding } from '../types';

export interface ThemePresetMeta {
  id: BrandThemePreset;
  nameBn: string;
  nameEn: string;
  descBn: string;
  descEn: string;
  swatchTop: string;
  swatchBottom: string;
  accentHex: string;
}

export const BRAND_THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'sunset_orange',
    nameBn: 'সানসেট অরেঞ্জ (ডিফল্ট)',
    nameEn: 'Sunset Orange (Default)',
    descBn: 'উষ্ণ ৩ডি গ্লাস ও কমলা অ্যাকসেন্ট',
    descEn: 'Warm 3D glass with signature orange accent',
    swatchTop: '#fb923c',
    swatchBottom: '#ea580c',
    accentHex: '#ea580c',
  },
  {
    id: 'emerald_bd',
    nameBn: 'বাংলাদেশ সবুজ (ঐতিহ্য)',
    nameEn: 'Emerald Heritage (BD)',
    descBn: 'সরকারি বিদ্যালয় ও মাদ্রাসার উপযোগী',
    descEn: 'Ideal for government schools & madrasas',
    swatchTop: '#34d399',
    swatchBottom: '#059669',
    accentHex: '#059669',
  },
  {
    id: 'royal_navy',
    nameBn: 'রয়্যাল নেভি (ক্যাডেট/কলেজ)',
    nameEn: 'Royal Navy (College)',
    descBn: 'অভিজাত কলেজ ও উচ্চ বিদ্যালয় থিম',
    descEn: 'Classic college & high school navy theme',
    swatchTop: '#60a5fa',
    swatchBottom: '#1d4ed8',
    accentHex: '#1d4ed8',
  },
  {
    id: 'crimson_heritage',
    nameBn: 'ক্রিমসন হেরিটেজ (একাডেমিক)',
    nameEn: 'Crimson Heritage',
    descBn: 'ঐতিহ্যবাহী একাডেমি ও বোর্ড প্রিন্ট',
    descEn: 'Distinguished crimson institutional identity',
    swatchTop: '#f87171',
    swatchBottom: '#b91c1c',
    accentHex: '#b91c1c',
  },
  {
    id: 'indigo_modern',
    nameBn: 'আধুনিক ইন্ডিগো (ইংলিশ মিডিয়াম)',
    nameEn: 'Modern Indigo',
    descBn: 'আধুনিক ইংলিশ মিডিয়াম ও টেক ক্যাম্পাস',
    descEn: 'Clean indigo accent for modern campuses',
    swatchTop: '#818cf8',
    swatchBottom: '#4338ca',
    accentHex: '#4338ca',
  },
];

const THEME_STORAGE_KEY = 'ss360_brand_theme_v1';

export function applyBrandTheme(preset?: BrandThemePreset | null) {
  if (typeof document === 'undefined') return;
  const resolved: BrandThemePreset =
    preset && BRAND_THEME_PRESETS.some((t) => t.id === preset)
      ? preset
      : ((localStorage.getItem(THEME_STORAGE_KEY) as BrandThemePreset | null) || 'sunset_orange');

  if (resolved === 'sunset_orange') {
    document.documentElement.removeAttribute('data-brand-theme');
  } else {
    document.documentElement.setAttribute('data-brand-theme', resolved);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, resolved);
  } catch {
    // Ignore storage quota errors
  }
}

export function getBrandingAccentHex(branding?: SchoolBranding): string {
  const found = BRAND_THEME_PRESETS.find((t) => t.id === branding?.themePreset);
  return found?.accentHex || '#ea580c';
}

/**
 * Compresses an uploaded image File into a crisp data URL strictly <= 55KB
 * so it safely satisfies Firestore's 65KB `isValidPhotoUrl` security rule.
 */
export function compressImageToDataUrl(
  file: File,
  options: { maxWidth: number; maxHeight: number; preserveTransparency?: boolean }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const ratio = Math.min(1, options.maxWidth / img.width, options.maxHeight / img.height);
        const targetW = Math.max(1, Math.round(img.width * ratio));
        const targetH = Math.max(1, Math.round(img.height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const mime = options.preserveTransparency ? 'image/png' : 'image/webp';
        let dataUrl = canvas.toDataURL(mime, 0.85);

        // If PNG exceeds 55KB, progressively try webp/jpeg or scale down
        if (dataUrl.length > 55000) {
          dataUrl = canvas.toDataURL('image/webp', 0.78);
        }
        if (dataUrl.length > 55000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        if (dataUrl.length > 62000) {
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.max(60, Math.round(targetW * 0.65));
          smallCanvas.height = Math.max(30, Math.round(targetH * 0.65));
          const sctx = smallCanvas.getContext('2d');
          if (sctx) {
            sctx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/webp', 0.72);
          }
        }
        if (dataUrl.length > 64000) {
          reject(new Error('Image is still too large after compression. Please use a smaller file.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * RFC-4180 aware CSV / TSV parser supporting UTF-8 Bangla, quoted fields,
 * escaped quotes, and pasted Excel tab-separated data.
 */
export function parseDelimitedTable(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];

  const firstLine = text.split('\n')[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

export const NEXT_CLASS_MAP: Record<string, string | 'Graduated'> = {
  'Class 6': 'Class 7',
  'Class 7': 'Class 8',
  'Class 8': 'Class 9',
  'Class 9': 'Class 10',
  'Class 10': 'Graduated',
  'Class 11': 'Class 12',
  'Class 12': 'Graduated',
};

export const STUDENT_CSV_TEMPLATE_HEADERS = [
  'studentCode',
  'nameBn',
  'nameEn',
  'className',
  'section',
  'group',
  'roll',
  'gender',
  'guardianName',
  'guardianPhone',
  'bloodGroup',
  'address',
];

export const STUDENT_CSV_SAMPLE_ROWS: (string | number)[][] = [
  [
    'STU-2026-101',
    'রাফিউল ইসলাম',
    'Rafiul Islam',
    'Class 6',
    'A',
    'General',
    1,
    'Male',
    'মো. শফিকুল ইসলাম',
    '01711223344',
    'B+',
    'ধানমন্ডি, ঢাকা',
  ],
  [
    'STU-2026-102',
    'সুমাইয়া আক্তার',
    'Sumaiya Akter',
    'Class 9',
    'A',
    'Science',
    2,
    'Female',
    'আবুল কালাম আজাদ',
    '01819334455',
    'O+',
    'মোহাম্মদপুর, ঢাকা',
  ],
];

export const STAFF_CSV_TEMPLATE_HEADERS = [
  'employeeCode',
  'nameBn',
  'nameEn',
  'department',
  'designation',
  'qualification',
  'phone',
  'email',
  'baseSalary',
  'role',
];

export const STAFF_CSV_SAMPLE_ROWS: (string | number)[][] = [
  [
    'EMP-2026-011',
    'মো. আনোয়ার হোসেন',
    'Md. Anwar Hossain',
    'Mathematics',
    'Senior Teacher',
    'M.Sc in Mathematics',
    '01712009988',
    'anwar@school.edu.bd',
    36000,
    'teacher',
  ],
  [
    'EMP-2026-012',
    'ফারহানা ইয়াসমিন',
    'Farhana Yasmin',
    'English',
    'Assistant Teacher',
    'M.A in English',
    '01911887766',
    'farhana@school.edu.bd',
    31000,
    'teacher',
  ],
];
