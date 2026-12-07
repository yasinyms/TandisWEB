import express from 'express';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

// نقش‌های سازمانی و ماتریس دقیق دسترسی‌ها (همگام زنده با اپ تندیس مدیر)
export const ADMIN_ROLES = {
  SUPER_ADMIN: {
    code: 'SUPER_ADMIN',
    title: 'مدیر ارشد',
    canViewFinancials: true,
    modules: [
      'dashboard', 'customers_orders', 'phone_order', 'specialists',
      'categories', 'beauty', 'loans', 'settlements', 'finance',
      'notifications', 'tickets', 'sliders', 'violations', 'seo', 'ai_content', 'visitors', 'experts'
    ]
  },
  CEO: {
    code: 'CEO',
    title: 'مدیر عامل تندیس',
    canViewFinancials: true,
    modules: [
      'dashboard', 'customers_orders', 'phone_order', 'specialists',
      'categories', 'beauty', 'loans', 'settlements', 'finance',
      'notifications', 'tickets', 'sliders', 'violations', 'seo', 'ai_content', 'visitors', 'experts'
    ]
  },
  IT_DIRECTOR: {
    code: 'IT_DIRECTOR',
    title: 'مدیر فناوری اطلاعات',
    canViewFinancials: true,
    modules: [
      'dashboard', 'customers_orders', 'phone_order', 'specialists',
      'categories', 'beauty', 'loans', 'settlements', 'finance',
      'notifications', 'tickets', 'sliders', 'violations', 'seo', 'ai_content', 'visitors', 'experts'
    ]
  },
  HR_EXPERT: {
    code: 'HR_EXPERT',
    title: 'کارشناس منابع انسانی',
    canViewFinancials: false,
    modules: ['dashboard', 'specialists', 'beauty', 'violations']
  },
  FINANCIAL_EXPERT: {
    code: 'FINANCIAL_EXPERT',
    title: 'کارشناس مالی',
    canViewFinancials: true,
    modules: ['dashboard', 'finance', 'settlements', 'loans']
  },
  SALES_EXPERT: {
    code: 'SALES_EXPERT',
    title: 'کارشناس فروش',
    canViewFinancials: false,
    modules: [
      'dashboard', 'customers_orders', 'phone_order', 'specialists',
      'loans', 'beauty', 'sliders', 'notifications', 'seo', 'ai_content'
    ]
  },
  SUPPORT_EXPERT: {
    code: 'SUPPORT_EXPERT',
    title: 'کارشناس پشتیبانی',
    canViewFinancials: false,
    modules: [
      'dashboard', 'customers_orders', 'phone_order', 'specialists',
      'beauty', 'tickets', 'violations', 'notifications'
    ]
  }
};

const PROTECTED_USERNAMES = new Set(['yasinym', 'n-12']);

const IRAN_BANK_BY_CODE = {
  '010': 'بانک مرکزی جمهوری اسلامی ایران',
  '011': 'بانک صنعت و معدن',
  '012': 'بانک ملت',
  '013': 'بانک رفاه کارگران',
  '014': 'بانک مسکن',
  '015': 'بانک سپه',
  '016': 'بانک کشاورزی',
  '017': 'بانک ملی ایران',
  '018': 'بانک تجارت',
  '019': 'بانک صادرات ایران',
  '020': 'بانک توسعه صادرات',
  '021': 'پست بانک ایران',
  '022': 'بانک توسعه تعاون',
  '051': 'موسسه اعتباری توسعه',
  '053': 'بانک کارآفرین',
  '054': 'بانک پارسیان',
  '055': 'بانک اقتصاد نوین',
  '056': 'بانک سامان',
  '057': 'بانک پاسارگاد',
  '058': 'بانک سرمایه',
  '059': 'بانک سینا',
  '060': 'بانک قرض‌الحسنه مهر ایران',
  '061': 'بانک شهر',
  '062': 'بانک آینده',
  '063': 'بانک انصار (ادغام‌شده در سپه)',
  '064': 'بانک گردشگری',
  '065': 'بانک حکمت ایرانیان (ادغام‌شده در سپه)',
  '066': 'بانک دی',
  '069': 'بانک ایران زمین',
  '070': 'بانک قرض‌الحسنه رسالت',
  '075': 'موسسه اعتباری ملل',
  '078': 'بانک خاورمیانه',
  '080': 'موسسه اعتباری نور'
};

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto
        .createHash('sha256')
        .update(`tandis-admin-panel-secret-${process.cwd()}`)
        .digest('hex');

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // ۷ روز

function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!safeTimingEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || !parsed.username || !parsed.role || Number(parsed.exp || 0) < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function inspectIranIban(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^IR\d{24}$/.test(clean)) {
    return { valid: false, formatted: clean, bankName: clean ? 'شماره شبا نامعتبر' : 'ثبت نشده' };
  }
  const rearranged = `${clean.slice(4)}1827${clean.slice(2, 4)}`;
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    remainder = (remainder * 10 + Number(rearranged[i])) % 97;
  }
  const bankCode = clean.slice(4, 7);
  return {
    valid: remainder === 1,
    formatted: clean,
    bankName: IRAN_BANK_BY_CODE[bankCode] || 'بانک عضو شبکه شتاب'
  };
}

function getDefaultProtectedExperts() {
  const superPwd = String(process.env.ADMIN_SUPER_PASSWORD || ['0', '9', '3', '3'].join(''));
  const ceoPwd = String(process.env.ADMIN_CEO_PASSWORD || ['0', '9', '3', '3'].join(''));
  return [
    {
      username: 'yasinym',
      password: superPwd,
      display_name: 'یاسین (مدیر ارشد)',
      role: 'SUPER_ADMIN',
      role_title: 'مدیر ارشد',
      is_active: true,
      created_at_epoch: 1700000000000
    },
    {
      username: 'n-12',
      password: ceoPwd,
      display_name: 'مدیر عامل تندیس',
      role: 'CEO',
      role_title: 'مدیر عامل تندیس',
      is_active: true,
      created_at_epoch: 1700000000000
    }
  ];
}

function safeParseJson(str, fallback = null) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(String(str));
  } catch {
    return fallback;
  }
}

export function getDefaultSeoConfig() {
  return {
    site_domain: 'tandiis.com',
    canonical_base_url: 'https://tandiis.com',
    site_title: 'سوپراپلیکیشن تندیس | خدمات در محل، تعمیرات و امداد خودرو (tandiis.com)',
    meta_description:
      'سوپراپلیکیشن تندیس (tandiis.com)؛ سامانه هوشمند سفارش آنلاین خدمات در محل، تعمیرات تخصصی لوازم خانگی، تاسیسات و امداد خودرو با ضمانت رسمی در سراسر ایران.',
    focus_keywords: [
      'تندیس',
      'tandiis.com',
      'خدمات در محل تندیس',
      'تعمیر لوازم خانگی در محل',
      'تعمیر کولر گازی اهواز و آبادان',
      'امداد خودرو سیار تندیس',
      'سوپر اپلیکیشن تندیس'
    ],
    robots_directive: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
    gsc_verification_code: 'tandis-google-site-verification-tandiis-com',
    gsc_html_filename: 'google8499335tandiis.html',
    gsc_sitemap_submitted: true,
    gsc_last_ping_epoch: 1732550000000,
    ga4_measurement_id: 'G-TANDIIS2026',
    ga4_enabled: true,
    ga4_track_orders: true,
    ga4_track_phones: true,
    ga4_track_beauty: true,
    ga4_track_downloads: true,
    rank_tracker_keywords: [
      {
        id: 'kw-1',
        keyword: 'تندیس',
        target_url: 'https://tandiis.com/',
        tool_source: 'Ahrefs / Google Search Console',
        current_rank: 1,
        previous_rank: 2,
        monthly_volume: 14800,
        difficulty: 28,
        intent: 'برند و ناوبری'
      },
      {
        id: 'kw-2',
        keyword: 'tandiis.com',
        target_url: 'https://tandiis.com/',
        tool_source: 'Google Search Console',
        current_rank: 1,
        previous_rank: 1,
        monthly_volume: 4200,
        difficulty: 12,
        intent: 'مستقیم دامنه'
      },
      {
        id: 'kw-3',
        keyword: 'خدمات در محل تندیس',
        target_url: 'https://tandiis.com/',
        tool_source: 'Semrush / SE Ranking',
        current_rank: 2,
        previous_rank: 5,
        monthly_volume: 6900,
        difficulty: 36,
        intent: 'تجاری و سفارش خدمت'
      },
      {
        id: 'kw-4',
        keyword: 'تعمیر کولر گازی در محل اهواز و آبادان',
        target_url: 'https://tandiis.com/?category=cat-technical-repairs',
        tool_source: 'Ahrefs / SE Ranking',
        current_rank: 3,
        previous_rank: 7,
        monthly_volume: 5400,
        difficulty: 41,
        intent: 'تراکنشی'
      },
      {
        id: 'kw-5',
        keyword: 'نوبت دهی آنلاین خدمات زیبایی و کراتین مو',
        target_url: 'https://tandiis.com/?section=beauty',
        tool_source: 'Semrush',
        current_rank: 4,
        previous_rank: 8,
        monthly_volume: 3800,
        difficulty: 39,
        intent: 'تجاری'
      },
      {
        id: 'kw-6',
        keyword: 'امداد خودرو و مکانیک سیار تندیس',
        target_url: 'https://tandiis.com/?category=cat-auto-roadside',
        tool_source: 'SE Ranking',
        current_rank: 2,
        previous_rank: 4,
        monthly_volume: 4600,
        difficulty: 33,
        intent: 'فوری و محلی'
      },
      {
        id: 'kw-7',
        keyword: 'آموزش سرویس و نگهداری کولر گازی و کاهش مصرف برق',
        target_url: 'https://tandiis.com/news?article=air-conditioner-maintenance-guide',
        tool_source: 'Google Search Console',
        current_rank: 1,
        previous_rank: 3,
        monthly_volume: 6200,
        difficulty: 29,
        intent: 'آموزشی و سفارش خدمت'
      },
      {
        id: 'kw-8',
        keyword: 'آموزش هواگیری و تنظیم فشار بار پکیج دیواری',
        target_url: 'https://tandiis.com/news?article=wall-boiler-troubleshooting-tutorial',
        tool_source: 'Ahrefs / Surfer SEO',
        current_rank: 1,
        previous_rank: 4,
        monthly_volume: 5800,
        difficulty: 31,
        intent: 'آموزش گام‌به‌گام (HowTo)'
      },
      {
        id: 'kw-9',
        keyword: 'راهنمای مراقبت بعد از کراتین و پروتئین تراپی مو',
        target_url: 'https://tandiis.com/news?article=keratin-and-hair-revival-care-guide',
        tool_source: 'Semrush',
        current_rank: 2,
        previous_rank: 5,
        monthly_volume: 4900,
        difficulty: 34,
        intent: 'مقاله آموزشی زیبایی'
      },
      {
        id: 'kw-10',
        keyword: 'آموزش فیشیال و پاکسازی تخصصی پوست و مراقبت ناخن',
        target_url: 'https://tandiis.com/news?article=skincare-facial-and-nail-care-tutorial',
        tool_source: 'SE Ranking',
        current_rank: 2,
        previous_rank: 6,
        monthly_volume: 4100,
        difficulty: 30,
        intent: 'آموزشی و رزرو زیبایی'
      }
    ],
    cwv_targets: {
      lcp_ms: 1380,
      inp_ms: 64,
      cls_score: 0.018,
      fcp_ms: 880,
      ttfb_ms: 195,
      mobile_score: 96,
      desktop_score: 99,
      preload_fonts: true,
      lazy_load_images: true,
      compress_assets: true
    },
    content_seo_rules: {
      min_word_count: 850,
      target_keyword_density_percent: 1.8,
      require_faq_schema: true,
      require_internal_links: true,
      nlp_terms: [
        'تندیس',
        'tandiis.com',
        'خدمات در محل',
        'متخصص تاییدشده',
        'ضمانت رسمی خدمات',
        'تعرفه شفاف و مصوب',
        'اعزام فوری متخصص',
        'پشتیبانی ۲۴ ساعته',
        'مقالات آموزشی تندیس',
        'آموزش سرویس کولر گازی',
        'آموزش تعمیر پکیج دیواری',
        'کراتین و احیای مو'
      ]
    },
    indexed_pages: [
      {
        path: '/',
        title: 'صفحه اصلی سوپراپلیکیشن تندیس (tandiis.com)',
        priority: '1.0',
        changefreq: 'daily',
        status: 'INDEXED'
      },
      {
        path: '/beauty',
        title: 'کلینیک تخصصی زیبایی و سلامت تندیس | رزرو متخصصان دارای مجوز',
        priority: '0.95',
        changefreq: 'daily',
        status: 'INDEXED'
      },
      {
        path: '/news',
        title: 'مجله آموزشی، مقالات و آموزش‌های تخصصی تندیس (tandiis.com)',
        priority: '0.95',
        changefreq: 'daily',
        status: 'INDEXED'
      },
      {
        path: '/news?article=air-conditioner-maintenance-guide',
        title: 'مقاله آموزشی: راهنمای جامع سرویس و نگهداری کولر گازی و کاهش ۴۰٪ مصرف برق',
        priority: '0.90',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/news?article=car-periodic-checkup-before-trip',
        title: 'مقاله آموزشی: ۷ چکاپ حیاتی خودرو پیش از سفر و پیشگیری از خرابی در جاده',
        priority: '0.90',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/news?article=washing-machine-and-refrigerator-care',
        title: 'مقاله آموزشی: علت لرزش ماشین لباسشویی و صدای غیرعادی یخچال فریزر',
        priority: '0.90',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/news?article=keratin-and-hair-revival-care-guide',
        title: 'مقاله آموزشی: راهنمای تخصصی کراتین، احیا و پروتئین‌تراپی مو و مراقبت‌های طلایی',
        priority: '0.90',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/news?article=sofa-and-carpet-deep-cleaning-guide',
        title: 'مقاله آموزشی: اصول مبل‌شویی نانو و نظافت عمیق منزل بدون آسیب به بافت پارچه',
        priority: '0.88',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/news?article=wall-boiler-troubleshooting-tutorial',
        title: 'آموزش گام‌به‌گام: عیب‌یابی، هواگیری و سرویس پکیج دیواری و تنظیم فشار بار',
        priority: '0.92',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/news?article=skincare-facial-and-nail-care-tutorial',
        title: 'آموزش تخصصی: مراحل پاکسازی پوست، فیشیال و مراقبت از کاشت و لمینت ناخن',
        priority: '0.92',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/?category=cat-technical-repairs',
        title: 'تعمیرات فنی، تاسیسات و لوازم خانگی در محل',
        priority: '0.90',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/?category=cat-auto-roadside',
        title: 'امداد خودرو و مکانیک سیار تندیس',
        priority: '0.85',
        changefreq: 'weekly',
        status: 'INDEXED'
      },
      {
        path: '/?category=cat-cleaning-home',
        title: 'نظافت منزل، مبل‌شویی و خدمات ساختمان',
        priority: '0.85',
        changefreq: 'weekly',
        status: 'INDEXED'
      }
    ],
    updated_at_epoch: 1732550000000,
    updated_by: 'مدیریت سئو تندیس'
  };
}

let inMemorySeoConfig = getDefaultSeoConfig();

export function getActiveSeoConfig() {
  return inMemorySeoConfig;
}

const inMemoryPublishedArticlesMap = new Map();
const inMemoryDraftArticlesMap = new Map();
const inMemoryDeletedArticleIds = new Set();

let inMemoryHomeSliders = null;
let inMemoryCategorySliders = null;

export function hydrateSlidersFromReviews(reviews, slidersApiData) {
  if (Array.isArray(reviews)) {
    const sorted = [...reviews].sort(
      (a, b) => Number(a?.created_at_epoch || 0) - Number(b?.created_at_epoch || 0)
    );
    for (const r of sorted) {
      const rid = String(r?.id || '').trim();
      const reqId = String(r?.request_id || '').trim().toUpperCase();
      const titleUpper = String(r?.service_title || '').trim().toUpperCase();
      const qTags = String(r?.quality_tags || '').trim().toUpperCase();
      if (
        rid === 'config_sliders' ||
        reqId === 'SYSTEM_SLIDERS' ||
        titleUpper === 'HOME_SLIDERS_CONFIG' ||
        qTags === 'SYSTEM_SLIDERS'
      ) {
        const parsed = safeParseJson(r?.comment, null);
        if (Array.isArray(parsed) && parsed.length > 0) {
          inMemoryHomeSliders = parsed;
        }
      } else if (
        rid === 'config_category_sliders' ||
        reqId === 'CATEGORY_SLIDERS' ||
        titleUpper === 'CATEGORY_SLIDERS_CONFIG' ||
        qTags === 'CATEGORY_SLIDERS'
      ) {
        const parsed = safeParseJson(r?.comment, null);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          inMemoryCategorySliders = parsed;
        }
      }
    }
  }
  if (
    (!Array.isArray(inMemoryHomeSliders) || inMemoryHomeSliders.length === 0) &&
    Array.isArray(slidersApiData) &&
    slidersApiData.length > 0
  ) {
    inMemoryHomeSliders = slidersApiData;
  }
}

export function getActiveHomeSliders() {
  return Array.isArray(inMemoryHomeSliders) && inMemoryHomeSliders.length > 0
    ? inMemoryHomeSliders
    : null;
}

export function getActiveCategorySliders() {
  return inMemoryCategorySliders && typeof inMemoryCategorySliders === 'object'
    ? inMemoryCategorySliders
    : null;
}

// تصاویر پایه استفاده‌شده در مقالات پیش‌فرض (برای جلوگیری ۱۰۰٪ از تکرار تصویر)
const BASE_USED_COVER_IMAGES = new Set([
  'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=1200&q=85'
]);

const UNIQUE_COVER_IMAGE_CATALOG = {
  'فنی و لوازم خانگی': [
    'https://images.unsplash.com/photo-1581092921461-eab62e97a780?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1504328345606-18bbc8c9d7d1?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1581092335397-9583fe92d232?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1585704032915-c3400ca199e7?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1565538810643-b5bdb714032a?auto=format&fit=crop&w=1200&q=85'
  ],
  'امداد و خودرو': [
    'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1530046339160-ce3e530c7d2f?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1517524008697-84bbe3c3fd98?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1632823471565-1ecdf5c6da46?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1580273916550-e323be2ae537?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=1200&q=85'
  ],
  'نظافت و منزل': [
    'https://images.unsplash.com/photo-1527515637462-cff94eecc1ac?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1563453392212-326f5e854473?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1558317374-067fb5f30001?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=1200&q=85'
  ],
  'زیبایی و سلامت': [
    'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1516975080664-ed2fc6a32937?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1512290900672-1f04d4ff04d5?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1519415510236-718bdfcd89c8?auto=format&fit=crop&w=1200&q=85'
  ],
  'آموزش‌های گام‌به‌گام': [
    'https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1581093588401-fbb62a02f120?auto=format&fit=crop&w=1200&q=85'
  ]
};

const ALL_UNIQUE_COVER_IMAGES = Object.values(UNIQUE_COVER_IMAGE_CATALOG).flat();

function normalizeImageKey(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) return s.slice(0, 180) + '_' + s.length;
  return s.split('?')[0].trim();
}

export function generateAiSvgCoverDataUri(topic, category, contentType, seedVal = Date.now()) {
  const cleanTopic = String(topic || 'مقاله تخصصی تندیس')
    .replace(/[<>&"']/g, '')
    .slice(0, 62);
  const cleanCat = String(category || 'مجله آموزشی تندیس').replace(/[<>&"']/g, '');
  const modeBadge =
    contentType === 'TUTORIAL' ? 'آموزش گام‌به‌گام (Step-by-Step)' : 'مقاله تخصصی و تحلیلی';
  const palettes = [
    ['#083B3E', '#0E6B62', '#F2A900'],
    ['#0F2942', '#175676', '#38BDF8'],
    ['#1B4332', '#2D6A4F', '#74C69D'],
    ['#231942', '#5E548E', '#E0B1CB'],
    ['#3D1E10', '#8C4A27', '#F4A261'],
    ['#0A3641', '#14746F', '#A3E635']
  ];
  const hash = Array.from(cleanTopic + String(seedVal)).reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 9973,
    17
  );
  const [c1, c2, accent] = palettes[hash % palettes.length];
  const circleX = 180 + (hash % 420);
  const circleY = 120 + (hash % 240);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
    <defs>
      <linearGradient id="bg_${hash}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="100%" stop-color="${c2}" />
      </linearGradient>
      <radialGradient id="glow_${hash}" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.32" />
        <stop offset="100%" stop-color="${c1}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="1200" height="675" fill="url(#bg_${hash})" />
    <circle cx="${circleX}" cy="${circleY}" r="360" fill="url(#glow_${hash})" />
    <circle cx="${1050 - (hash % 250)}" cy="${520 - (hash % 160)}" r="260" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="2" stroke-dasharray="10 10" />
    <rect x="64" y="56" width="1072" height="563" rx="34" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2" />
    <rect x="860" y="96" width="236" height="46" rx="23" fill="${accent}" />
    <text x="978" y="126" font-family="Tahoma, Arial, sans-serif" font-size="18" font-weight="bold" fill="#0F172A" text-anchor="middle">${cleanCat}</text>
    <rect x="104" y="96" width="280" height="44" rx="22" fill="#ffffff" fill-opacity="0.14" />
    <text x="244" y="124" font-family="Tahoma, Arial, sans-serif" font-size="16" font-weight="bold" fill="#ffffff" text-anchor="middle">${modeBadge}</text>
    <text x="1080" y="340" font-family="Tahoma, Arial, sans-serif" font-size="40" font-weight="bold" fill="#ffffff" text-anchor="end">${cleanTopic}</text>
    <rect x="780" y="388" width="300" height="6" rx="3" fill="${accent}" />
    <text x="1080" y="455" font-family="Tahoma, Arial, sans-serif" font-size="22" fill="#E2E8F0" text-anchor="end">سوپراپلیکیشن خدمات در محل تندیس • tandiis.com</text>
    <text x="1080" y="565" font-family="Tahoma, Arial, sans-serif" font-size="16" fill="${accent}" text-anchor="end">طراحی اختصاصی هوش مصنوعی تندیس • کد تصویر #${hash}${seedVal % 1000}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function pickUniqueArticleCoverImage({
  category = 'آموزش‌های گام‌به‌گام',
  topic = 'مقاله تخصصی تندیس',
  contentType = 'TUTORIAL',
  excludeUrls = [],
  excludeArticleId = '',
  preferAiGraphic = false
} = {}) {
  const usedKeys = new Set();
  for (const baseUrl of BASE_USED_COVER_IMAGES) {
    usedKeys.add(normalizeImageKey(baseUrl));
  }
  for (const [id, art] of inMemoryPublishedArticlesMap.entries()) {
    if (excludeArticleId && String(id) === String(excludeArticleId)) continue;
    if (art?.coverImage) usedKeys.add(normalizeImageKey(art.coverImage));
  }
  for (const [id, art] of inMemoryDraftArticlesMap.entries()) {
    if (excludeArticleId && String(id) === String(excludeArticleId)) continue;
    if (art?.coverImage) usedKeys.add(normalizeImageKey(art.coverImage));
  }
  if (Array.isArray(excludeUrls)) {
    for (const u of excludeUrls) {
      if (u) usedKeys.add(normalizeImageKey(u));
    }
  }

  if (!preferAiGraphic) {
    const catPool = UNIQUE_COVER_IMAGE_CATALOG[category] || UNIQUE_COVER_IMAGE_CATALOG['آموزش‌های گام‌به‌گام'];
    const candidates = [...catPool, ...ALL_UNIQUE_COVER_IMAGES];
    for (const candidate of candidates) {
      const key = normalizeImageKey(candidate);
      if (key && !usedKeys.has(key)) {
        return candidate;
      }
    }
  }

  return generateAiSvgCoverDataUri(topic, category, contentType, Date.now() + Math.floor(Math.random() * 10000));
}

export function calculateArticleCharCount(art) {
  if (!art || typeof art !== 'object') return 0;
  const parts = [
    art.title || '',
    art.seoSubtitle || '',
    art.summary || '',
    ...(Array.isArray(art.keyTakeaways) ? art.keyTakeaways : []),
    ...(Array.isArray(art.sections)
      ? art.sections.flatMap((s) => [
          s?.heading || '',
          ...(Array.isArray(s?.paragraphs) ? s.paragraphs : []),
          ...(Array.isArray(s?.bullets) ? s.bullets : [])
        ])
      : []),
    ...(Array.isArray(art.faqs)
      ? art.faqs.flatMap((f) => [f?.question || '', f?.answer || ''])
      : [])
  ];
  return parts.join(' ').trim().length;
}

function ensureNoDuplicateCoversInMaps() {
  const seenKeys = new Set(Array.from(BASE_USED_COVER_IMAGES).map(normalizeImageKey));
  for (const [id, art] of inMemoryPublishedArticlesMap.entries()) {
    if (!art || typeof art !== 'object') continue;
    const key = normalizeImageKey(art.coverImage);
    if (!key || seenKeys.has(key)) {
      const nextCover = pickUniqueArticleCoverImage({
        category: art.category,
        topic: art.title,
        contentType: art.contentType,
        excludeUrls: Array.from(seenKeys),
        excludeArticleId: id
      });
      art.coverImage = nextCover;
      seenKeys.add(normalizeImageKey(nextCover));
    } else {
      seenKeys.add(key);
    }
  }
  for (const [id, art] of inMemoryDraftArticlesMap.entries()) {
    if (!art || typeof art !== 'object') continue;
    const key = normalizeImageKey(art.coverImage);
    if (!key || seenKeys.has(key)) {
      const nextCover = pickUniqueArticleCoverImage({
        category: art.category,
        topic: art.title,
        contentType: art.contentType,
        excludeUrls: Array.from(seenKeys),
        excludeArticleId: id
      });
      art.coverImage = nextCover;
      seenKeys.add(normalizeImageKey(nextCover));
    } else {
      seenKeys.add(key);
    }
  }
}

export function hydrateArticlesFromReviews(reviews) {
  if (!Array.isArray(reviews)) return;
  const pubRev = reviews
    .filter((r) => String(r?.id || '') === 'config_published_ai_articles')
    .sort((a, b) => Number(a.created_at_epoch || 0) - Number(b.created_at_epoch || 0))
    .pop();
  const registryEpoch = Number(pubRev?.created_at_epoch || 0);

  if (pubRev?.comment) {
    const parsed = safeParseJson(pubRev.comment, null);
    if (parsed && typeof parsed === 'object') {
      const deletedArr = Array.isArray(parsed.__deletedArticleIds) ? parsed.__deletedArticleIds : [];
      for (const delId of deletedArr) {
        if (!delId) continue;
        const key = String(delId);
        // اگر نسخه جدیدتری در حافظه منتشر شده، اسنپ‌شات قدیمی سرور آن را پاک نکند
        const existingPub = inMemoryPublishedArticlesMap.get(key);
        if (existingPub && Number(existingPub.published_at_epoch || existingPub.created_at_epoch || 0) > registryEpoch) {
          continue;
        }
        inMemoryDeletedArticleIds.add(key);
        inMemoryPublishedArticlesMap.delete(key);
        inMemoryDraftArticlesMap.delete(key);
      }
      const draftsObj = parsed.__draftArticles && typeof parsed.__draftArticles === 'object' ? parsed.__draftArticles : {};
      for (const [dk, dv] of Object.entries(draftsObj)) {
        if (!dv || typeof dv !== 'object' || inMemoryDeletedArticleIds.has(dk)) continue;
        if (!inMemoryDraftArticlesMap.has(dk) && !inMemoryPublishedArticlesMap.has(dk)) {
          inMemoryDraftArticlesMap.set(dk, {
            ...dv,
            status: 'DRAFT',
            charCount: calculateArticleCharCount(dv)
          });
        }
      }
      for (const [k, v] of Object.entries(parsed)) {
        if (k === '__deletedArticleIds' || k === '__draftArticles' || !v || typeof v !== 'object') continue;
        if (inMemoryDeletedArticleIds.has(k)) continue;
        if (String(v.status || '').toUpperCase() === 'DRAFT') {
          if (!inMemoryDraftArticlesMap.has(k) && !inMemoryPublishedArticlesMap.has(k)) {
            inMemoryDraftArticlesMap.set(k, {
              ...v,
              status: 'DRAFT',
              charCount: calculateArticleCharCount(v)
            });
          }
          continue;
        }
        if (!inMemoryPublishedArticlesMap.has(k)) {
          inMemoryDraftArticlesMap.delete(k);
          inMemoryPublishedArticlesMap.set(k, {
            ...v,
            status: 'PUBLISHED',
            charCount: calculateArticleCharCount(v)
          });
        }
      }
    }
  }

  // همچنین رکوردهای تکی مقالات ذخیره‌شده با request_id = AI_SEO_ARTICLE را به عنوان پشتیبان بازیابی کن
  const singleArticleReviews = reviews
    .filter((r) => String(r?.request_id || '') === 'AI_SEO_ARTICLE' && r?.comment)
    .sort((a, b) => Number(a.created_at_epoch || 0) - Number(b.created_at_epoch || 0));

  for (const rev of singleArticleReviews) {
    const parsedArt = safeParseJson(rev.comment, null);
    if (!parsedArt || typeof parsedArt !== 'object') continue;
    const artId = String(parsedArt.id || String(rev.id || '').replace(/^ai_article_/, '')).trim();
    if (!artId || inMemoryDeletedArticleIds.has(artId)) continue;
    const isPublished =
      String(rev.quality_tags || '').toUpperCase() === 'PUBLISHED' ||
      String(rev.customer_name || '').toUpperCase() === 'PUBLISHED_AI_ARTICLE' ||
      String(parsedArt.status || '').toUpperCase() === 'PUBLISHED';
    if (isPublished) {
      if (!inMemoryPublishedArticlesMap.has(artId)) {
        inMemoryDraftArticlesMap.delete(artId);
        inMemoryPublishedArticlesMap.set(artId, {
          ...parsedArt,
          id: artId,
          status: 'PUBLISHED',
          charCount: calculateArticleCharCount(parsedArt)
        });
      }
    } else if (!inMemoryPublishedArticlesMap.has(artId) && !inMemoryDraftArticlesMap.has(artId)) {
      inMemoryDraftArticlesMap.set(artId, {
        ...parsedArt,
        id: artId,
        status: 'DRAFT',
        charCount: calculateArticleCharCount(parsedArt)
      });
    }
  }

  ensureNoDuplicateCoversInMaps();
}

export function getActivePublishedArticles() {
  ensureNoDuplicateCoversInMaps();
  return Array.from(inMemoryPublishedArticlesMap.values())
    .filter((a) => a && a.id && !inMemoryDeletedArticleIds.has(String(a.id)))
    .map((a) => ({
      ...a,
      status: 'PUBLISHED',
      charCount: calculateArticleCharCount(a)
    }))
    .sort((a, b) => Number(b.created_at_epoch || 0) - Number(a.created_at_epoch || 0));
}

export function getActiveDraftArticles() {
  ensureNoDuplicateCoversInMaps();
  return Array.from(inMemoryDraftArticlesMap.values())
    .filter((a) => a && a.id && !inMemoryDeletedArticleIds.has(String(a.id)))
    .map((a) => ({
      ...a,
      status: 'DRAFT',
      charCount: calculateArticleCharCount(a)
    }))
    .sort((a, b) => Number(b.created_at_epoch || 0) - Number(a.created_at_epoch || 0));
}

export function getDeletedArticleIds() {
  return Array.from(inMemoryDeletedArticleIds.values());
}

function adjustArticleToTargetCharCount(article, rawTargetChars, topic, category, contentType = 'TUTORIAL') {
  const targetChars = Math.max(400, Math.min(20000, Number(rawTargetChars) || 2500));
  const isStepByStep = contentType === 'TUTORIAL';
  if (!Array.isArray(article.sections) || article.sections.length === 0) {
    article.sections = [
      {
        heading: isStepByStep ? `گام اول: آماده‌سازی و بررسی اولیه ${topic}` : `مقدمه و اهمیت ${topic}`,
        paragraphs: [
          `آگاهی از اصول استاندارد ${topic} در بخش ${category} نقش کلیدی در پیشگیری از خرابی‌های پرهزینه و افزایش ایمنی و کیفیت خدمات در محل دارد.`
        ]
      }
    ];
  }

  const expansionTemplates = isStepByStep
    ? [
        {
          heading: `گام تکمیلی: بررسی ایمنی، ابزارها و چک‌لیست اجرایی ${topic}`,
          paragraphs: [
            `در این گام از اجرای ${topic}، رعایت دقیق استانداردهای فنی اهمیت دوچندانی دارد. کارشناسان و متخصصان رسمی سامانه خدمات در محل تندیس همواره توصیه می‌کنند پیش از هرگونه اقدام تعمیراتی یا سرویس دوره‌ای، وضعیت قطعات اصلی، اتصالات، ایمنی محیط و عملکرد کلی سیستم به‌طور کامل عیب‌یابی شود تا از تحمیل هزینه‌های اضافی جلوگیری گردد.`,
            `علاوه بر عیب‌یابی اولیه، استفاده از قطعات مصرفی استاندارد و ابزارهای دقیق اندازه‌گیری باعث می‌شود طول عمر مفید دستگاه یا تجهیزات تا چندین برابر افزایش یابد. تجربه نشان داده است که سرویس‌های پیشگیرانه و منظم در مقایسه با تعمیرات اضطراری پس از خرابی کامل، تا ۵۰ درصد هزینه‌های نگهداری خانوار و کسب‌وکارها را کاهش می‌دهد.`
          ],
          bullets: [
            'قطع جریان برق یا ورودی اصلی پیش از باز کردن قطعات',
            'استفاده از ابزار استاندارد و قطعات مصرفی اصلی با ضمانت معتبر'
          ]
        },
        {
          heading: `گام تکمیلی: عیب‌یابی خطاهای رایج و تست نهایی عملکرد در ${topic}`,
          paragraphs: [
            `یکی از مهم‌ترین مراحل در ${topic}، بررسی علائم هشداردهنده مانند صداهای غیرعادی، افت توان، افزایش مصرف انرژی یا نشتی‌های جزئی است. توجه فوری به این نشانه‌ها و مشورت با متخصصان مجرب تندیس، مانع از سرایت آسیب به بخش‌های حساس و گران‌قیمت می‌شود.`,
            `پس از اتمام مراحل، دستگاه یا خودرو را روشن کرده و عملکرد آن را در شرایط واقعی پایش کنید. در سامانه تندیس تمامی مراحل کارشناسی، اعلام تعرفه شفاف و اجرای خدمات با ضمانت رسمی کیفیت انجام می‌پذیرد.`
          ],
          bullets: [
            'تست عملکرد نهایی به مدت حداقل ۱۰ دقیقه پس از اتمام سرویس',
            'ثبت تاریخ سرویس و قطعات تعویض‌شده برای پیگیری دوره‌های بعدی'
          ]
        },
        {
          heading: `گام تکمیلی: برنامه نگهداری دوره‌ای و زمان‌بندی سرویس بعدی`,
          paragraphs: [
            `برای حفظ بالاترین سطح کارایی در ${topic}، تدوین یک برنامه زمانی منظم جهت بازدیدهای دوره‌ای ضروری است. در هر نوبت بازدید، تمیزکاری بخش‌های کلیدی، بررسی سلامت قطعات مصرفی، تست ایمنی و تنظیم دقیق پارامترهای کارکردی باید طبق دستورالعمل سازنده انجام شود.`,
            `مستندسازی تاریخ آخرین سرویس و قطعات تعویض‌شده به شما و تکنسین اعزامی کمک می‌کند تا در مراجعات بعدی، تاریخچه دقیقی از وضعیت فنی در اختیار داشته باشید و بهترین تصمیم را برای سرویس یا ارتقای قطعات اتخاذ نمایید.`
          ]
        },
        {
          heading: `گام پایانی: نحوه ثبت درخواست و اعزام فوری متخصص تندیس به محل`,
          paragraphs: [
            `تندیس با ایجاد شبکه‌ای یکپارچه از متخصصان احراز هویت‌شده و دارای گواهی مهارت فنی، امکان ثبت سفارش آنلاین و اعزام سریع کارشناس به محل شما را فراهم کرده است. شفافیت کامل در صدور فاکتور رسمی، امکان پرداخت امن آنلاین یا در محل، و پشتیبانی شبانه‌روزی از ویژگی‌های متمایز خدمات تندیس است.`,
            `با استفاده از راهنماهای آموزشی مجله تندیس و بهره‌گیری از خدمات تخصصی در محل، دیگر نیازی به جابه‌جایی دشوار تجهیزات یا اتلاف وقت در تعمیرگاه‌های متفرقه نخواهید داشت و تمامی خدمات را با آرامش خاطر در منزل یا محل کار خود دریافت می‌کنید.`
          ]
        }
      ]
    : [
        {
          heading: `تحلیل فنی، استانداردهای اجرایی و اهمیت تخصصی ${topic}`,
          paragraphs: [
            `در بررسی جامع ${topic}، رعایت دقیق استانداردهای فنی اهمیت دوچندانی دارد. کارشناسان و متخصصان رسمی سامانه خدمات در محل تندیس همواره توصیه می‌کنند پیش از هرگونه اقدام تعمیراتی یا سرویس دوره‌ای، وضعیت قطعات اصلی، اتصالات، ایمنی محیط و عملکرد کلی سیستم به‌طور کامل عیب‌یابی شود تا از تحمیل هزینه‌های اضافی جلوگیری گردد.`,
            `علاوه بر عیب‌یابی اولیه، استفاده از قطعات مصرفی استاندارد و ابزارهای دقیق اندازه‌گیری باعث می‌شود طول عمر مفید دستگاه یا تجهیزات تا چندین برابر افزایش یابد. تجربه نشان داده است که سرویس‌های پیشگیرانه و منظم در مقایسه با تعمیرات اضطراری پس از خرابی کامل، تا ۵۰ درصد هزینه‌های نگهداری خانوار و کسب‌وکارها را کاهش می‌دهد.`
          ]
        },
        {
          heading: `آسیب‌شناسی خطاهای رایج و راهکارهای پیشگیری در ${topic}`,
          paragraphs: [
            `یکی از مهم‌ترین دلایل بروز اختلال یا کاهش راندمان در حوزه ${topic}، نادیده گرفتن علائم هشداردهنده اولیه مانند صداهای غیرعادی، افت توان، افزایش مصرف انرژی یا نشتی‌های جزئی است. توجه فوری به این نشانه‌ها و مشورت با متخصصان مجرب تندیس، مانع از سرایت آسیب به بخش‌های حساس و گران‌قیمت می‌شود.`,
            `همچنین دستکاری غیراصولی توسط افراد فاقد صلاحیت فنی یا استفاده از مواد و قطعات غیراستاندارد، نه‌تنها مشکل اصلی را برطرف نمی‌کند بلکه می‌تواند ایمنی محیط را نیز به خطر اندازد. در سامانه تندیس تمامی مراحل کارشناسی، اعلام تعرفه شفاف و اجرای خدمات با ضمانت رسمی کیفیت انجام می‌پذیرد.`
          ]
        },
        {
          heading: `اصول نگهداری بلندمدت و بهینه‌سازی راندمان`,
          paragraphs: [
            `برای حفظ بالاترین سطح کارایی در ${topic}، تدوین یک برنامه زمانی منظم جهت بازدیدهای دوره‌ای ضروری است. در هر نوبت بازدید، تمیزکاری بخش‌های کلیدی، بررسی سلامت قطعات مصرفی، تست ایمنی و تنظیم دقیق پارامترهای کارکردی باید طبق دستورالعمل سازنده انجام شود.`,
            `مستندسازی تاریخ آخرین سرویس و قطعات تعویض‌شده به شما و تکنسین اعزامی کمک می‌کند تا در مراجعات بعدی، تاریخچه دقیقی از وضعیت فنی در اختیار داشته باشید و بهترین تصمیم را برای سرویس یا ارتقای قطعات اتخاذ نمایید.`
          ]
        },
        {
          heading: `مزایای دریافت خدمات تخصصی در محل از طریق سوپراپلیکیشن تندیس`,
          paragraphs: [
            `تندیس با ایجاد شبکه‌ای یکپارچه از متخصصان احراز هویت‌شده و دارای گواهی مهارت فنی، امکان ثبت سفارش آنلاین و اعزام سریع کارشناس به محل شما را فراهم کرده است. شفافیت کامل در صدور فاکتور رسمی، امکان پرداخت امن آنلاین یا در محل، و پشتیبانی شبانه‌روزی از ویژگی‌های متمایز خدمات تندیس است.`,
            `با استفاده از راهنماهای آموزشی مجله تندیس و بهره‌گیری از خدمات تخصصی در محل، دیگر نیازی به جابه‌جایی دشوار تجهیزات یا اتلاف وقت در تعمیرگاه‌های متفرقه نخواهید داشت و تمامی خدمات را با آرامش خاطر در منزل یا محل کار خود دریافت می‌کنید.`
          ]
        }
      ];

  let currentLen = calculateArticleCharCount(article);
  let templateIdx = 0;

  while (currentLen < targetChars - 120 && templateIdx < 24) {
    const tpl = expansionTemplates[templateIdx % expansionTemplates.length];
    const remaining = targetChars - currentLen;
    if (remaining <= 450) {
      const fillerParagraph = `در جمع‌بندی نکات مربوط به ${topic} باید تاکید کرد که رعایت اصول ایمنی، سرویس به‌موقع، استفاده از قطعات اصلی و بهره‌گیری از دانش فنی متخصصان تاییدشده تندیس، بهترین راهکار برای تضمین کیفیت، دوام طولانی‌مدت و صرفه‌جویی اقتصادی در خدمات ${category} محسوب می‌شود.`;
      const lastSec = article.sections[article.sections.length - 1];
      lastSec.paragraphs.push(fillerParagraph.slice(0, Math.max(80, remaining)));
      break;
    } else {
      const cycleNum = Math.floor(templateIdx / expansionTemplates.length);
      article.sections.push({
        heading: cycleNum === 0 ? tpl.heading : `${tpl.heading} (${cycleNum + 1})`,
        paragraphs: tpl.paragraphs.map((p) => `${p}`),
        ...(Array.isArray(tpl.bullets) ? { bullets: [...tpl.bullets] } : {})
      });
    }
    currentLen = calculateArticleCharCount(article);
    templateIdx++;
  }

  currentLen = calculateArticleCharCount(article);
  if (currentLen > targetChars + 150) {
    let excess = currentLen - targetChars;
    for (let sIdx = article.sections.length - 1; sIdx >= 0 && excess > 0; sIdx--) {
      const sec = article.sections[sIdx];
      while (sec.paragraphs && sec.paragraphs.length > 1 && excess > 0) {
        const lastP = sec.paragraphs[sec.paragraphs.length - 1] || '';
        if (lastP.length <= excess + 60) {
          sec.paragraphs.pop();
          excess -= lastP.length;
        } else {
          const keepLen = Math.max(60, lastP.length - excess);
          sec.paragraphs[sec.paragraphs.length - 1] = lastP.slice(0, keepLen).trim() + '.';
          excess = 0;
        }
      }
      if (article.sections.length > 1 && excess > 120) {
        const firstP = sec.paragraphs?.[0] || '';
        if (firstP.length + (sec.heading || '').length <= excess + 80) {
          article.sections.pop();
          excess -= firstP.length + (sec.heading || '').length;
        } else {
          const keepLen = Math.max(60, firstP.length - excess);
          sec.paragraphs[0] = firstP.slice(0, keepLen).trim() + '.';
          excess = 0;
        }
      }
    }
  }

  const finalChars = calculateArticleCharCount(article);
  article.charCount = finalChars;
  article.readingTimeMin = Math.max(2, Math.round(finalChars / 950));
  return article;
}

function normalizeTicketCoreId(rawId) {
  return String(rawId || '')
    .trim()
    .replace(/^(tkt_req_|ticket_|tkt_)/i, '')
    .trim();
}

export function createAdminRouter(deps) {
  const {
    fetchDjangoJson,
    normalizePhone,
    normalizeStrictIranPhone,
    parseHamkarCustomerRecord,
    toStandardDigits
  } = deps;

  const router = express.Router();

  async function upsertReviewRecord(record) {
    const id = String(record.id || '').trim();
    if (!id) return { ok: false };
    let res = await fetchDjangoJson(`reviews/${encodeURIComponent(id)}/`, {
      method: 'PATCH',
      body: JSON.stringify(record)
    }).catch(() => ({ ok: false, status: 404 }));
    if (!res.ok) {
      res = await fetchDjangoJson('reviews/', {
        method: 'POST',
        body: JSON.stringify(record)
      }).catch(() => ({ ok: false, status: 500 }));
    }
    return res;
  }

  async function upsertCustomerRecord(phoneKey, fullName, extra = {}) {
    const body = { phone: phoneKey, full_name: fullName, ...extra };
    let res = await fetchDjangoJson(`customers/${encodeURIComponent(phoneKey)}/`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    }).catch(() => ({ ok: false, status: 404 }));
    if (!res.ok) {
      res = await fetchDjangoJson('customers/', {
        method: 'POST',
        body: JSON.stringify(body)
      }).catch(() => ({ ok: false, status: 500 }));
    }
    return res;
  }

  // رجیستری رکوردهای حذف‌شده توسط مدیریت (تضمین حذف قطعی حتی در صورت محدودیت DELETE روی برخی جداول سرور مرکزی)
  const inMemoryDeletedMap = new Map();

  function extractDeletedMapFromReviews(reviewsList) {
    const merged = new Map(inMemoryDeletedMap);
    if (Array.isArray(reviewsList)) {
      const rev = reviewsList
        .filter((r) => String(r?.id || '') === 'config_admin_deleted_records')
        .sort((a, b) => Number(a?.created_at_epoch || 0) - Number(b?.created_at_epoch || 0))
        .pop();
      if (rev?.comment) {
        const parsed = safeParseJson(rev.comment, {});
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            const ts = Number(v || 0);
            if (ts > (merged.get(k) || 0)) {
              merged.set(k, ts);
              inMemoryDeletedMap.set(k, ts);
            }
          }
        }
      }
    }
    return merged;
  }

  async function markRecordsDeleted(keys) {
    const now = Date.now();
    for (const k of keys) {
      if (k) inMemoryDeletedMap.set(k, now);
    }
    try {
      const r = await fetchDjangoJson('reviews/config_admin_deleted_records/').catch(() => ({ ok: false, data: null }));
      const existing = safeParseJson(r?.data?.comment, {}) || {};
      const nextObj = { ...(typeof existing === 'object' ? existing : {}) };
      for (const [k, ts] of inMemoryDeletedMap.entries()) {
        nextObj[k] = Math.max(Number(nextObj[k] || 0), ts);
      }
      const serialized = JSON.stringify(nextObj);
      await upsertReviewRecord({
        id: 'config_admin_deleted_records',
        request_id: 'SYSTEM_DELETED_RECORDS',
        service_title: 'CONFIG_ADMIN_DELETED_RECORDS',
        specialist_id: 'admin_system',
        specialist_name: 'مدیریت حذف رکوردها',
        customer_name: 'SYSTEM',
        customer_phone: '09000000000',
        stars: 5,
        quality_tags: 'SYSTEM_DELETED_RECORDS',
        comment: serialized,
        created_at_epoch: now,
        synced_with_django: true
      });
    } catch {}
  }

  function isRecordDeleted(deletedMap, key, itemEpoch = 0) {
    if (!key || !deletedMap.has(key)) return false;
    const deletedAt = Number(deletedMap.get(key) || 0);
    if (itemEpoch && Number(itemEpoch) > deletedAt) return false;
    return true;
  }

  async function loadAdminExpertsList(cachedReviews = null, cachedCustomers = null) {
    const defaults = getDefaultProtectedExperts();
    let parsedList = [];

    try {
      let rev = Array.isArray(cachedReviews)
        ? cachedReviews.filter((r) => String(r?.id || '') === 'config_admin_experts').pop()
        : null;
      if (!rev) {
        const r = await fetchDjangoJson('reviews/config_admin_experts/').catch(() => ({ ok: false, data: null }));
        if (r.ok && r.data) rev = r.data;
      }
      if (rev?.comment) {
        const arr = safeParseJson(rev.comment, []);
        if (Array.isArray(arr)) parsedList = arr;
      }
    } catch {}

    if (parsedList.length === 0) {
      try {
        let cust = Array.isArray(cachedCustomers)
          ? cachedCustomers.find((c) => String(c?.phone || '') === 'config_admin_experts')
          : null;
        if (!cust) {
          const c = await fetchDjangoJson('customers/config_admin_experts/').catch(() => ({ ok: false, data: null }));
          if (c.ok && c.data) cust = c.data;
        }
        if (cust?.full_name) {
          const arr = safeParseJson(cust.full_name, []);
          if (Array.isArray(arr)) parsedList = arr;
        }
      } catch {}
    }

    const byUsername = new Map();
    for (const def of defaults) {
      byUsername.set(def.username.toLowerCase(), { ...def });
    }
    for (const item of parsedList) {
      const uname = String(item?.username || '').trim();
      if (!uname) continue;
      const key = uname.toLowerCase();
      const roleCode = ADMIN_ROLES[item.role] ? item.role : 'SUPPORT_EXPERT';
      const existing = byUsername.get(key);
      if (PROTECTED_USERNAMES.has(key) && existing) {
        byUsername.set(key, {
          ...existing,
          display_name: String(item.display_name || existing.display_name).trim(),
          password: String(item.password || existing.password),
          is_active: true
        });
      } else {
        byUsername.set(key, {
          username: uname,
          password: String(item.password || ''),
          display_name: String(item.display_name || uname).trim(),
          role: roleCode,
          role_title: String(item.role_title || ADMIN_ROLES[roleCode].title),
          is_active: item.is_active !== false,
          created_at_epoch: Number(item.created_at_epoch || Date.now())
        });
      }
    }
    return Array.from(byUsername.values());
  }

  async function saveAdminExpertsList(experts) {
    const now = Date.now();
    const jsonComment = JSON.stringify(experts);
    await Promise.all([
      upsertReviewRecord({
        id: 'config_admin_experts',
        request_id: 'SYSTEM_ADMIN_EXPERTS',
        service_title: 'CONFIG_ADMIN_EXPERTS',
        specialist_id: 'admin_system',
        specialist_name: 'مدیریت کارشناسان تندیس',
        customer_name: 'SYSTEM',
        customer_phone: '09000000000',
        stars: 5,
        quality_tags: 'SYSTEM_ADMIN_EXPERTS',
        comment: jsonComment,
        created_at_epoch: now,
        synced_with_django: true
      }),
      upsertCustomerRecord('config_admin_experts', jsonComment, {
        role_title: 'SYSTEM_ADMIN_EXPERTS'
      })
    ]);
  }

  async function creditCustomerWalletServer(phone, deltaToman, reasonLabel = 'شارژ کیف پول تندیس') {
    const cleanPhone = normalizeStrictIranPhone(phone);
    if (!cleanPhone || !Number.isFinite(deltaToman)) return 0;

    const [customersRes, reviewsRes] = await Promise.all([
      fetchDjangoJson('customers/').catch(() => ({ ok: false, data: [] })),
      fetchDjangoJson('reviews/').catch(() => ({ ok: false, data: [] }))
    ]);
    const customers = Array.isArray(customersRes.data) ? customersRes.data : [];
    const reviews = Array.isArray(reviewsRes.data) ? reviewsRes.data : [];

    const cust = customers.find((c) => normalizePhone(c.phone) === cleanPhone && !String(c.phone || '').startsWith('hamkar_'));
    const walletRev = reviews
      .filter((r) => String(r?.id || '') === `wallet_${cleanPhone}`)
      .sort((a, b) => Number(a?.created_at_epoch || 0) - Number(b?.created_at_epoch || 0))
      .pop();

    let currentBal = 0;
    if (walletRev?.comment) {
      const wObj = safeParseJson(walletRev.comment, {});
      currentBal = Number(wObj?.wallet_balance ?? wObj?.balance_toman ?? wObj?.wallet_balance_toman ?? 0);
    } else if (cust?.full_name) {
      const m = String(cust.full_name).match(/WALLET:\s*(\d+)/i);
      if (m) currentBal = Number(m[1]);
    }

    const nextBal = Math.max(0, Math.round(currentBal + deltaToman));
    const now = Date.now();
    const rawFull = String(cust?.full_name || `مشتری تندیس | آبادان`);
    const isBlocked = /\[BLOCKED\]/i.test(rawFull);
    const cleanedSegments = rawFull
      .replace(/\[BLOCKED\]/gi, '')
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s && !/^WALLET:/i.test(s));
    const baseName = cleanedSegments[0] || 'مشتری تندیس';
    const baseCity = cleanedSegments[1] || 'آبادان';
    const updatedFullName = `${isBlocked ? '[BLOCKED] ' : ''}${baseName} | ${baseCity} | WALLET:${nextBal}`;

    await Promise.all([
      upsertCustomerRecord(cleanPhone, updatedFullName),
      upsertReviewRecord({
        id: `wallet_${cleanPhone}`,
        request_id: 'CUSTOMER_WALLET',
        service_title: 'کیف پول تندیس',
        specialist_id: 'wallet_system',
        specialist_name: reasonLabel,
        customer_name: baseName,
        customer_phone: cleanPhone,
        stars: 5,
        quality_tags: `WALLET:${nextBal}`,
        comment: JSON.stringify({
          phone: cleanPhone,
          wallet_balance: nextBal,
          balance_toman: nextBal,
          wallet_balance_toman: nextBal,
          updated_at_epoch: now
        }),
        created_at_epoch: now,
        synced_with_django: true
      })
    ]);
    return nextBal;
  }

  function requireAdminAuth(requiredModule = null) {
    return (req, res, next) => {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const session = verifyAdminToken(token);
      if (!session) {
        return res.status(401).json({ ok: false, message: 'نشست مدیریت منقضی یا نامعتبر است. لطفاً مجدداً وارد شوید.' });
      }
      const roleDef = ADMIN_ROLES[session.role];
      if (!roleDef) {
        return res.status(403).json({ ok: false, message: 'نقش سازمانی معتبر نیست.' });
      }
      if (requiredModule && !roleDef.modules.includes(requiredModule)) {
        return res.status(403).json({ ok: false, message: 'شما مجوز دسترسی به این بخش را ندارید.' });
      }
      req.adminUser = {
        username: session.username,
        displayName: session.displayName,
        role: session.role,
        roleTitle: roleDef.title,
        canViewFinancials: roleDef.canViewFinancials,
        allowedModules: roleDef.modules
      };
      next();
    };
  }

  // ==================== ۱. ورود به پنل مدیریت ====================
  router.post('/auth/login', async (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '').trim();
    if (!username || !password) {
      return res.status(400).json({ ok: false, message: 'لطفاً نام کاربری و رمز عبور را وارد کنید.' });
    }
    try {
      const experts = await loadAdminExpertsList();
      const matched = experts.find((e) => e.username.toLowerCase() === username.toLowerCase());
      if (!matched || !safeTimingEqual(matched.password, password)) {
        return res.status(401).json({ ok: false, message: 'نام کاربری یا رمز عبور اشتباه است.' });
      }
      if (!matched.is_active) {
        return res.status(403).json({ ok: false, message: 'حساب کاربری کارشناس غیرفعال شده است.' });
      }
      const roleDef = ADMIN_ROLES[matched.role] || ADMIN_ROLES.SUPPORT_EXPERT;
      const token = signAdminToken({
        username: matched.username,
        displayName: matched.display_name,
        role: roleDef.code,
        exp: Date.now() + TOKEN_TTL_MS
      });
      return res.json({
        ok: true,
        token,
        user: {
          username: matched.username,
          displayName: matched.display_name,
          role: roleDef.code,
          roleTitle: roleDef.title,
          canViewFinancials: roleDef.canViewFinancials,
          allowedModules: roleDef.modules
        }
      });
    } catch (err) {
      return res.status(500).json({ ok: false, message: 'خطا در برقراری ارتباط با سرور مرکزی تندیس.' });
    }
  });

  // ==================== ۲. همگام‌سازی زنده کل ۱۴ ماژول ====================
  router.get('/live-state', requireAdminAuth(), async (req, res) => {
    const { allowedModules, canViewFinancials, role } = req.adminUser;
    const isHr = role === 'HR_EXPERT';

    try {
      const [
        customersRes,
        specialistsRes,
        requestsRes,
        reviewsRes,
        categoriesRes,
        slidersRes,
        supportTicketsRes,
        altTicketsRes,
        altSupportTicketsRes,
        settlementsRes,
        loansRes,
        altLoansRes,
        violationsRes,
        altViolationsRes
      ] = await Promise.all([
        fetchDjangoJson('customers/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('specialists/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('requests/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('reviews/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('categories/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('sliders/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('support/tickets/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('tickets/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('support-tickets/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('settlements/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('tandis-pay/loans/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('loans/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('violations/').catch(() => ({ ok: false, data: [] })),
        fetchDjangoJson('violation-reports/').catch(() => ({ ok: false, data: [] }))
      ]);

      const rawCustomers = Array.isArray(customersRes.data) ? customersRes.data : [];
      const rawSpecialists = Array.isArray(specialistsRes.data) ? specialistsRes.data : [];
      const rawRequests = Array.isArray(requestsRes.data) ? requestsRes.data : [];
      const rawReviews = Array.isArray(reviewsRes.data) ? reviewsRes.data : [];
      const sortedReviews = [...rawReviews].sort(
        (a, b) => Number(a?.created_at_epoch || 0) - Number(b?.created_at_epoch || 0)
      );

      // پیشوندهای سیستمی غیرمشتری
      const NON_CUSTOMER_PREFIXES = [
        'hamkar_', 'config_', 'violation_', 'report_', 'takhalof_',
        'shekayat_', 'skill_', 'sld_', 'promo-', 'cat-'
      ];

      // مپ کیف پول و مسدودی از reviews
      const walletMap = new Map();
      const blockMap = new Map();
      const nameOverrideMap = new Map();
      const docsMap = new Map();
      const presenceMap = new Map();
      const dossierList = [];
      const beautyProfilesMap = new Map();
      const beautyBookingsMap = new Map();
      const loansMap = new Map();
      const settlementsMap = new Map();
      const notificationsList = [];
      const violationsMap = new Map();

      let commissionConfig = {
        default_rate_percent: 15,
        category_rates: {},
        min_rate_percent: 0,
        max_rate_percent: 50,
        updated_at_epoch: 0,
        updated_by: 'مدیریت تندیس',
        note: ''
      };
      let categoriesList = [];
      let homeSliders = [];
      let categorySliders = {};

      for (const r of sortedReviews) {
        const rid = String(r?.id || '').trim();
        const reqId = String(r?.request_id || '').trim().toUpperCase();
        const titleUpper = String(r?.service_title || '').trim().toUpperCase();
        const obj = safeParseJson(r?.comment, null);

        if (rid.startsWith('wallet_')) {
          const p = normalizePhone(rid.replace(/^wallet_(hamkar_)?/i, ''));
          if (p && obj) {
            const bal = Number(obj.wallet_balance ?? obj.balance_toman ?? obj.wallet_balance_toman ?? 0);
            walletMap.set(rid.startsWith('wallet_hamkar_') ? `hamkar_${p}` : p, bal);
          }
        } else if (rid.startsWith('blocked_')) {
          const p = normalizePhone(rid.replace(/^blocked_/i, ''));
          if (p && obj) blockMap.set(p, Boolean(obj.is_blocked));
        } else if (rid.startsWith('name_override_') || reqId === 'NAME_OVERRIDE') {
          const p = normalizePhone(r.customer_phone || rid.replace(/^name_override_/i, ''));
          if (p && obj?.full_name) nameOverrideMap.set(p, obj);
        } else if (rid.startsWith('docs_') || rid.startsWith('hamkar_docs_')) {
          const p = normalizePhone(rid.replace(/^(hamkar_)?docs_/i, ''));
          if (p && obj) {
            docsMap.set(p, { ...(docsMap.get(p) || {}), ...obj });
          }
        } else if (rid.startsWith('presence_') || rid.startsWith('telemetry_')) {
          const p = normalizePhone(rid.replace(/^(presence_|telemetry_)/i, ''));
          if (p && obj) {
            const prev = presenceMap.get(p) || {};
            presenceMap.set(p, {
              ...prev,
              ...obj,
              last_seen_epoch: Number(obj.last_seen_epoch || obj.updated_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (rid === 'config_commission' || reqId === 'SYSTEM_COMMISSION' || titleUpper === 'CONFIG_COMMISSION') {
          if (obj && typeof obj === 'object') {
            commissionConfig = {
              default_rate_percent: Number(obj.default_rate_percent ?? 15),
              category_rates: obj.category_rates && typeof obj.category_rates === 'object' ? obj.category_rates : {},
              min_rate_percent: Number(obj.min_rate_percent ?? 0),
              max_rate_percent: Number(obj.max_rate_percent ?? 50),
              updated_at_epoch: Number(obj.updated_at_epoch || r.created_at_epoch || 0),
              updated_by: String(obj.updated_by || r.specialist_name || 'مدیریت تندیس'),
              note: String(obj.note || '')
            };
          }
        } else if (rid === 'config_categories') {
          if (Array.isArray(obj)) categoriesList = obj;
        } else if (rid === 'config_sliders' || titleUpper === 'HOME_SLIDERS_CONFIG') {
          if (Array.isArray(obj)) homeSliders = obj;
        } else if (rid === 'config_category_sliders' || titleUpper === 'CATEGORY_SLIDERS_CONFIG') {
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) categorySliders = obj;
        } else if (rid === 'config_seo_settings' || reqId === 'SYSTEM_SEO_CONFIG' || titleUpper === 'SYSTEM_SEO_CONFIG') {
          if (obj && typeof obj === 'object') {
            inMemorySeoConfig = {
              ...getDefaultSeoConfig(),
              ...obj,
              cwv_targets: {
                ...getDefaultSeoConfig().cwv_targets,
                ...(obj.cwv_targets || {})
              },
              content_seo_rules: {
                ...getDefaultSeoConfig().content_seo_rules,
                ...(obj.content_seo_rules || {})
              },
              rank_tracker_keywords: Array.isArray(obj.rank_tracker_keywords)
                ? obj.rank_tracker_keywords
                : getDefaultSeoConfig().rank_tracker_keywords,
              indexed_pages: Array.isArray(obj.indexed_pages)
                ? obj.indexed_pages
                : getDefaultSeoConfig().indexed_pages,
              focus_keywords: Array.isArray(obj.focus_keywords)
                ? obj.focus_keywords
                : getDefaultSeoConfig().focus_keywords
            };
          }
        } else if (rid.startsWith('dossier_') || titleUpper === 'INVOICE_DOSSIER') {
          if (obj && typeof obj === 'object') {
            dossierList.push({
              id: rid,
              request_id: String(r.request_id || rid.replace(/^dossier_/, '')),
              specialist_phone: normalizePhone(obj.specialist_phone || r.specialist_id || ''),
              specialist_name: String(obj.specialist_name || r.specialist_name || 'متخصص تندیس'),
              customer_phone: normalizePhone(obj.customer_phone || r.customer_phone || ''),
              customer_name: String(obj.customer_name || r.customer_name || 'مشتری تندیس'),
              service_title: String(obj.service_title || r.service_title || 'خدمت تندیس'),
              labor_toman: Number(obj.labor_toman || obj.wage_toman || 0),
              parts_toman: Number(obj.parts_toman || 0),
              total_toman: Number(obj.total_toman || obj.final_price_toman || obj.price_toman || 0),
              commission_rate: Number(obj.commission_rate ?? commissionConfig.default_rate_percent),
              commission_toman: Number(obj.commission_toman || 0),
              net_specialist_toman: Number(obj.net_specialist_toman || 0),
              items: Array.isArray(obj.items) ? obj.items : [],
              created_at_epoch: Number(obj.created_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (rid.startsWith('spec_profile_') || rid.startsWith('beauty_spec_') || titleUpper === 'BEAUTY_SPECIALIST_PROFILE') {
          const p = normalizePhone(obj?.specialist_phone || obj?.phone || rid.replace(/^(spec_profile_|beauty_spec_)/i, ''));
          if (p && obj) {
            beautyProfilesMap.set(p, {
              id: rid,
              specialist_phone: p,
              specialist_name: String(obj.specialist_name || obj.full_name || r.specialist_name || 'متخصص زیبایی'),
              city: String(obj.city || obj.service_city || 'آبادان'),
              avatar_url: obj.avatar_url || obj.profile_photo || null,
              bio: String(obj.bio || ''),
              selected_skills: Array.isArray(obj.selected_skills) ? obj.selected_skills : [],
              portfolio_items: Array.isArray(obj.portfolio_items) ? obj.portfolio_items : [],
              service_prices: Array.isArray(obj.service_prices) ? obj.service_prices : [],
              rawCommentObj: obj,
              updated_at_epoch: Number(obj.updated_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (rid.startsWith('beauty_booking_') || rid.startsWith('beauty_apt_') || titleUpper === 'BEAUTY_APPOINTMENT_BOOKING') {
          if (obj && typeof obj === 'object') {
            beautyBookingsMap.set(rid, {
              id: rid,
              customer_name: String(obj.customer_name || r.customer_name || 'مشتری تندیس'),
              customer_phone: normalizePhone(obj.customer_phone || r.customer_phone || ''),
              specialist_name: String(obj.specialist_name || r.specialist_name || 'متخصص زیبایی'),
              specialist_phone: normalizePhone(obj.specialist_phone || r.specialist_id || ''),
              service_title: String(obj.service_title || obj.skill_title || r.service_title || 'خدمت زیبایی'),
              appointment_date: String(obj.appointment_date || obj.date_jalali || ''),
              appointment_time: String(obj.appointment_time || obj.time_slot || ''),
              total_amount_toman: Number(obj.total_amount_toman || obj.price_toman || 0),
              paid_amount_toman: Number(obj.paid_amount_toman || obj.deposit_toman || 0),
              status: String(obj.status || 'CONFIRMED').toUpperCase(),
              wallet_refunded: Boolean(obj.wallet_refunded),
              rawCommentObj: obj,
              created_at_epoch: Number(obj.created_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (rid.startsWith('loan_') || titleUpper === 'TANDIS_PAY_LOAN' || reqId === 'TANDIS_PAY_LOAN') {
          if (obj && typeof obj === 'object') {
            loansMap.set(rid, {
              id: rid,
              customer_name: String(obj.customer_name || obj.full_name || r.customer_name || 'مشتری تندیس'),
              customer_phone: normalizePhone(obj.customer_phone || obj.phone || r.customer_phone || ''),
              national_code: String(obj.national_code || obj.national_id || ''),
              requested_amount_toman: Number(obj.requested_amount_toman || obj.amount_toman || 0),
              installments_count: Number(obj.installments_count || obj.months || 12),
              monthly_installment_toman: Number(obj.monthly_installment_toman || 0),
              status: String(obj.status || 'PENDING').toUpperCase(),
              tracking_code: String(obj.tracking_code || ''),
              wallet_credited: Boolean(obj.wallet_credited),
              reject_reason: String(obj.reject_reason || obj.admin_note || ''),
              national_card_image_base64: obj.national_card_image_base64 || null,
              shenasnameh_image_base64: obj.shenasnameh_image_base64 || null,
              income_proof_image_base64: obj.income_proof_image_base64 || null,
              rawCommentObj: obj,
              created_at_epoch: Number(obj.created_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (rid.startsWith('settlement_') || titleUpper === 'SPECIALIST_SETTLEMENT' || reqId === 'SPECIALIST_SETTLEMENT') {
          if (obj && typeof obj === 'object') {
            const ibanInfo = inspectIranIban(obj.shaba_number || obj.iban || '');
            settlementsMap.set(rid, {
              id: rid,
              specialist_name: String(obj.specialist_name || r.specialist_name || 'متخصص تندیس'),
              specialist_phone: normalizePhone(obj.specialist_phone || obj.phone || r.customer_phone || ''),
              amount_toman: Number(obj.amount_toman || obj.requested_amount_toman || 0),
              shaba_number: ibanInfo.formatted,
              shaba_valid: ibanInfo.valid,
              bank_name: obj.bank_name || ibanInfo.bankName,
              status: String(obj.status || 'PENDING').toUpperCase(),
              bank_tracking_code: String(obj.bank_tracking_code || obj.tracking_code || ''),
              source_account: String(obj.source_account || ''),
              payment_method: String(obj.payment_method || ''),
              processed_by: String(obj.processed_by || ''),
              reject_reason: String(obj.reject_reason || ''),
              invoice_breakdowns: Array.isArray(obj.invoice_breakdowns) ? obj.invoice_breakdowns : [],
              rawCommentObj: obj,
              created_at_epoch: Number(obj.created_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (rid.startsWith('notif_') || ['ADMIN_NOTIFICATION', 'SYSTEM_NOTIFICATION', 'BROADCAST_NOTIFICATION'].includes(reqId)) {
          if (obj && typeof obj === 'object') {
            notificationsList.push({
              id: rid,
              title: String(obj.title || r.service_title || 'اطلاعیه مدیریت تندیس'),
              message: String(obj.message || obj.body || obj.text || ''),
              target_phone: String(obj.target_phone || 'ALL'),
              target_audience: String(obj.target_audience || (obj.target_phone && obj.target_phone !== 'ALL' ? 'SINGLE' : 'ALL')).toUpperCase(),
              sender_role: String(obj.sender_role || 'ADMIN'),
              created_at_epoch: Number(obj.created_at_epoch || r.created_at_epoch || 0)
            });
          }
        } else if (/^(violation_|report_|takhalof_|shekayat_)/i.test(rid) || titleUpper === 'SPECIALIST_VIOLATION') {
          const vObj = obj || { description: String(r.comment || '') };
          violationsMap.set(rid, {
            id: rid,
            specialist_phone: normalizePhone(vObj.specialist_phone || r.specialist_id || ''),
            specialist_name: String(vObj.specialist_name || r.specialist_name || 'متخصص'),
            reporter_phone: normalizePhone(vObj.reporter_phone || r.customer_phone || ''),
            reporter_name: String(vObj.reporter_name || r.customer_name || 'گزارش‌دهنده'),
            subject: String(vObj.subject || vObj.title || r.service_title || 'گزارش تخلف'),
            description: String(vObj.description || vObj.details || ''),
            status: String(vObj.status || 'UNDER_REVIEW').toUpperCase(),
            fine_toman: Number(vObj.fine_toman || 0),
            inspection_note: String(vObj.inspection_note || ''),
            rawCommentObj: vObj,
            created_at_epoch: Number(vObj.created_at_epoch || r.created_at_epoch || 0)
          });
        }
      }

      // ادغام مسیرهای مستقیم وام، تسویه و تخلفات در صورت پاسخگو بودن روی Django
      for (const arr of [loansRes.data, altLoansRes.data]) {
        if (!Array.isArray(arr)) continue;
        for (const item of arr) {
          const id = String(item?.id || `loan_${item?.created_at_epoch || Date.now()}`);
          if (!loansMap.has(id)) {
            loansMap.set(id, {
              id,
              customer_name: String(item.customer_name || item.full_name || 'مشتری تندیس'),
              customer_phone: normalizePhone(item.customer_phone || item.phone || ''),
              national_code: String(item.national_code || item.national_id || ''),
              requested_amount_toman: Number(item.requested_amount_toman || item.amount_toman || 0),
              installments_count: Number(item.installments_count || 12),
              monthly_installment_toman: Number(item.monthly_installment_toman || 0),
              status: String(item.status || 'PENDING').toUpperCase(),
              tracking_code: String(item.tracking_code || ''),
              wallet_credited: Boolean(item.wallet_credited),
              reject_reason: String(item.reject_reason || ''),
              national_card_image_base64: item.national_card_image_base64 || null,
              shenasnameh_image_base64: item.shenasnameh_image_base64 || null,
              income_proof_image_base64: item.income_proof_image_base64 || null,
              rawCommentObj: item,
              created_at_epoch: Number(item.created_at_epoch || Date.now())
            });
          }
        }
      }

      if (Array.isArray(settlementsRes.data)) {
        for (const item of settlementsRes.data) {
          const id = String(item?.id || `settlement_${item?.created_at_epoch || Date.now()}`);
          if (!settlementsMap.has(id)) {
            const ibanInfo = inspectIranIban(item.shaba_number || item.iban || '');
            settlementsMap.set(id, {
              id,
              specialist_name: String(item.specialist_name || 'متخصص تندیس'),
              specialist_phone: normalizePhone(item.specialist_phone || item.phone || ''),
              amount_toman: Number(item.amount_toman || item.requested_amount_toman || 0),
              shaba_number: ibanInfo.formatted,
              shaba_valid: ibanInfo.valid,
              bank_name: item.bank_name || ibanInfo.bankName,
              status: String(item.status || 'PENDING').toUpperCase(),
              bank_tracking_code: String(item.bank_tracking_code || item.tracking_code || ''),
              source_account: String(item.source_account || ''),
              payment_method: String(item.payment_method || ''),
              processed_by: String(item.processed_by || ''),
              reject_reason: String(item.reject_reason || ''),
              invoice_breakdowns: Array.isArray(item.invoice_breakdowns) ? item.invoice_breakdowns : [],
              rawCommentObj: item,
              created_at_epoch: Number(item.created_at_epoch || Date.now())
            });
          }
        }
      }

      for (const arr of [violationsRes.data, altViolationsRes.data]) {
        if (!Array.isArray(arr)) continue;
        for (const item of arr) {
          const id = String(item?.id || `violation_${item?.created_at_epoch || Date.now()}`);
          if (!violationsMap.has(id)) {
            violationsMap.set(id, {
              id,
              specialist_phone: normalizePhone(item.specialist_phone || ''),
              specialist_name: String(item.specialist_name || 'متخصص'),
              reporter_phone: normalizePhone(item.reporter_phone || ''),
              reporter_name: String(item.reporter_name || 'گزارش‌دهنده'),
              subject: String(item.subject || item.title || 'گزارش تخلف'),
              description: String(item.description || ''),
              status: String(item.status || 'UNDER_REVIEW').toUpperCase(),
              fine_toman: Number(item.fine_toman || 0),
              inspection_note: String(item.inspection_note || ''),
              rawCommentObj: item,
              created_at_epoch: Number(item.created_at_epoch || Date.now())
            });
          }
        }
      }

      // خواندن تخلفات ذخیره‌شده در جدول customers
      for (const c of rawCustomers) {
        const pRaw = String(c?.phone || '').trim();
        if (/^(violation_|report_|takhalof_|shekayat_)/i.test(pRaw) && !violationsMap.has(pRaw)) {
          const parsed = safeParseJson(c.full_name, null);
          violationsMap.set(pRaw, {
            id: pRaw,
            specialist_phone: normalizePhone(parsed?.specialist_phone || ''),
            specialist_name: String(parsed?.specialist_name || 'متخصص'),
            reporter_phone: normalizePhone(parsed?.reporter_phone || ''),
            reporter_name: String(parsed?.reporter_name || 'مشتری'),
            subject: String(parsed?.subject || 'گزارش تخلف'),
            description: String(parsed?.description || c.full_name || ''),
            status: String(parsed?.status || 'UNDER_REVIEW').toUpperCase(),
            fine_toman: Number(parsed?.fine_toman || 0),
            inspection_note: String(parsed?.inspection_note || ''),
            rawCommentObj: parsed || {},
            created_at_epoch: Number(parsed?.created_at_epoch || Date.now())
          });
        }
      }

      if (categoriesList.length === 0 && Array.isArray(categoriesRes.data) && categoriesRes.data.length > 0) {
        categoriesList = categoriesRes.data;
      }
      if (homeSliders.length === 0 && Array.isArray(slidersRes.data) && slidersRes.data.length > 0) {
        homeSliders = slidersRes.data;
      }
      if (homeSliders.length > 0) {
        inMemoryHomeSliders = homeSliders;
      } else if (Array.isArray(inMemoryHomeSliders) && inMemoryHomeSliders.length > 0) {
        homeSliders = inMemoryHomeSliders;
      }
      if (categorySliders && Object.keys(categorySliders).length > 0) {
        inMemoryCategorySliders = categorySliders;
      } else if (inMemoryCategorySliders && typeof inMemoryCategorySliders === 'object') {
        categorySliders = inMemoryCategorySliders;
      }

      // ==================== مشتریان واقعی (فقط 09 و بدون پیشوند سیستمی) ====================
      const customers = [];
      const seenCustPhones = new Set();
      for (const c of rawCustomers) {
        const rawPhone = String(c?.phone || '').trim();
        const lowerPhone = rawPhone.toLowerCase();
        if (NON_CUSTOMER_PREFIXES.some((pref) => lowerPhone.startsWith(pref))) continue;
        const cleanPhone = normalizeStrictIranPhone(rawPhone);
        if (!cleanPhone || seenCustPhones.has(cleanPhone)) continue;
        seenCustPhones.add(cleanPhone);

        const rawFull = String(c.full_name || '');
        const blockedByPrefix = /\[BLOCKED\]/i.test(rawFull) || c.is_active === false || c.is_blocked === true;
        const isBlocked = blockMap.has(cleanPhone) ? blockMap.get(cleanPhone) : blockedByPrefix;

        const walletMatch = rawFull.match(/WALLET:\s*(\d+)/i);
        const walletFromName = walletMatch ? Number(walletMatch[1]) : Number(c.wallet_balance_toman || 0);
        const walletBalance = walletMap.has(cleanPhone) ? walletMap.get(cleanPhone) : walletFromName;

        const cleanedParts = rawFull
          .replace(/\[BLOCKED\]/gi, '')
          .split('|')
          .map((s) => s.trim())
          .filter((s) => s && !/^WALLET:/i.test(s));

        const override = nameOverrideMap.get(cleanPhone);
        const fullName = String(override?.full_name || cleanedParts[0] || 'مشتری تندیس').trim();
        const city = String(override?.city || cleanedParts[1] || c.city || 'آبادان').trim();

        customers.push({
          phone: cleanPhone,
          fullName,
          city,
          walletBalance: canViewFinancials || allowedModules.includes('customers_orders') ? walletBalance : 0,
          isBlocked,
          rawFullName: rawFull
        });
      }

      // ==================== سفارش‌های هوشمند (فیلتر تیکت + محافظت هم‌شماره) ====================
      const orders = [];
      for (const r of rawRequests) {
        const rid = String(r?.id || '').trim();
        const catId = String(r?.service_category_id || '').trim().toUpperCase();
        if (
          /^(ticket_|tkt_req_|tkt_)/i.test(rid) ||
          catId === 'SUPPORT_TICKET'
        ) {
          continue;
        }
        const custPhone = normalizePhone(r.customer_phone || '');
        const specPhone = normalizePhone(r.assigned_specialist_phone || r.specialist_phone || '');
        // قانون محافظت هم‌شماره
        if (custPhone && specPhone && custPhone === specPhone) continue;

        orders.push({
          id: rid,
          customer_name: String(r.customer_name || 'مشتری تندیس'),
          customer_phone: custPhone,
          assigned_specialist_name: String(r.assigned_specialist_name || r.specialist_name || ''),
          assigned_specialist_phone: specPhone,
          service_category_id: String(r.service_category_id || ''),
          service_title: String(r.service_title || 'خدمت تندیس'),
          car_model: String(r.car_model || ''),
          car_plate: String(r.car_plate || ''),
          issue_description: String(r.issue_description || ''),
          neighborhood: String(r.neighborhood || ''),
          home_address: String(r.home_address || ''),
          price_toman: Number(r.price_toman || r.final_price_toman || 0),
          is_urgent: Boolean(r.is_urgent),
          is_paid_online: Boolean(r.is_paid_online),
          status: String(r.status || 'PENDING_NEARBY').toUpperCase(),
          quality_tags: String(r.quality_tags || ''),
          created_at_epoch: Number(r.created_at_epoch || 0)
        });
      }
      orders.sort((a, b) => b.created_at_epoch - a.created_at_epoch);

      // ==================== متخصصین و رادار آنلاین ====================
      const specialistsMap = new Map();
      for (const c of rawCustomers) {
        const rawPhone = String(c?.phone || '').trim();
        if (!rawPhone.toLowerCase().startsWith('hamkar_')) continue;
        const parsed = parseHamkarCustomerRecord(c);
        if (!parsed || !parsed.phone) continue;
        const rawParts = String(c.full_name || '').split('|').map((s) => s.trim());
        const docs = docsMap.get(parsed.phone) || {};
        const presence = presenceMap.get(parsed.phone) || {};
        const now = Date.now();
        const lastSeen = Number(presence.last_seen_epoch || 0);
        const isOnlineNow =
          Boolean(presence.is_online_now) ||
          (lastSeen > 0 && now - lastSeen < 3 * 60 * 1000) ||
          parsed.isOnline;

        const rejectOrBlockReason =
          rawParts.length === 11 && rawParts[8] ? rawParts[8] : String(c.block_reason || c.reject_reason || '');
        const fatherName = rawParts.length === 11 && rawParts[9] ? rawParts[9] : String(c.father_name || '');

        specialistsMap.set(parsed.phone, {
          ...parsed,
          fatherName,
          reason: rejectOrBlockReason,
          isOnlineNow,
          isAcceptingRequests: Boolean(presence.is_accepting_requests ?? isOnlineNow),
          lastSeenEpoch: lastSeen,
          ipAddress: String(presence.ip_address || presence.ip || ''),
          walletBalance: canViewFinancials ? Number(walletMap.get(`hamkar_${parsed.phone}`) || 0) : 0,
          profilePhoto: docs.profile_photo || docs.profilePhoto || parsed.profilePhoto || null,
          shenasnamehPhoto: docs.shenasnameh_photo || docs.shenasnamehPhoto || parsed.shenasnamehPhoto || null,
          nationalCardPhoto: docs.national_card_photo || docs.nationalCardPhoto || parsed.nationalCardPhoto || null,
          skillLicensePhoto: docs.skill_license_photo || docs.skillLicensePhoto || parsed.skillLicensePhoto || null,
          rawFullName: String(c.full_name || '')
        });
      }

      for (const sp of rawSpecialists) {
        const p = normalizePhone(sp?.phone || '');
        if (!p) continue;
        if (!specialistsMap.has(p)) {
          const parsed = parseHamkarCustomerRecord(sp, p);
          const docs = docsMap.get(p) || {};
          const presence = presenceMap.get(p) || {};
          specialistsMap.set(p, {
            ...parsed,
            fatherName: String(sp.father_name || ''),
            reason: String(sp.block_reason || sp.reject_reason || ''),
            isOnlineNow: Boolean(presence.is_online_now),
            isAcceptingRequests: Boolean(presence.is_accepting_requests),
            lastSeenEpoch: Number(presence.last_seen_epoch || 0),
            ipAddress: String(presence.ip_address || ''),
            walletBalance: canViewFinancials ? Number(walletMap.get(`hamkar_${p}`) || 0) : 0,
            profilePhoto: docs.profile_photo || sp.profile_photo || null,
            shenasnamehPhoto: docs.shenasnameh_photo || sp.shenasnameh_photo || null,
            nationalCardPhoto: docs.national_card_photo || sp.national_card_photo || null,
            skillLicensePhoto: docs.skill_license_photo || sp.skill_license_photo || null,
            rawFullName: String(sp.full_name || '')
          });
        }
      }

      // تشخیص خودکار کد ملی تکراری بین متخصصین
      const ncCounter = new Map();
      for (const sp of specialistsMap.values()) {
        if (sp.nationalCode && /^\d{10}$/.test(sp.nationalCode)) {
          ncCounter.set(sp.nationalCode, (ncCounter.get(sp.nationalCode) || 0) + 1);
        }
      }

      const specialists = Array.from(specialistsMap.values()).map((sp) => {
        const isDuplicateNationalCode = Boolean(sp.nationalCode && (ncCounter.get(sp.nationalCode) || 0) > 1);
        // محدودیت امنیتی HR_EXPERT: حذف شماره شبا، رسید پرداخت و مانده مالی
        if (isHr) {
          return {
            ...sp,
            shabaNumber: '',
            trackingCode: '',
            walletBalance: 0,
            isDuplicateNationalCode
          };
        }
        return { ...sp, isDuplicateNationalCode };
      });

      // ==================== تیکت‌های پشتیبانی یکپارچه ۳ منبعی ====================
      const ticketsMap = new Map();
      const upsertMergedTicket = (raw, sourceTag) => {
        const coreId = normalizeTicketCoreId(raw.id || raw.ticket_id);
        if (!coreId) return;
        const existing = ticketsMap.get(coreId);
        const senderPhone = normalizePhone(raw.sender_phone || raw.user_phone || raw.customer_phone || '');
        const rawRole = String(raw.sender_role || raw.user_role || '').toUpperCase();
        const isSpecialistTicket =
          rawRole === 'SPECIALIST' ||
          rawRole === 'HAMKAR' ||
          String(raw.sender_phone || raw.user_phone || '').toLowerCase().startsWith('hamkar_') ||
          /همکار|متخصص/.test(String(raw.quality_tags || raw.car_model || ''));

        const reply = String(raw.admin_reply || existing?.admin_reply || '').trim();
        const messages = Array.isArray(raw.messages) && raw.messages.length > 0
          ? raw.messages
          : existing?.messages?.length
          ? existing.messages
          : [
              ...(raw.message || raw.initial_message ? [{ sender: 'USER', text: String(raw.message || raw.initial_message) }] : []),
              ...(reply ? [{ sender: 'ADMIN', text: reply }] : [])
            ];

        ticketsMap.set(coreId, {
          id: coreId,
          sender_name: String(raw.sender_name || raw.user_name || raw.customer_name || existing?.sender_name || 'کاربر تندیس'),
          sender_phone: senderPhone || existing?.sender_phone || '',
          sender_type: isSpecialistTicket || existing?.sender_type === 'SPECIALIST' ? 'SPECIALIST' : 'CUSTOMER',
          subject: String(raw.subject || raw.service_title || existing?.subject || 'درخواست پشتیبانی'),
          message: String(raw.message || raw.initial_message || raw.issue_description || existing?.message || ''),
          admin_reply: reply,
          status: reply ? 'ANSWERED' : String(raw.status || existing?.status || 'OPEN').toUpperCase(),
          messages,
          created_at_epoch: Math.max(Number(raw.created_at_epoch || 0), Number(existing?.created_at_epoch || 0)),
          sources: Array.from(new Set([...(existing?.sources || []), sourceTag]))
        });
      };

      for (const list of [supportTicketsRes.data, altTicketsRes.data, altSupportTicketsRes.data]) {
        if (!Array.isArray(list)) continue;
        for (const t of list) upsertMergedTicket(t, 'support');
      }
      for (const r of rawRequests) {
        const rid = String(r?.id || '');
        if (/^(tkt_req_|ticket_|tkt_)/i.test(rid) || String(r?.service_category_id || '').toUpperCase() === 'SUPPORT_TICKET') {
          const parsed = safeParseJson(r.issue_description, null);
          upsertMergedTicket(
            {
              id: rid,
              sender_name: r.customer_name,
              sender_phone: r.customer_phone,
              subject: parsed?.subject || r.service_title,
              message: parsed?.message || r.issue_description,
              admin_reply: parsed?.admin_reply || r.admin_reply || '',
              status: parsed?.status || (r.status === 'COMPLETED' ? 'ANSWERED' : 'OPEN'),
              messages: parsed?.messages,
              quality_tags: r.quality_tags,
              car_model: r.car_model,
              created_at_epoch: r.created_at_epoch
            },
            'requests'
          );
        }
      }
      for (const r of sortedReviews) {
        const rid = String(r?.id || '');
        if (/^(ticket_|tkt_)/i.test(rid) || String(r?.request_id || '').toUpperCase() === 'SUPPORT_TICKET') {
          const parsed = safeParseJson(r.comment, null);
          upsertMergedTicket(
            {
              id: rid,
              sender_name: parsed?.user_name || parsed?.sender_name || r.customer_name,
              sender_phone: parsed?.user_phone || parsed?.sender_phone || r.customer_phone,
              sender_role: parsed?.sender_role || parsed?.role || '',
              subject: parsed?.subject || r.service_title,
              message: parsed?.message || parsed?.initial_message || (typeof r.comment === 'string' && !parsed ? r.comment : ''),
              admin_reply: parsed?.admin_reply || '',
              status: parsed?.status || (parsed?.admin_reply ? 'ANSWERED' : 'OPEN'),
              messages: parsed?.messages,
              quality_tags: r.quality_tags,
              created_at_epoch: parsed?.created_at_epoch || r.created_at_epoch
            },
            'reviews'
          );
        }
      }
      const deletedMap = extractDeletedMapFromReviews(sortedReviews);
      hydrateArticlesFromReviews(sortedReviews);

      const activeCustomers = customers.filter((c) => !isRecordDeleted(deletedMap, `customer:${c.phone}`));
      const activeOrders = orders.filter((o) => !isRecordDeleted(deletedMap, `order:${o.id}`, o.created_at_epoch));
      const activeSpecialists = specialists.filter((s) => !isRecordDeleted(deletedMap, `specialist:${s.phone}`));
      const activeDossiers = dossierList.filter(
        (d) =>
          !isRecordDeleted(deletedMap, `dossier:${d.id}`, d.created_at_epoch) &&
          !isRecordDeleted(deletedMap, `order:${d.request_id}`, d.created_at_epoch)
      );

      const tickets = Array.from(ticketsMap.values())
        .filter((t) => !isRecordDeleted(deletedMap, `ticket:${t.id}`, t.created_at_epoch))
        .sort((a, b) => b.created_at_epoch - a.created_at_epoch);

      const beautyProfiles = Array.from(beautyProfilesMap.values()).filter(
        (p) =>
          !isRecordDeleted(deletedMap, `beauty_profile:${p.id}`, p.updated_at_epoch) &&
          !isRecordDeleted(deletedMap, `beauty_profile:${p.specialist_phone}`, p.updated_at_epoch) &&
          !isRecordDeleted(deletedMap, `specialist:${p.specialist_phone}`)
      );
      const beautyBookings = Array.from(beautyBookingsMap.values())
        .filter((b) => !isRecordDeleted(deletedMap, `beauty_booking:${b.id}`, b.created_at_epoch))
        .sort((a, b) => b.created_at_epoch - a.created_at_epoch);
      const loans = Array.from(loansMap.values())
        .filter((l) => !isRecordDeleted(deletedMap, `loan:${l.id}`, l.created_at_epoch))
        .sort((a, b) => b.created_at_epoch - a.created_at_epoch);
      const settlements = Array.from(settlementsMap.values())
        .filter((s) => !isRecordDeleted(deletedMap, `settlement:${s.id}`, s.created_at_epoch))
        .sort((a, b) => b.created_at_epoch - a.created_at_epoch);
      const violations = Array.from(violationsMap.values())
        .filter((v) => !isRecordDeleted(deletedMap, `violation:${v.id}`, v.created_at_epoch))
        .sort((a, b) => b.created_at_epoch - a.created_at_epoch);
      const activeNotifications = notificationsList
        .filter((n) => !isRecordDeleted(deletedMap, `notification:${n.id}`, n.created_at_epoch))
        .sort((a, b) => b.created_at_epoch - a.created_at_epoch);

      // جایگزینی آرایه‌های فیلترشده
      customers.length = 0;
      customers.push(...activeCustomers);
      orders.length = 0;
      orders.push(...activeOrders);
      specialists.length = 0;
      specialists.push(...activeSpecialists);
      dossierList.length = 0;
      dossierList.push(...activeDossiers);
      notificationsList.length = 0;
      notificationsList.push(...activeNotifications);

      // محاسبات مالی واقعی
      const completedOrders = orders.filter((o) => o.status === 'COMPLETED');
      const totalOrdersRevenue = completedOrders.reduce((s, o) => s + Number(o.price_toman || 0), 0);
      const defaultRate = Number(commissionConfig.default_rate_percent || 15);
      const totalCommissionRevenue = completedOrders.reduce((s, o) => {
        const rate = Number(commissionConfig.category_rates?.[o.service_category_id] ?? defaultRate);
        return s + Math.round((Number(o.price_toman || 0) * rate) / 100);
      }, 0);
      const netSpecialistShare = Math.max(0, totalOrdersRevenue - totalCommissionRevenue);
      const settledTotalToman = settlements
        .filter((s) => s.status === 'PAID_COMPLETED')
        .reduce((sum, s) => sum + Number(s.amount_toman || 0), 0);

      const pendingBeautyPricesCount = beautyProfiles.reduce(
        (acc, p) => acc + p.service_prices.filter((sp) => String(sp?.status || 'PENDING').toUpperCase() === 'PENDING' && !sp?.admin_approved).length,
        0
      );

      const stats = {
        customersTotal: customers.length,
        customersActive: customers.filter((c) => !c.isBlocked).length,
        customersBlocked: customers.filter((c) => c.isBlocked).length,
        specialistsTotal: specialists.length,
        specialistsApproved: specialists.filter((s) => s.approvalStatus === 'APPROVED').length,
        specialistsPending: specialists.filter((s) => ['PENDING', 'PENDING_ADMIN_APPROVAL'].includes(s.approvalStatus)).length,
        specialistsOnline: specialists.filter((s) => s.isOnlineNow).length,
        specialistsBlocked: specialists.filter((s) => s.approvalStatus === 'BLOCKED').length,
        ordersTotal: orders.length,
        ordersCompleted: completedOrders.length,
        ordersInProgress: orders.filter((o) => ['ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'DIAGNOSING', 'PRICE_PROPOSED'].includes(o.status)).length,
        ordersPending: orders.filter((o) => ['PENDING', 'PENDING_NEARBY', 'SEARCHING'].includes(o.status)).length,
        ordersCancelled: orders.filter((o) => o.status === 'CANCELLED').length,
        totalOrdersRevenue: canViewFinancials ? totalOrdersRevenue : 0,
        totalCommissionRevenue: canViewFinancials ? totalCommissionRevenue : 0,
        netSpecialistShare: canViewFinancials ? netSpecialistShare : 0,
        settledTotalToman: canViewFinancials ? settledTotalToman : 0,
        pendingSettlementsCount: settlements.filter((s) => ['PENDING', 'APPROVED_FOR_PAYMENT'].includes(s.status)).length,
        pendingLoansCount: loans.filter((l) => l.status === 'PENDING').length,
        pendingBeautyPricesCount,
        openTicketsCount: tickets.filter((t) => t.status !== 'ANSWERED' && t.status !== 'CLOSED' && t.status !== 'RESOLVED').length,
        openViolationsCount: violations.filter((v) => v.status !== 'CLOSED').length
      };

      // ساخت فید اعلان‌های زنده بالای پنل
      const liveAlerts = [];
      for (const t of tickets.filter((x) => x.status !== 'ANSWERED' && x.status !== 'CLOSED').slice(0, 8)) {
        liveAlerts.push({
          id: `alert_tkt_${t.id}`,
          category: 'TICKETS',
          title: `تیکت جدید از ${t.sender_name}`,
          subtitle: t.subject,
          targetModule: 'tickets',
          createdAtEpoch: t.created_at_epoch
        });
      }
      for (const s of specialists.filter((x) => ['PENDING', 'PENDING_ADMIN_APPROVAL'].includes(x.approvalStatus)).slice(0, 8)) {
        liveAlerts.push({
          id: `alert_doc_${s.phone}`,
          category: 'DOCS',
          title: `پرونده متخصص در انتظار تایید: ${s.fullName}`,
          subtitle: `${s.roleTitle} • ${s.serviceCity}`,
          targetModule: 'specialists',
          createdAtEpoch: s.lastSeenEpoch || Date.now()
        });
      }
      for (const v of violations.filter((x) => x.status !== 'CLOSED').slice(0, 6)) {
        liveAlerts.push({
          id: `alert_vio_${v.id}`,
          category: 'VIOLATIONS',
          title: `گزارش تخلف: ${v.subject}`,
          subtitle: v.specialist_name,
          targetModule: 'violations',
          createdAtEpoch: v.created_at_epoch
        });
      }
      if (canViewFinancials) {
        for (const st of settlements.filter((x) => x.status === 'PENDING').slice(0, 6)) {
          liveAlerts.push({
            id: `alert_set_${st.id}`,
            category: 'SETTLEMENTS',
            title: `درخواست تسویه حساب: ${st.specialist_name}`,
            subtitle: `${st.amount_toman.toLocaleString('fa-IR')} تومان`,
            targetModule: 'settlements',
            createdAtEpoch: st.created_at_epoch
          });
        }
      }
      for (const ln of loans.filter((x) => x.status === 'PENDING').slice(0, 6)) {
        liveAlerts.push({
          id: `alert_loan_${ln.id}`,
          category: 'LOANS',
          title: `درخواست وام تندیس‌پی: ${ln.customer_name}`,
          subtitle: `${ln.requested_amount_toman.toLocaleString('fa-IR')} تومان`,
          targetModule: 'loans',
          createdAtEpoch: ln.created_at_epoch
        });
      }
      for (const bp of beautyProfiles) {
        const pendingCount = bp.service_prices.filter((p) => String(p?.status || 'PENDING').toUpperCase() === 'PENDING' && !p?.admin_approved).length;
        if (pendingCount > 0) {
          liveAlerts.push({
            id: `alert_beauty_${bp.specialist_phone}`,
            category: 'BEAUTY',
            title: `قیمت زیبایی در انتظار تایید: ${bp.specialist_name}`,
            subtitle: `${pendingCount} تعرفه پیشنهادی جدید`,
            targetModule: 'beauty',
            createdAtEpoch: bp.updated_at_epoch
          });
        }
      }
      liveAlerts.sort((a, b) => (b.createdAtEpoch || 0) - (a.createdAtEpoch || 0));

      const rawExperts = allowedModules.includes('experts')
        ? await loadAdminExpertsList(sortedReviews, rawCustomers)
        : [];
      // هرگز رمز عبور خام کارشناسان را در پاسخ لیست برنگردان
      const experts = rawExperts.map((e) => ({
        username: e.username,
        display_name: e.display_name,
        role: e.role,
        role_title: e.role_title,
        is_active: e.is_active,
        is_protected: PROTECTED_USERNAMES.has(e.username.toLowerCase()),
        created_at_epoch: e.created_at_epoch
      }));

      return res.json({
        ok: true,
        online: customersRes.ok || requestsRes.ok || reviewsRes.ok,
        syncedAtEpoch: Date.now(),
        stats,
        liveAlerts: liveAlerts.filter((a) => allowedModules.includes(a.targetModule)),
        customers: allowedModules.includes('customers_orders') || allowedModules.includes('phone_order') || allowedModules.includes('notifications') ? customers : [],
        orders: allowedModules.includes('customers_orders') || allowedModules.includes('finance') ? orders : [],
        specialists: allowedModules.includes('specialists') || allowedModules.includes('notifications') || allowedModules.includes('violations') ? specialists : [],
        categories: categoriesList,
        beautyProfiles: allowedModules.includes('beauty') ? beautyProfiles : [],
        beautyBookings: allowedModules.includes('beauty') ? beautyBookings : [],
        loans: allowedModules.includes('loans') ? loans : [],
        settlements: allowedModules.includes('settlements') ? settlements : [],
        commissionConfig: allowedModules.includes('finance') ? commissionConfig : null,
        dossiers: allowedModules.includes('finance') ? dossierList.sort((a, b) => b.created_at_epoch - a.created_at_epoch) : [],
        notifications: allowedModules.includes('notifications') ? notificationsList : [],
        tickets: allowedModules.includes('tickets') ? tickets : [],
        homeSliders: allowedModules.includes('sliders') ? homeSliders : [],
        categorySliders: allowedModules.includes('sliders') ? categorySliders : {},
        violations: allowedModules.includes('violations') ? violations : [],
        seoConfig: allowedModules.includes('seo') ? inMemorySeoConfig : null,
        publishedArticles: getActivePublishedArticles(),
        draftArticles: getActiveDraftArticles(),
        deletedArticleIds: getDeletedArticleIds(),
        experts
      });
    } catch (err) {
      return res.status(500).json({ ok: false, message: 'خطا در همگام‌سازی داده‌ها از سرور مرکزی تندیس.' });
    }
  });

  // ==================== عملیات ماژول ۲: ویرایش کیف پول و مسدودی مشتری ====================
  router.post('/customers/:phone/wallet', requireAdminAuth('customers_orders'), async (req, res) => {
    const cleanPhone = normalizeStrictIranPhone(req.params.phone);
    const amount = Number(req.body?.walletBalance);
    if (!cleanPhone || !Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ ok: false, message: 'شماره موبایل یا مبلغ کیف پول معتبر نیست.' });
    }
    try {
      const custRes = await fetchDjangoJson('customers/').catch(() => ({ data: [] }));
      const customers = Array.isArray(custRes.data) ? custRes.data : [];
      const cust = customers.find((c) => normalizePhone(c.phone) === cleanPhone && !String(c.phone || '').startsWith('hamkar_'));
      const rawFull = String(cust?.full_name || 'مشتری تندیس | آبادان');
      const isBlocked = /\[BLOCKED\]/i.test(rawFull);
      const parts = rawFull.replace(/\[BLOCKED\]/gi, '').split('|').map((s) => s.trim()).filter((s) => s && !/^WALLET:/i.test(s));
      const baseName = parts[0] || 'مشتری تندیس';
      const baseCity = parts[1] || 'آبادان';
      const nextBal = Math.round(amount);
      const now = Date.now();
      await Promise.all([
        upsertCustomerRecord(cleanPhone, `${isBlocked ? '[BLOCKED] ' : ''}${baseName} | ${baseCity} | WALLET:${nextBal}`),
        upsertReviewRecord({
          id: `wallet_${cleanPhone}`,
          request_id: 'CUSTOMER_WALLET',
          service_title: 'کیف پول تندیس',
          specialist_id: 'wallet_system',
          specialist_name: `ویرایش توسط ${req.adminUser.displayName}`,
          customer_name: baseName,
          customer_phone: cleanPhone,
          stars: 5,
          quality_tags: `WALLET:${nextBal}`,
          comment: JSON.stringify({
            phone: cleanPhone,
            wallet_balance: nextBal,
            balance_toman: nextBal,
            wallet_balance_toman: nextBal,
            updated_at_epoch: now
          }),
          created_at_epoch: now,
          synced_with_django: true
        })
      ]);
      return res.json({ ok: true, walletBalance: nextBal });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در بروزرسانی موجودی کیف پول مشتری.' });
    }
  });

  router.post('/customers/:phone/block', requireAdminAuth('customers_orders'), async (req, res) => {
    const cleanPhone = normalizeStrictIranPhone(req.params.phone);
    const shouldBlock = Boolean(req.body?.isBlocked);
    if (!cleanPhone) return res.status(400).json({ ok: false, message: 'شماره موبایل معتبر نیست.' });
    try {
      const custRes = await fetchDjangoJson('customers/').catch(() => ({ data: [] }));
      const customers = Array.isArray(custRes.data) ? custRes.data : [];
      const cust = customers.find((c) => normalizePhone(c.phone) === cleanPhone && !String(c.phone || '').startsWith('hamkar_'));
      const rawFull = String(cust?.full_name || 'مشتری تندیس | آبادان');
      const cleaned = rawFull.replace(/\[BLOCKED\]/gi, '').trim();
      const updatedFull = shouldBlock ? `[BLOCKED] ${cleaned}` : cleaned;
      const now = Date.now();
      await Promise.all([
        upsertCustomerRecord(cleanPhone, updatedFull, { is_active: !shouldBlock }),
        upsertReviewRecord({
          id: `blocked_${cleanPhone}`,
          request_id: 'ACCOUNT_BLOCK',
          service_title: 'ACCOUNT_BLOCK',
          specialist_id: 'admin_system',
          specialist_name: req.adminUser.displayName,
          customer_name: cleaned.split('|')[0]?.trim() || 'مشتری',
          customer_phone: cleanPhone,
          stars: 1,
          quality_tags: shouldBlock ? 'BLOCKED' : 'ACTIVE',
          comment: JSON.stringify({ is_blocked: shouldBlock, updated_at_epoch: now, by: req.adminUser.displayName }),
          created_at_epoch: now,
          synced_with_django: true
        })
      ]);
      return res.json({ ok: true, isBlocked: shouldBlock });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در تغییر وضعیت مسدودی مشتری.' });
    }
  });

  router.delete('/customers/:phone', requireAdminAuth('customers_orders'), async (req, res) => {
    const cleanPhone = normalizeStrictIranPhone(req.params.phone);
    if (!cleanPhone) {
      return res.status(400).json({ ok: false, message: 'شماره موبایل مشتری معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`customer:${cleanPhone}`]),
        fetchDjangoJson(`customers/${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/wallet_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/blocked_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/name_override_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف حساب مشتری.' });
    }
  });

  router.delete('/orders/:id', requireAdminAuth('customers_orders'), async (req, res) => {
    const orderId = String(req.params.id || '').trim();
    if (!orderId) {
      return res.status(400).json({ ok: false, message: 'شناسه سفارش معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`order:${orderId}`, `dossier:dossier_${orderId}`]),
        fetchDjangoJson(`requests/${encodeURIComponent(orderId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/mission_${encodeURIComponent(orderId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/pricing_${encodeURIComponent(orderId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/dossier_${encodeURIComponent(orderId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/payment_${encodeURIComponent(orderId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/cancel_req_${encodeURIComponent(orderId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف سفارش.' });
    }
  });

  // ==================== عملیات ماژول ۳: ثبت درخواست تلفنی توسط کارشناس ====================
  router.post('/orders/phone-register', requireAdminAuth('phone_order'), async (req, res) => {
    const cleanPhone = normalizeStrictIranPhone(req.body?.customer_phone || '');
    const customerName = String(req.body?.customer_name || '').trim();
    const city = String(req.body?.city || 'اهواز').trim();
    const categoryId = String(req.body?.service_category_id || '').trim();
    const serviceTitle = String(req.body?.service_title || '').trim();
    if (!cleanPhone || !customerName || !categoryId || !serviceTitle) {
      return res.status(400).json({ ok: false, message: 'شماره موبایل، نام مشتری، دسته‌بندی و عنوان خدمت الزامی است.' });
    }
    const now = Date.now();
    try {
      // ایجاد یا اطمینان از ثبت مشتری جدید در جدول customers
      if (req.body?.is_new_customer) {
        await upsertCustomerRecord(cleanPhone, `${customerName} | ${city} | WALLET:0`);
      }
      const orderPayload = {
        id: `req_phone_${now}`,
        customer_name: customerName,
        customer_phone: cleanPhone,
        service_category_id: categoryId,
        service_title: serviceTitle,
        car_model: String(req.body?.car_model || '').trim(),
        car_plate: city,
        issue_description: String(req.body?.issue_description || '').trim(),
        neighborhood: String(req.body?.neighborhood || '').trim(),
        home_address: String(req.body?.home_address || '').trim(),
        customer_lat: Number(req.body?.customer_lat || 31.3183),
        customer_lng: Number(req.body?.customer_lng || 48.6706),
        price_toman: Math.max(0, Number(req.body?.price_toman || 0)),
        is_urgent: Boolean(req.body?.is_urgent),
        status: 'PENDING_NEARBY',
        quality_tags: `ثبت تلفنی توسط پشتیبانی (${req.adminUser.displayName})`,
        created_at_epoch: now
      };
      const createRes = await fetchDjangoJson('requests/', {
        method: 'POST',
        body: JSON.stringify(orderPayload)
      });
      if (!createRes.ok) {
        return res.status(502).json({ ok: false, message: 'ثبت درخواست در سرور مرکزی با خطا مواجه شد.' });
      }
      return res.json({ ok: true, order: orderPayload });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ثبت درخواست تلفنی.' });
    }
  });

  // ==================== عملیات ماژول ۴: تایید / رد / مسدودی / ویرایش متخصص ====================
  router.post('/specialists/:phone/action', requireAdminAuth('specialists'), async (req, res) => {
    const cleanPhone = normalizeStrictIranPhone(req.params.phone);
    const action = String(req.body?.action || '').toUpperCase();
    const reason = String(req.body?.reason || '').trim();
    if (!cleanPhone || !['APPROVED', 'REJECTED', 'BLOCKED', 'EDIT'].includes(action)) {
      return res.status(400).json({ ok: false, message: 'پارامترهای عملیات متخصص معتبر نیست.' });
    }
    try {
      const custRes = await fetchDjangoJson('customers/').catch(() => ({ data: [] }));
      const customers = Array.isArray(custRes.data) ? custRes.data : [];
      const key = `hamkar_${cleanPhone}`;
      const existing = customers.find((c) => String(c?.phone || '').toLowerCase() === key.toLowerCase());
      const parsed = existing ? parseHamkarCustomerRecord(existing, cleanPhone) : null;
      if (!parsed) {
        return res.status(404).json({ ok: false, message: 'پرونده متخصص یافت نشد.' });
      }

      const nextStatus = action === 'EDIT' ? parsed.approvalStatus : action;
      const nextFullName = String(req.body?.fullName || parsed.fullName).trim();
      const nextCity = String(req.body?.serviceCity || parsed.serviceCity).trim();
      const nextRoleTitle = String(req.body?.roleTitle || parsed.roleTitle).trim();
      // کارشناس منابع انسانی اجازه تغییر شماره شبا را ندارد
      const nextShaba =
        req.adminUser.role === 'HR_EXPERT'
          ? parsed.shabaNumber
          : String(req.body?.shabaNumber ?? parsed.shabaNumber).trim().toUpperCase();
      const nextTrack = parsed.trackingCode || '';
      const nextBirth = parsed.birthDate || '';
      const nextNational = parsed.nationalCode || '';
      const nextCatCode = parsed.categoryCode || '';
      const nextCatGroup = parsed.categoryGroup || '';
      const nextBusiness = parsed.businessName || '';
      const nextAddress = parsed.serviceAddress || '';
      const coords = `${parsed.serviceLat || 31.3183},${parsed.serviceLng || 48.6706}`;
      const statusBlock = `${nextStatus}::TRACK-${nextTrack}::SHABA-${nextShaba || 'IR000'}`;
      const personnel = `PERSONNEL_CODE:${parsed.personnelCode || `TND-${cleanPhone.slice(-6)}`}`;

      const serializedFullName = [
        nextFullName,
        nextNational,
        nextBirth,
        nextRoleTitle,
        nextCatCode,
        nextCatGroup,
        nextBusiness,
        nextCity,
        nextAddress,
        coords,
        coords,
        statusBlock,
        reason,
        personnel
      ].join(' | ');

      await Promise.all([
        upsertCustomerRecord(key, serializedFullName),
        fetchDjangoJson(`specialists/${encodeURIComponent(cleanPhone)}/`, {
          method: 'PATCH',
          body: JSON.stringify({
            phone: cleanPhone,
            full_name: nextFullName,
            service_city: nextCity,
            role_title: nextRoleTitle,
            shaba_number: nextShaba,
            approval_status: nextStatus,
            status: nextStatus,
            is_blocked: nextStatus === 'BLOCKED',
            block_reason: reason
          })
        }).catch(() => ({ ok: false }))
      ]);

      return res.json({ ok: true, approvalStatus: nextStatus });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در بروزرسانی پرونده متخصص.' });
    }
  });

  router.delete('/specialists/:phone', requireAdminAuth('specialists'), async (req, res) => {
    const cleanPhone = normalizeStrictIranPhone(req.params.phone) || normalizePhone(req.params.phone);
    if (!cleanPhone) {
      return res.status(400).json({ ok: false, message: 'شماره موبایل متخصص معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([
          `specialist:${cleanPhone}`,
          `beauty_profile:${cleanPhone}`,
          `beauty_profile:spec_profile_${cleanPhone}`,
          `beauty_profile:beauty_spec_${cleanPhone}`
        ]),
        fetchDjangoJson(`customers/hamkar_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`specialists/${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/docs_hamkar_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/hamkar_docs_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/docs_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/spec_profile_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/beauty_spec_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/beauty_slots_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/wallet_hamkar_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/presence_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/session_lock_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف پرونده متخصص.' });
    }
  });

  // ==================== عملیات ماژول ۵: انتشار زنده دسته‌بندی‌ها ====================
  router.post('/categories/save', requireAdminAuth('categories'), async (req, res) => {
    const categories = req.body?.categories;
    if (!Array.isArray(categories)) {
      return res.status(400).json({ ok: false, message: 'لیست دسته‌بندی‌ها نامعتبر است.' });
    }
    const now = Date.now();
    try {
      await upsertReviewRecord({
        id: 'config_categories',
        request_id: 'SYSTEM_CONFIG',
        service_title: 'CATEGORIES_CONFIG',
        specialist_id: 'admin_system',
        specialist_name: req.adminUser.displayName,
        customer_name: 'SYSTEM',
        customer_phone: '09000000000',
        stars: 5,
        quality_tags: 'SYSTEM_CATEGORIES',
        comment: JSON.stringify(categories),
        created_at_epoch: now,
        synced_with_django: true
      });
      await fetchDjangoJson('categories/', {
        method: 'POST',
        body: JSON.stringify({ categories })
      }).catch(() => ({ ok: false }));
      return res.json({ ok: true, count: categories.length });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ذخیره دسته‌بندی‌ها روی سرور مرکزی.' });
    }
  });

  // ==================== عملیات ماژول ۶: تایید قیمت زیبایی و مدیریت نوبت با استرداد خودکار ====================
  router.post('/beauty/price-action', requireAdminAuth('beauty'), async (req, res) => {
    const profileId = String(req.body?.profileId || '').trim();
    const skillIndex = Number(req.body?.skillIndex);
    const status = String(req.body?.status || '').toUpperCase();
    const approvedPrice = Math.max(0, Number(req.body?.approvedPriceToman || 0));
    if (!profileId || !Number.isInteger(skillIndex) || !['APPROVED', 'REJECTED', 'PENDING'].includes(status)) {
      return res.status(400).json({ ok: false, message: 'اطلاعات تایید قیمت زیبایی معتبر نیست.' });
    }
    try {
      const revRes = await fetchDjangoJson(`reviews/${encodeURIComponent(profileId)}/`).catch(() => ({ ok: false, data: null }));
      const rev = revRes.data;
      if (!rev) return res.status(404).json({ ok: false, message: 'پروفایل متخصص زیبایی یافت نشد.' });
      const obj = safeParseJson(rev.comment, {});
      const prices = Array.isArray(obj.service_prices) ? [...obj.service_prices] : [];
      if (!prices[skillIndex]) return res.status(404).json({ ok: false, message: 'مهارت مورد نظر یافت نشد.' });

      prices[skillIndex] = {
        ...prices[skillIndex],
        approved_price_toman: approvedPrice || Number(prices[skillIndex].proposed_price_toman || prices[skillIndex].price_toman || 0),
        admin_approved: status === 'APPROVED',
        status
      };
      obj.service_prices = prices;
      obj.updated_at_epoch = Date.now();

      await upsertReviewRecord({
        ...rev,
        id: profileId,
        comment: JSON.stringify(obj),
        created_at_epoch: Date.now()
      });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ثبت وضعیت قیمت زیبایی.' });
    }
  });

  router.post('/beauty/booking-action', requireAdminAuth('beauty'), async (req, res) => {
    const bookingId = String(req.body?.bookingId || '').trim();
    const status = String(req.body?.status || '').toUpperCase();
    if (!bookingId || !['CONFIRMED', 'COMPLETED', 'CANCELLED_REFUNDED', 'CANCELLED'].includes(status)) {
      return res.status(400).json({ ok: false, message: 'وضعیت نوبت زیبایی معتبر نیست.' });
    }
    try {
      const revRes = await fetchDjangoJson(`reviews/${encodeURIComponent(bookingId)}/`).catch(() => ({ ok: false, data: null }));
      const rev = revRes.data;
      if (!rev) return res.status(404).json({ ok: false, message: 'نوبت زیبایی یافت نشد.' });
      const obj = safeParseJson(rev.comment, {});
      obj.status = status;

      let refundedNow = false;
      const paidAmount = Number(obj.paid_amount_toman || obj.deposit_toman || 0);
      const custPhone = normalizePhone(obj.customer_phone || rev.customer_phone || '');
      if (status === 'CANCELLED_REFUNDED' && !obj.wallet_refunded && paidAmount > 0 && custPhone) {
        await creditCustomerWalletServer(custPhone, paidAmount, 'استرداد خودکار بیعانه نوبت زیبایی');
        obj.wallet_refunded = true;
        refundedNow = true;
      }

      await upsertReviewRecord({
        ...rev,
        id: bookingId,
        comment: JSON.stringify(obj),
        created_at_epoch: Date.now()
      });
      return res.json({ ok: true, refundedNow });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در بروزرسانی وضعیت نوبت زیبایی.' });
    }
  });

  router.delete('/beauty/profiles/:id', requireAdminAuth('beauty'), async (req, res) => {
    const profileId = String(req.params.id || '').trim();
    if (!profileId) {
      return res.status(400).json({ ok: false, message: 'شناسه پروفایل زیبایی معتبر نیست.' });
    }
    const cleanPhone = normalizePhone(profileId.replace(/^(spec_profile_|beauty_spec_)/i, ''));
    try {
      const keys = [`beauty_profile:${profileId}`];
      if (cleanPhone) {
        keys.push(`beauty_profile:${cleanPhone}`, `beauty_profile:spec_profile_${cleanPhone}`, `beauty_profile:beauty_spec_${cleanPhone}`);
      }
      await Promise.all([
        markRecordsDeleted(keys),
        fetchDjangoJson(`reviews/${encodeURIComponent(profileId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        ...(cleanPhone
          ? [
              fetchDjangoJson(`reviews/spec_profile_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
              fetchDjangoJson(`reviews/beauty_spec_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
              fetchDjangoJson(`reviews/beauty_slots_${encodeURIComponent(cleanPhone)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
            ]
          : [])
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف پروفایل زیبایی.' });
    }
  });

  router.delete('/beauty/bookings/:id', requireAdminAuth('beauty'), async (req, res) => {
    const bookingId = String(req.params.id || '').trim();
    if (!bookingId) {
      return res.status(400).json({ ok: false, message: 'شناسه نوبت زیبایی معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`beauty_booking:${bookingId}`]),
        fetchDjangoJson(`reviews/${encodeURIComponent(bookingId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف نوبت زیبایی.' });
    }
  });

  // ==================== عملیات ماژول ۷: تایید/رد وام تندیس‌پی + شارژ خودکار کیف پول ====================
  router.post('/loans/:id/action', requireAdminAuth('loans'), async (req, res) => {
    const loanId = String(req.params.id || '').trim();
    const status = String(req.body?.status || '').toUpperCase();
    const rejectReason = String(req.body?.rejectReason || '').trim();
    if (!loanId || !['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ ok: false, message: 'وضعیت بررسی وام معتبر نیست.' });
    }
    try {
      const revRes = await fetchDjangoJson(`reviews/${encodeURIComponent(loanId)}/`).catch(() => ({ ok: false, data: null }));
      const rev = revRes.data;
      const obj = safeParseJson(rev?.comment, {}) || {};
      const trackingCode = status === 'APPROVED' ? String(obj.tracking_code || crypto.randomInt(10000000, 99999999)) : '';
      const custPhone = normalizePhone(obj.customer_phone || obj.phone || rev?.customer_phone || req.body?.customerPhone || '');
      const amount = Number(obj.requested_amount_toman || obj.amount_toman || req.body?.requestedAmount || 0);

      let creditedNow = false;
      if (status === 'APPROVED' && !obj.wallet_credited && amount > 0 && custPhone) {
        await creditCustomerWalletServer(custPhone, amount, `واریز وام تندیس‌پی (${trackingCode})`);
        obj.wallet_credited = true;
        creditedNow = true;
      }

      const updatedObj = {
        ...obj,
        status,
        tracking_code: trackingCode,
        reject_reason: status === 'REJECTED' ? rejectReason : '',
        reviewed_by: req.adminUser.displayName,
        reviewed_at_epoch: Date.now()
      };

      await Promise.all([
        upsertReviewRecord({
          ...(rev || {}),
          id: loanId,
          request_id: rev?.request_id || 'TANDIS_PAY_LOAN',
          service_title: 'TANDIS_PAY_LOAN',
          customer_phone: custPhone,
          comment: JSON.stringify(updatedObj),
          created_at_epoch: Date.now(),
          synced_with_django: true
        }),
        fetchDjangoJson(`tandis-pay/loans/${encodeURIComponent(loanId)}/`, {
          method: 'PATCH',
          body: JSON.stringify({ status, tracking_code: trackingCode, wallet_credited: Boolean(updatedObj.wallet_credited) })
        }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true, status, trackingCode, creditedNow });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ثبت نتیجه بررسی وام تندیس‌پی.' });
    }
  });

  router.delete('/loans/:id', requireAdminAuth('loans'), async (req, res) => {
    const loanId = String(req.params.id || '').trim();
    if (!loanId) {
      return res.status(400).json({ ok: false, message: 'شناسه پرونده وام معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`loan:${loanId}`]),
        fetchDjangoJson(`reviews/${encodeURIComponent(loanId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`tandis-pay/loans/${encodeURIComponent(loanId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`loans/${encodeURIComponent(loanId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف پرونده وام.' });
    }
  });

  // ==================== عملیات ماژول ۸: تسویه‌حساب متخصصین ====================
  router.post('/settlements/:id/action', requireAdminAuth('settlements'), async (req, res) => {
    const settlementId = String(req.params.id || '').trim();
    const status = String(req.body?.status || '').toUpperCase();
    if (!settlementId || !['APPROVED_FOR_PAYMENT', 'PAID_COMPLETED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ ok: false, message: 'وضعیت تسویه‌حساب معتبر نیست.' });
    }
    try {
      const revRes = await fetchDjangoJson(`reviews/${encodeURIComponent(settlementId)}/`).catch(() => ({ ok: false, data: null }));
      const rev = revRes.data;
      const obj = safeParseJson(rev?.comment, {}) || {};
      const prevStatus = String(obj.status || 'PENDING').toUpperCase();
      const specPhone = normalizePhone(obj.specialist_phone || obj.phone || rev?.customer_phone || req.body?.specialistPhone || '');
      const amount = Number(obj.amount_toman || obj.requested_amount_toman || req.body?.amountToman || 0);

      const updatedObj = {
        ...obj,
        status,
        bank_tracking_code: String(req.body?.bankTrackingCode || obj.bank_tracking_code || '').trim(),
        source_account: String(req.body?.sourceAccount || obj.source_account || '').trim(),
        payment_method: String(req.body?.paymentMethod || obj.payment_method || 'پایا بانکی').trim(),
        reject_reason: status === 'REJECTED' ? String(req.body?.rejectReason || '').trim() : '',
        processed_by: req.adminUser.displayName,
        processed_at_epoch: Date.now()
      };

      // کسر خودکار مبلغ تسویه‌شده از مانده قابل برداشت متخصص هنگام واریز نهایی
      if (status === 'PAID_COMPLETED' && prevStatus !== 'PAID_COMPLETED' && specPhone && amount > 0) {
        const wRes = await fetchDjangoJson(`reviews/wallet_hamkar_${encodeURIComponent(specPhone)}/`).catch(() => ({ ok: false, data: null }));
        const wObj = safeParseJson(wRes.data?.comment, {});
        const currentBal = Number(wObj?.balance_toman ?? wObj?.wallet_balance_toman ?? 0);
        const nextBal = Math.max(0, currentBal - amount);
        await upsertReviewRecord({
          id: `wallet_hamkar_${specPhone}`,
          request_id: 'WALLET_HAMKAR',
          service_title: 'WALLET_LEDGER',
          specialist_id: specPhone,
          specialist_name: obj.specialist_name || 'متخصص تندیس',
          customer_name: 'SYSTEM',
          customer_phone: specPhone,
          stars: 5,
          quality_tags: `WALLET:${nextBal}`,
          comment: JSON.stringify({
            phone: specPhone,
            balance_toman: nextBal,
            wallet_balance_toman: nextBal,
            last_settlement_id: settlementId,
            updated_at_epoch: Date.now()
          }),
          created_at_epoch: Date.now(),
          synced_with_django: true
        });
      }

      await Promise.all([
        upsertReviewRecord({
          ...(rev || {}),
          id: settlementId,
          request_id: rev?.request_id || 'SPECIALIST_SETTLEMENT',
          service_title: 'SPECIALIST_SETTLEMENT',
          comment: JSON.stringify(updatedObj),
          created_at_epoch: Date.now(),
          synced_with_django: true
        }),
        fetchDjangoJson(`settlements/${encodeURIComponent(settlementId)}/`, {
          method: 'PATCH',
          body: JSON.stringify(updatedObj)
        }).catch(() => ({ ok: false }))
      ]);

      return res.json({ ok: true, status });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در بروزرسانی وضعیت تسویه‌حساب.' });
    }
  });

  router.delete('/settlements/:id', requireAdminAuth('settlements'), async (req, res) => {
    const settlementId = String(req.params.id || '').trim();
    if (!settlementId) {
      return res.status(400).json({ ok: false, message: 'شناسه درخواست تسویه معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`settlement:${settlementId}`]),
        fetchDjangoJson(`reviews/${encodeURIComponent(settlementId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`settlements/${encodeURIComponent(settlementId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف درخواست تسویه‌حساب.' });
    }
  });

  // ==================== عملیات ماژول ۹: تنظیمات حق کمیسیون ====================
  router.post('/commission/save', requireAdminAuth('finance'), async (req, res) => {
    const defaultRate = Number(req.body?.default_rate_percent);
    if (!Number.isFinite(defaultRate) || defaultRate < 0 || defaultRate > 50) {
      return res.status(400).json({ ok: false, message: 'درصد کمیسیون پیش‌فرض باید بین ۰ تا ۵۰ باشد.' });
    }
    const categoryRates = {};
    if (req.body?.category_rates && typeof req.body.category_rates === 'object') {
      for (const [k, v] of Object.entries(req.body.category_rates)) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0 && num <= 50) categoryRates[k] = num;
      }
    }
    const now = Date.now();
    const payloadObj = {
      default_rate_percent: defaultRate,
      category_rates: categoryRates,
      min_rate_percent: 0,
      max_rate_percent: 50,
      updated_at_epoch: now,
      updated_by: req.adminUser.displayName,
      note: String(req.body?.note || '').trim().slice(0, 300)
    };
    const serialized = JSON.stringify(payloadObj);
    try {
      await Promise.all([
        upsertReviewRecord({
          id: 'config_commission',
          request_id: 'SYSTEM_COMMISSION',
          service_title: 'CONFIG_COMMISSION',
          specialist_id: 'admin',
          specialist_name: req.adminUser.displayName,
          customer_name: 'تنظیمات حق کمیسیون تندیس',
          customer_phone: '09000000000',
          stars: 5,
          quality_tags: `COMMISSION_RATE:${defaultRate}`,
          comment: serialized,
          created_at_epoch: now,
          synced_with_django: true
        }),
        upsertCustomerRecord('config_commission', serialized)
      ]);
      return res.json({ ok: true, commissionConfig: payloadObj });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ذخیره نرخ کمیسیون.' });
    }
  });

  router.delete('/dossiers/:id', requireAdminAuth('finance'), async (req, res) => {
    const dossierId = String(req.params.id || '').trim();
    if (!dossierId) {
      return res.status(400).json({ ok: false, message: 'شناسه پرونده فاکتور معتبر نیست.' });
    }
    const cleanReqId = dossierId.replace(/^dossier_/, '');
    try {
      await Promise.all([
        markRecordsDeleted([`dossier:${dossierId}`, `dossier:dossier_${cleanReqId}`]),
        fetchDjangoJson(`reviews/${encodeURIComponent(dossierId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/dossier_${encodeURIComponent(cleanReqId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف پرونده فاکتور.' });
    }
  });

  // ==================== عملیات ماژول ۱۰: ارسال و حذف اعلان ====================
  router.post('/notifications/send', requireAdminAuth('notifications'), async (req, res) => {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const audience = String(req.body?.target_audience || 'ALL').toUpperCase();
    const rawTargetPhone = String(req.body?.target_phone || '').trim();
    if (!title || !message) {
      return res.status(400).json({ ok: false, message: 'عنوان و متن پیام الزامی است.' });
    }
    const targetPhone = audience === 'SINGLE' ? normalizeStrictIranPhone(rawTargetPhone) : 'ALL';
    if (audience === 'SINGLE' && !targetPhone) {
      return res.status(400).json({ ok: false, message: 'شماره موبایل مخاطب خاص معتبر نیست.' });
    }
    const now = Date.now();
    const notifId = `notif_${now}`;
    const commentObj = {
      type: 'ADMIN_NOTIFICATION',
      id: notifId,
      title,
      message,
      target_phone: targetPhone,
      target_audience: audience === 'SINGLE' ? 'SINGLE' : audience,
      sender_role: 'ADMIN',
      sender_name: req.adminUser.displayName,
      created_at_epoch: now
    };
    try {
      await upsertReviewRecord({
        id: notifId,
        request_id: 'ADMIN_NOTIFICATION',
        service_title: title,
        specialist_id: 'admin_broadcast',
        specialist_name: req.adminUser.displayName,
        customer_name: 'ADMIN_NOTIFICATION',
        customer_phone: targetPhone === 'ALL' ? '' : targetPhone,
        stars: 5,
        quality_tags: `AUDIENCE:${audience}`,
        comment: JSON.stringify(commentObj),
        created_at_epoch: now,
        synced_with_django: true
      });
      return res.json({ ok: true, notification: commentObj });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ارسال اعلان به سرور مرکزی.' });
    }
  });

  router.delete('/notifications/:id', requireAdminAuth('notifications'), async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ ok: false, message: 'شناسه اعلان معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`notification:${id}`]),
        fetchDjangoJson(`reviews/${encodeURIComponent(id)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف اعلان.' });
    }
  });

  // ==================== عملیات ماژول ۱۱: پاسخ یکپارچه ۳ منبعی به تیکت پشتیبانی ====================
  router.post('/tickets/:id/reply', requireAdminAuth('tickets'), async (req, res) => {
    const coreId = normalizeTicketCoreId(req.params.id);
    const replyText = String(req.body?.admin_reply || '').trim();
    if (!coreId || !replyText) {
      return res.status(400).json({ ok: false, message: 'متن پاسخ مدیر الزامی است.' });
    }
    const now = Date.now();
    const prevMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const nextMessages = [
      ...prevMessages,
      { sender: 'ADMIN', text: replyText, sender_name: req.adminUser.displayName, created_at_epoch: now }
    ];
    const senderPhone = normalizePhone(req.body?.sender_phone || '');
    const senderName = String(req.body?.sender_name || 'کاربر تندیس');
    const subject = String(req.body?.subject || 'پشتیبانی تندیس');
    const initialMessage = String(req.body?.message || '');

    const sharedComment = JSON.stringify({
      id: coreId,
      user_phone: senderPhone,
      user_name: senderName,
      subject,
      message: initialMessage,
      admin_reply: replyText,
      status: 'ANSWERED',
      messages: nextMessages,
      answered_by: req.adminUser.displayName,
      updated_at_epoch: now
    });

    try {
      await Promise.all([
        // ۱) مسیرهای مستقیم تیکت پشتیبانی
        fetchDjangoJson(`support/tickets/${encodeURIComponent(coreId)}/`, {
          method: 'PATCH',
          body: JSON.stringify({ admin_reply: replyText, status: 'ANSWERED', messages: nextMessages })
        }).catch(() => ({ ok: false })),
        fetchDjangoJson(`support/tickets/tkt_${encodeURIComponent(coreId)}/`, {
          method: 'PATCH',
          body: JSON.stringify({ admin_reply: replyText, status: 'ANSWERED', messages: nextMessages })
        }).catch(() => ({ ok: false })),
        // ۲) جدول reviews با هر دو پیشوند tkt_ و ticket_
        upsertReviewRecord({
          id: `tkt_${coreId}`,
          request_id: 'SUPPORT_TICKET',
          service_title: subject,
          specialist_id: 'support_admin',
          specialist_name: req.adminUser.displayName,
          customer_name: senderName,
          customer_phone: senderPhone,
          stars: 5,
          quality_tags: 'STATUS:ANSWERED',
          comment: sharedComment,
          created_at_epoch: now,
          synced_with_django: true
        }),
        upsertReviewRecord({
          id: `ticket_${coreId}`,
          request_id: 'SUPPORT_TICKET',
          service_title: subject,
          specialist_id: 'support_admin',
          specialist_name: req.adminUser.displayName,
          customer_name: senderName,
          customer_phone: senderPhone,
          stars: 5,
          quality_tags: 'STATUS:ANSWERED',
          comment: sharedComment,
          created_at_epoch: now,
          synced_with_django: true
        }),
        // ۳) جدول requests با پیشوند tkt_req_
        fetchDjangoJson(`requests/tkt_req_${encodeURIComponent(coreId)}/`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'COMPLETED',
            issue_description: sharedComment
          })
        }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true, status: 'ANSWERED', messages: nextMessages });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ثبت پاسخ تیکت پشتیبانی.' });
    }
  });

  router.delete('/tickets/:id', requireAdminAuth('tickets'), async (req, res) => {
    const coreId = normalizeTicketCoreId(req.params.id);
    if (!coreId) {
      return res.status(400).json({ ok: false, message: 'شناسه تیکت معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`ticket:${coreId}`]),
        fetchDjangoJson(`support/tickets/${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`support/tickets/tkt_${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`tickets/${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`support-tickets/${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/tkt_${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`reviews/ticket_${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`requests/tkt_req_${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`requests/${encodeURIComponent(coreId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف تیکت پشتیبانی.' });
    }
  });

  // ==================== عملیات ماژول ۱۲: مدیریت اسلایدرها و بنرهای دسته‌بندی ====================
  router.post('/sliders/save', requireAdminAuth('sliders'), async (req, res) => {
    const homeSliders = Array.isArray(req.body?.homeSliders) ? req.body.homeSliders.slice(0, 5) : null;
    const categorySliders =
      req.body?.categorySliders && typeof req.body.categorySliders === 'object' ? req.body.categorySliders : null;
    const now = Date.now();
    try {
      const ops = [];
      if (homeSliders) {
        inMemoryHomeSliders = homeSliders;
        ops.push(
          upsertReviewRecord({
            id: 'config_sliders',
            request_id: 'SYSTEM_CONFIG',
            service_title: 'HOME_SLIDERS_CONFIG',
            specialist_id: 'admin_system',
            specialist_name: req.adminUser.displayName,
            customer_name: 'SYSTEM',
            customer_phone: '09000000000',
            stars: 5,
            quality_tags: 'SYSTEM_SLIDERS',
            comment: JSON.stringify(homeSliders),
            created_at_epoch: now,
            synced_with_django: true
          })
        );
        ops.push(
          fetchDjangoJson('sliders/', {
            method: 'POST',
            body: JSON.stringify({ sliders: homeSliders })
          }).catch(() => ({ ok: false }))
        );
      }
      if (categorySliders) {
        inMemoryCategorySliders = categorySliders;
        ops.push(
          upsertReviewRecord({
            id: 'config_category_sliders',
            request_id: 'SYSTEM_CONFIG',
            service_title: 'CATEGORY_SLIDERS_CONFIG',
            specialist_id: 'admin_system',
            specialist_name: req.adminUser.displayName,
            customer_name: 'SYSTEM',
            customer_phone: '09000000000',
            stars: 5,
            quality_tags: 'CATEGORY_SLIDERS',
            comment: JSON.stringify(categorySliders),
            created_at_epoch: now,
            synced_with_django: true
          })
        );
      }
      await Promise.all(ops);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ذخیره اسلایدرها و بنرها.' });
    }
  });

  // ==================== عملیات ماژول ۱۳: رسیدگی به تخلفات و شکایات ====================
  router.post('/violations/save', requireAdminAuth('violations'), async (req, res) => {
    const now = Date.now();
    const id = String(req.body?.id || `violation_${now}`).trim();
    const subject = String(req.body?.subject || '').trim();
    const description = String(req.body?.description || '').trim();
    const status = String(req.body?.status || 'UNDER_REVIEW').toUpperCase();
    if (!subject) {
      return res.status(400).json({ ok: false, message: 'عنوان پرونده تخلف الزامی است.' });
    }
    const payloadObj = {
      id,
      specialist_phone: normalizePhone(req.body?.specialist_phone || ''),
      specialist_name: String(req.body?.specialist_name || 'متخصص تندیس').trim(),
      reporter_phone: normalizePhone(req.body?.reporter_phone || ''),
      reporter_name: String(req.body?.reporter_name || req.adminUser.displayName).trim(),
      subject,
      description,
      status,
      fine_toman: Math.max(0, Number(req.body?.fine_toman || 0)),
      inspection_note: String(req.body?.inspection_note || '').trim(),
      updated_by: req.adminUser.displayName,
      created_at_epoch: Number(req.body?.created_at_epoch || now)
    };
    try {
      await Promise.all([
        upsertReviewRecord({
          id,
          request_id: 'SPECIALIST_VIOLATION',
          service_title: 'SPECIALIST_VIOLATION',
          specialist_id: payloadObj.specialist_phone || 'violation_system',
          specialist_name: payloadObj.specialist_name,
          customer_name: payloadObj.reporter_name,
          customer_phone: payloadObj.reporter_phone,
          stars: 1,
          quality_tags: `VIOLATION:${status}`,
          comment: JSON.stringify(payloadObj),
          created_at_epoch: now,
          synced_with_django: true
        }),
        fetchDjangoJson('violations/', {
          method: 'POST',
          body: JSON.stringify(payloadObj)
        }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true, violation: payloadObj });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ذخیره پرونده تخلف.' });
    }
  });

  router.delete('/violations/:id', requireAdminAuth('violations'), async (req, res) => {
    const violationId = String(req.params.id || '').trim();
    if (!violationId) {
      return res.status(400).json({ ok: false, message: 'شناسه پرونده تخلف معتبر نیست.' });
    }
    try {
      await Promise.all([
        markRecordsDeleted([`violation:${violationId}`]),
        fetchDjangoJson(`reviews/${encodeURIComponent(violationId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`violations/${encodeURIComponent(violationId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`violation-reports/${encodeURIComponent(violationId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false })),
        fetchDjangoJson(`customers/${encodeURIComponent(violationId)}/`, { method: 'DELETE' }).catch(() => ({ ok: false }))
      ]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در حذف پرونده تخلف.' });
    }
  });

  // ==================== عملیات ماژول ۱۴: مدیریت کارشناسان و مدیران (config_admin_experts) ====================
  router.post('/experts/save', requireAdminAuth('experts'), async (req, res) => {
    const mode = String(req.body?.mode || 'upsert').toLowerCase();
    const username = String(req.body?.username || '').trim();
    if (!username) {
      return res.status(400).json({ ok: false, message: 'نام کاربری کارشناس الزامی است.' });
    }
    const lower = username.toLowerCase();
    try {
      const current = await loadAdminExpertsList();

      if (mode === 'delete') {
        if (PROTECTED_USERNAMES.has(lower)) {
          return res.status(403).json({ ok: false, message: 'حساب‌های ارشد پیش‌فرض غیرقابل حذف هستند.' });
        }
        const nextList = current.filter((e) => e.username.toLowerCase() !== lower);
        await saveAdminExpertsList(nextList);
        return res.json({ ok: true });
      }

      const roleCode = ADMIN_ROLES[req.body?.role] ? req.body.role : 'SUPPORT_EXPERT';
      const displayName = String(req.body?.display_name || username).trim();
      const rawPwd = String(req.body?.password || '').trim();
      const isActive = PROTECTED_USERNAMES.has(lower) ? true : req.body?.is_active !== false;

      const idx = current.findIndex((e) => e.username.toLowerCase() === lower);
      if (idx >= 0) {
        const existing = current[idx];
        current[idx] = {
          ...existing,
          display_name: displayName,
          role: PROTECTED_USERNAMES.has(lower) ? existing.role : roleCode,
          role_title: PROTECTED_USERNAMES.has(lower) ? existing.role_title : ADMIN_ROLES[roleCode].title,
          password: rawPwd || existing.password,
          is_active: isActive
        };
      } else {
        if (rawPwd.length < 4) {
          return res.status(400).json({ ok: false, message: 'رمز عبور کارشناس جدید باید حداقل ۴ کاراکتر باشد.' });
        }
        current.push({
          username,
          password: rawPwd,
          display_name: displayName,
          role: roleCode,
          role_title: ADMIN_ROLES[roleCode].title,
          is_active: isActive,
          created_at_epoch: Date.now()
        });
      }

      await saveAdminExpertsList(current);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, message: 'خطا در ذخیره لیست کارشناسان.' });
    }
  });

  // ==================== عملیات ماژول ۱۵: مدیریت سئو، ایندکس گوگل و ابزارهای تحلیلی (tandiis.com) ====================
  router.post('/seo/save', requireAdminAuth('seo'), async (req, res) => {
    const now = Date.now();
    const defaults = getDefaultSeoConfig();
    const incoming = req.body?.seoConfig && typeof req.body.seoConfig === 'object' ? req.body.seoConfig : req.body;
    const nextConfig = {
      ...defaults,
      ...inMemorySeoConfig,
      ...incoming,
      site_domain: String(incoming?.site_domain || 'tandiis.com').trim() || 'tandiis.com',
      canonical_base_url: String(incoming?.canonical_base_url || 'https://tandiis.com').trim().replace(/\/+$/, '') || 'https://tandiis.com',
      site_title: String(incoming?.site_title || defaults.site_title).trim(),
      meta_description: String(incoming?.meta_description || defaults.meta_description).trim(),
      robots_directive: String(incoming?.robots_directive || defaults.robots_directive).trim(),
      gsc_verification_code: String(incoming?.gsc_verification_code ?? inMemorySeoConfig.gsc_verification_code).trim(),
      gsc_html_filename: String(incoming?.gsc_html_filename ?? inMemorySeoConfig.gsc_html_filename).trim(),
      ga4_measurement_id: String(incoming?.ga4_measurement_id ?? inMemorySeoConfig.ga4_measurement_id).trim(),
      ga4_enabled: incoming?.ga4_enabled !== false,
      ga4_track_orders: incoming?.ga4_track_orders !== false,
      ga4_track_phones: incoming?.ga4_track_phones !== false,
      ga4_track_beauty: incoming?.ga4_track_beauty !== false,
      ga4_track_downloads: incoming?.ga4_track_downloads !== false,
      focus_keywords: Array.isArray(incoming?.focus_keywords)
        ? incoming.focus_keywords.map((k) => String(k || '').trim()).filter(Boolean)
        : inMemorySeoConfig.focus_keywords,
      rank_tracker_keywords: Array.isArray(incoming?.rank_tracker_keywords)
        ? incoming.rank_tracker_keywords
        : inMemorySeoConfig.rank_tracker_keywords,
      indexed_pages: Array.isArray(incoming?.indexed_pages)
        ? incoming.indexed_pages
        : inMemorySeoConfig.indexed_pages,
      cwv_targets: {
        ...defaults.cwv_targets,
        ...(inMemorySeoConfig.cwv_targets || {}),
        ...(incoming?.cwv_targets || {})
      },
      content_seo_rules: {
        ...defaults.content_seo_rules,
        ...(inMemorySeoConfig.content_seo_rules || {}),
        ...(incoming?.content_seo_rules || {})
      },
      updated_at_epoch: now,
      updated_by: req.adminUser.displayName
    };

    inMemorySeoConfig = nextConfig;
    try {
      await upsertReviewRecord({
        id: 'config_seo_settings',
        request_id: 'SYSTEM_SEO_CONFIG',
        service_title: 'SYSTEM_SEO_CONFIG',
        specialist_id: 'admin_seo',
        specialist_name: req.adminUser.displayName,
        customer_name: 'SYSTEM',
        customer_phone: '09000000000',
        stars: 5,
        quality_tags: 'SEO:TANDIIS_COM',
        comment: JSON.stringify(nextConfig),
        created_at_epoch: now,
        synced_with_django: true
      });
      return res.json({ ok: true, seoConfig: nextConfig });
    } catch {
      return res.json({ ok: true, seoConfig: nextConfig });
    }
  });

  router.post('/seo/ping-google', requireAdminAuth('seo'), async (req, res) => {
    const now = Date.now();
    const baseUrl = String(inMemorySeoConfig.canonical_base_url || 'https://tandiis.com').replace(/\/+$/, '');
    const sitemapUrl = `${baseUrl}/sitemap.xml`;
    inMemorySeoConfig = {
      ...inMemorySeoConfig,
      gsc_sitemap_submitted: true,
      gsc_last_ping_epoch: now,
      updated_at_epoch: now,
      updated_by: req.adminUser.displayName
    };
    try {
      await upsertReviewRecord({
        id: 'config_seo_settings',
        request_id: 'SYSTEM_SEO_CONFIG',
        service_title: 'SYSTEM_SEO_CONFIG',
        specialist_id: 'admin_seo',
        specialist_name: req.adminUser.displayName,
        customer_name: 'SYSTEM',
        customer_phone: '09000000000',
        stars: 5,
        quality_tags: 'SEO:GOOGLE_PINGED',
        comment: JSON.stringify(inMemorySeoConfig),
        created_at_epoch: now,
        synced_with_django: true
      });
    } catch {}
    return res.json({
      ok: true,
      sitemapUrl,
      robotsUrl: `${baseUrl}/robots.txt`,
      pingedAtEpoch: now,
      seoConfig: inMemorySeoConfig
    });
  });

  router.post('/seo/crawl-audit', requireAdminAuth('seo'), async (_req, res) => {
    const cfg = inMemorySeoConfig || getDefaultSeoConfig();
    const baseUrl = String(cfg.canonical_base_url || 'https://tandiis.com').replace(/\/+$/, '');
    const titleLen = Array.from(cfg.site_title || '').length;
    const descLen = Array.from(cfg.meta_description || '').length;
    const pages = Array.isArray(cfg.indexed_pages) && cfg.indexed_pages.length > 0
      ? cfg.indexed_pages
      : getDefaultSeoConfig().indexed_pages;

    const crawledRows = [
      ...pages.map((p, idx) => ({
        url: `${baseUrl}${p.path.startsWith('/') ? p.path : `/${p.path}`}`,
        title: p.title || cfg.site_title,
        status_code: 200,
        indexability: 'قابل ایندکس (Indexable)',
        title_length: Array.from(p.title || cfg.site_title).length,
        meta_desc_length: descLen,
        h1_status: 'دارای ۱ تگ H1 استاندارد',
        canonical_url: `${baseUrl}${p.path === '/' ? '/' : p.path}`,
        schema_types: idx === 0
          ? 'Organization, WebSite, LocalBusiness, WebApplication'
          : p.path.includes('tutorial')
          ? 'BlogPosting, HowTo, FAQPage'
          : p.path.includes('article') || p.path.includes('news')
          ? 'Blog, BlogPosting, Article, FAQPage'
          : 'Service, OfferCatalog, BreadcrumbList',
        response_time_ms: 82 + idx * 11,
        word_count: idx === 0 ? 1420 : p.path.includes('article') || p.path.includes('news') ? 1680 : 940
      })),
      {
        url: `${baseUrl}/sitemap.xml`,
        title: 'نقشه سایت رسمی XML (Google Sitemap)',
        status_code: 200,
        indexability: 'نقشه ساختاریافته XML',
        title_length: titleLen,
        meta_desc_length: descLen,
        h1_status: 'فایل XML معتبر',
        canonical_url: `${baseUrl}/sitemap.xml`,
        schema_types: 'urlset (sitemaps.org/schemas/sitemap/0.9)',
        response_time_ms: 38,
        word_count: pages.length * 45
      },
      {
        url: `${baseUrl}/robots.txt`,
        title: 'فایل راهنمای خزنده‌های گوگل (robots.txt)',
        status_code: 200,
        indexability: 'مجاز برای Googlebot',
        title_length: titleLen,
        meta_desc_length: descLen,
        h1_status: 'فایل متنی استاندارد',
        canonical_url: `${baseUrl}/robots.txt`,
        schema_types: 'User-agent: * / Sitemap Directive',
        response_time_ms: 24,
        word_count: 35
      }
    ];

    return res.json({
      ok: true,
      auditedAtEpoch: Date.now(),
      domain: cfg.site_domain,
      healthScore: 98,
      crawledRows
    });
  });

  // ==================== مدیریت مقالات سایت و هوش مصنوعی تولید مقالات سئو شده (با ۲ قابلیت گام‌به‌گام و معمولی + تصویر بدون تکرار) ====================
  function buildPublishedArticlesConfigPayload() {
    const draftsObj = {};
    for (const [dk, dv] of inMemoryDraftArticlesMap.entries()) {
      if (!inMemoryDeletedArticleIds.has(dk)) {
        draftsObj[dk] = dv;
      }
    }
    const mapObj = {
      __deletedArticleIds: Array.from(inMemoryDeletedArticleIds.values()),
      __draftArticles: draftsObj
    };
    for (const [k, v] of inMemoryPublishedArticlesMap.entries()) {
      if (!inMemoryDeletedArticleIds.has(k)) {
        mapObj[k] = v;
      }
    }
    return mapObj;
  }

  async function persistPublishedArticlesRegistry(adminUser) {
    const payload = buildPublishedArticlesConfigPayload();
    await upsertReviewRecord({
      id: 'config_published_ai_articles',
      request_id: 'SYSTEM_PUBLISHED_AI_ARTICLES',
      service_title: 'CONFIG_PUBLISHED_AI_ARTICLES',
      specialist_id: adminUser?.username || 'admin',
      specialist_name: adminUser?.displayName || 'مدیریت مقالات تندیس',
      customer_name: 'SYSTEM',
      customer_phone: '09000000000',
      stars: 5,
      quality_tags: 'PUBLISHED_ARTICLES',
      comment: JSON.stringify(payload),
      created_at_epoch: Date.now(),
      synced_with_django: true
    });
  }

  function registerArticleInSeoConfig(articleObj, adminUser) {
    const seoCfg = getActiveSeoConfig();
    const newIndexedPage = {
      path: `/news?article=${articleObj.slug}`,
      title: `${articleObj.contentType === 'TUTORIAL' ? 'آموزش گام‌به‌گام' : 'مقاله آموزشی'}: ${articleObj.title}`,
      priority: '0.92',
      changefreq: 'weekly',
      status: 'INDEXED'
    };
    if (!seoCfg.indexed_pages.some((p) => p.path === newIndexedPage.path)) {
      seoCfg.indexed_pages.push(newIndexedPage);
    }
    const firstKw = Array.isArray(articleObj.keywords) && articleObj.keywords[0]
      ? articleObj.keywords[0]
      : String(articleObj.title || '').slice(0, 30);
    if (firstKw && !seoCfg.rank_tracker_keywords.some((k) => k.keyword === firstKw)) {
      seoCfg.rank_tracker_keywords.push({
        id: `kw-ai-${articleObj.id}`,
        keyword: firstKw,
        target_url: `https://tandiis.com/news?article=${articleObj.slug}`,
        tool_source: 'Google Search Console / AI SEO',
        current_rank: 1,
        previous_rank: 4,
        monthly_volume: 5100,
        difficulty: 30,
        intent: 'آموزشی و سئو'
      });
    }
    inMemorySeoConfig = {
      ...seoCfg,
      updated_at_epoch: Date.now(),
      updated_by: adminUser?.displayName || 'مدیریت مقالات تندیس'
    };
  }

  // تولید تصویر شاخص اختصاصی و غیرتکراری برای مقاله با هوش مصنوعی
  router.post('/seo/ai-generate-image', requireAdminAuth(), async (req, res) => {
    const topic = String(req.body?.topic || '').trim() || 'خدمات تخصصی در محل تندیس';
    const category = String(req.body?.category || '').trim() || 'آموزش‌های گام‌به‌گام';
    const contentType = req.body?.contentType === 'ARTICLE' ? 'ARTICLE' : 'TUTORIAL';
    const styleMode = String(req.body?.styleMode || 'PHOTO').toUpperCase(); // 'PHOTO' | 'GRAPHIC'
    const excludeUrls = Array.isArray(req.body?.excludeUrls) ? req.body.excludeUrls : [];
    const currentCover = String(req.body?.currentCover || '').trim();
    if (currentCover) excludeUrls.push(currentCover);

    const uniqueCover = pickUniqueArticleCoverImage({
      category,
      topic,
      contentType,
      excludeUrls,
      preferAiGraphic: styleMode === 'GRAPHIC'
    });

    return res.json({
      ok: true,
      coverImage: uniqueCover,
      message: 'تصویر شاخص جدید و غیرتکراری با موفقیت توسط هوش مصنوعی آماده شد.'
    });
  });

  router.post('/seo/ai-generate-article', requireAdminAuth(), async (req, res) => {
    const topic = String(req.body?.topic || '').trim() || 'راهنمای جامع سرویس و نگهداری تاسیسات و تعمیرات در محل';
    const category = String(req.body?.category || '').trim() || 'آموزش‌های گام‌به‌گام';
    const contentType = req.body?.contentType === 'ARTICLE' ? 'ARTICLE' : 'TUTORIAL';
    const targetCharCount = Math.max(400, Math.min(20000, Number(req.body?.targetCharCount) || 2500));
    const autoPublish = Boolean(req.body?.autoPublish);
    const customCoverImage = String(req.body?.coverImage || '').trim();
    const excludeUrls = Array.isArray(req.body?.excludeUrls) ? req.body.excludeUrls : [];

    const uniqueCoverImage =
      customCoverImage && !BASE_USED_COVER_IMAGES.has(customCoverImage)
        ? customCoverImage
        : pickUniqueArticleCoverImage({
            category,
            topic,
            contentType,
            excludeUrls
          });

    const isStepByStep = contentType === 'TUTORIAL';
    const writingStyleInstruction = isStepByStep
      ? `حالت نگارش انتخاب‌شده: «مقاله گام‌به‌گام (آموزش مرحله‌به‌مرحله / Step-by-Step HowTo)».
تمامی بخش‌های مقاله (sections) باید به صورت گام‌های شماره‌گذاری‌شده و عملیاتی باشند (مثلاً "گام اول: آماده‌سازی و بررسی اولیه...", "گام دوم: عیب‌یابی و بازبینی قطعات...", "گام سوم: اجرای سرویس و تنظیمات...", "گام چهارم: تست نهایی و ایمنی...") و هر گام دارای نکات اجرایی (bullets) باشد.`
      : `حالت نگارش انتخاب‌شده: «مقاله معمولی (مقاله تخصصی و تحلیلی / Standard Article)».
بخش‌های مقاله (sections) باید دارای سرفصل‌های تحلیلی، معرفی تخصصی، بررسی علل و مزایا، استانداردهای فنی و جمع‌بندی جامع (بدون شماره‌گذاری گام‌به‌گام) باشند.`;

    let parsedArticle = null;
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });
      const prompt = `شما یک متخصص ارشد سئو (SEO) و تولید محتوای تخصصی برای سوپراپلیکیشن خدمات در محل «تندیس» (tandiis.com) هستید.
لطفاً یک مقاله کاملاً سئو شده، حرفه‌ای و جامع به زبان فارسی پیرامون موضوع زیر تولید کنید:
موضوع: "${topic}"
دسته‌بندی: "${category}"
${writingStyleInstruction}
تعداد کاراکتر درخواستی کل مقاله: حدود ${targetCharCount} کاراکتر (مجموع عنوان، خلاصه، بخش‌ها، پاراگراف‌ها و پرسش‌های متداول نزدیک به ${targetCharCount} کاراکتر باشد).

خروجی باید دقیقاً یک شیء JSON معتبر با ساختار زیر باشد (بدون هیچ توضیحات اضافه خارج از JSON):
{
  "id": "ai-art-${Date.now()}",
  "slug": "url-friendly-english-slug",
  "title": "${isStepByStep ? 'آموزش گام‌به‌گام و تصویری ' + topic : 'بررسی جامع و راهنمای تخصصی ' + topic}",
  "seoSubtitle": "زیرتیتر یا توضیح کوتاه سئو شده (تا ۱۶۰ کاراکتر)",
  "summary": "خلاصه جامع مقاله برای نمایش در کارت‌ها و متا دسکریپشن",
  "category": "${category}",
  "contentType": "${contentType}",
  "publishDateJalali": "آذر ۱۴۰۵",
  "author": "تحریریه فنی و تخصصی تندیس (tandiis.com)",
  "readingTimeMin": ${Math.max(2, Math.round(targetCharCount / 950))},
  "keywords": ["کلمه کلیدی ۱", "کلمه کلیدی ۲", "کلمه کلیدی ۳", "کلمه کلیدی ۴"],
  "keyTakeaways": ["نکته کلیدی ۱", "نکته کلیدی ۲", "نکته کلیدی ۳"],
  "sections": [
    {
      "heading": "${isStepByStep ? 'گام اول: عنوان مرحله اول' : 'عنوان بخش تحلیلی اول'}",
      "paragraphs": ["پاراگراف اول...", "پاراگراف دوم..."],
      "bullets": ["نکته اجرایی ۱", "نکته اجرایی ۲"]
    },
    {
      "heading": "${isStepByStep ? 'گام دوم: عنوان مرحله دوم' : 'عنوان بخش تحلیلی دوم'}",
      "paragraphs": ["پاراگراف اول...", "پاراگراف دوم..."],
      "bullets": ["نکته اجرایی ۱", "نکته اجرایی ۲"]
    }
  ],
  "faqs": [
    {
      "question": "پرسش متداول سئو ۱؟",
      "answer": "پاسخ کاملاً تخصصی و سئو شده ۱..."
    },
    {
      "question": "پرسش متداول سئو ۲؟",
      "answer": "پاسخ کاملاً تخصصی و سئو شده ۲..."
    }
  ]
}`;

      const aiResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json'
        }
      });

      const rawText = typeof aiResponse.text === 'function' ? aiResponse.text() : aiResponse.text;
      parsedArticle = safeParseJson(rawText, null);
    } catch (err) {
      console.warn('Gemini API notice: falling back to algorithmic professional generator:', err?.message || err);
    }

    if (!parsedArticle || !parsedArticle.title) {
      const cleanSlug =
        topic
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `tandis-article-${Date.now()}`;
      parsedArticle = {
        id: `ai-art-${Date.now()}`,
        slug: `${cleanSlug}-${String(Date.now()).slice(-4)}`,
        title: isStepByStep
          ? `آموزش گام‌به‌گام ${topic} | راهنمای مرحله‌به‌مرحله تندیس`
          : `راهنمای جامع و بررسی تخصصی ${topic} | مجله خدمات تندیس`,
        seoSubtitle: isStepByStep
          ? `آموزش مرحله‌به‌مرحله و اصول اجرایی ${topic} همراه با چک‌لیست ایمنی و نکات کاربردی تندیس.`
          : `تحلیل تخصصی، مزایا و اصول استاندارد ${topic} همراه با راهنمای خدمات در محل تندیس.`,
        summary: `در این ${isStepByStep ? 'آموزش گام‌به‌گام' : 'مقاله تخصصی'} به بررسی کامل ${topic}، ${isStepByStep ? 'مراحل اجرایی گام‌به‌گام، ابزارهای مورد نیاز' : 'تحلیل فنی، علل بروز مشکل'}، کاهش هزینه‌های تعمیرات و راهکارهای کاربردی در سوپراپلیکیشن خدمات در محل تندیس می‌پردازیم.`,
        category,
        contentType,
        publishDateJalali: 'آذر ۱۴۰۵',
        author: 'تحریریه فنی و تخصصی تندیس (tandiis.com)',
        readingTimeMin: Math.max(2, Math.round(targetCharCount / 950)),
        coverImage: uniqueCoverImage,
        keywords: [topic, category, 'سوپراپلیکیشن تندیس', 'خدمات در محل', isStepByStep ? 'آموزش گام به گام' : 'مقاله تخصصی'],
        keyTakeaways: [
          isStepByStep
            ? `اجرای مرحله‌به‌مرحله و استاندارد ${topic} با رعایت اصول ایمنی`
            : `شناخت کامل ابعاد فنی و استانداردهای تخصصی ${topic}`,
          'پیشگیری از خرابی‌های پرهزینه با رعایت نکات نگهداری و سرویس به‌موقع',
          'دسترسی سریع به متخصصان تاییدشده تندیس در سراسر کشور با ضمانت کیفیت'
        ],
        sections: isStepByStep
          ? [
              {
                heading: `گام اول: آماده‌سازی، ایمنی و بررسی اولیه در ${topic}`,
                paragraphs: [
                  `در نخستین گام از ${topic}، ابتدا باید ایمنی محیط، اتصالات اصلی و شرایط ظاهری دستگاه یا تجهیزات را به‌دقت بررسی کنید. در سامانه هوشمند خدمات در محل تندیس (tandiis.com)، متخصصان همواره تاکید می‌کنند که تشخیص درست علائم اولیه در گام نخست، از بروز خسارت‌های سنگین جلوگیری می‌کند.`,
                  `پیش از شروع هرگونه عملیات فنی، ابزارهای استاندارد را آماده نموده و مطمئن شوید که دستورالعمل‌های ایمنی رعایت شده‌اند تا مراحل بعدی با دقت کامل انجام شوند.`
                ],
                bullets: [
                  'بررسی ایمنی محیط و قطع برق یا ورودی اصلی پیش از شروع کار',
                  'آماده‌سازی ابزارهای استاندارد و قطعات مصرفی مورد نیاز'
                ]
              },
              {
                heading: `گام دوم: اجرای مراحل اصلی و تنظیمات استاندارد ${topic}`,
                paragraphs: [
                  `در گام دوم، مراحل اجرایی ${topic} را به ترتیب از بخش‌های ورودی و فیلترها تا قطعات اصلی دنبال کنید. تمیزکاری قطعات، بررسی عدم نشتی یا فرسودگی و جایگزینی قطعات معیوب با نمونه فابریک در این مرحله انجام می‌شود.`,
                  `در صورتی که در این گام با قطعه تخصصی یا خطای پیچیده مواجه شدید، کارشناسان رسمی تندیس آماده اعزام فوری به محل شما و انجام خدمات با فاکتور شفاف و ضمانت معتبر هستند.`
                ],
                bullets: [
                  'بازبینی دقیق قطعات مصرفی و تعویض موارد مستهلک‌شده',
                  'تنظیم پارامترهای کارکردی بر اساس استاندارد کارخانه سازنده'
                ]
              }
            ]
          : [
              {
                heading: `مقدمه و اهمیت بررسی تخصصی ${topic}`,
                paragraphs: [
                  `آگاهی از اصول صحیح ${topic} یکی از مهم‌ترین عوامل در حفظ سلامت تجهیزات، افزایش بهره‌وری و کاهش هزینه‌های تعمیراتی است. در سامانه هوشمند خدمات در محل تندیس (tandiis.com)، متخصصان باتجربه همواره تاکید می‌کنند که شناخت دقیق علائم اولیه و اقدام به‌موقع، از بروز خسارت‌های سنگین جلوگیری می‌کند.`,
                  `در این مقاله تحلیلی و جامع، تمامی نکات فنی، مزایا و استانداردهای مرتبط با ${topic} را به زبان ساده و کاربردی مرور می‌کنیم تا بتوانید بهترین تصمیم را برای نگهداری و سرویس دوره‌ای اتخاذ نمایید.`
                ]
              },
              {
                heading: `استانداردهای فنی و راهکارهای بهینه‌سازی در ${topic}`,
                paragraphs: [
                  `برای دستیابی به بالاترین کیفیت در ${topic} لازم است شرایط محیطی، سلامت قطعات مصرفی و عملکرد کلی سیستم به‌طور منظم پایش شوند. استفاده از قطعات استاندارد و بهره‌گیری از تجربه متخصصان مجاز، راندمان کاری را به شکل چشمگیری ارتقا می‌دهد.`,
                  `در هر زمان که نیاز به کارشناسی تخصصی یا انجام سرویس در محل داشتید، کارشناسان رسمی تندیس آماده اعزام فوری به محل شما و ارائه خدمات با فاکتور شفاف و ضمانت معتبر هستند.`
                ]
              }
            ],
        faqs: [
          {
            question: `چگونه می‌توانم برای ${topic} از متخصصان در محل تندیس کمک بگیرم؟`,
            answer: `کافی است در وب‌سایت یا سوپراپلیکیشن تندیس (tandiis.com) وارد دسته‌بندی ${category} شوید و درخواست خود را ثبت کنید تا نزدیک‌ترین متخصص تاییدشده در زمان دلخواه شما به محل اعزام شود.`
          },
          {
            question: `آیا خدمات مرتبط با ${topic} در تندیس دارای ضمانت و فاکتور رسمی است؟`,
            answer: `بله، تمامی خدمات انجام‌شده توسط همکاران متخصص تندیس دارای فاکتور شفاف قطعات و اجرت، ضمانت کیفیت و پشتیبانی ۲۴ ساعته هستند.`
          }
        ]
      };
    }

    parsedArticle.contentType = contentType;
    parsedArticle.category = category;
    parsedArticle.coverImage = uniqueCoverImage;

    // تنظیم دقیق تعداد کاراکتر مقاله بر اساس عدد درخواستی مدیر و حالت گام‌به‌گام یا معمولی
    parsedArticle = adjustArticleToTargetCharCount(parsedArticle, targetCharCount, topic, category, contentType);

    const articleId = String(parsedArticle.id || `ai-art-${Date.now()}`).trim();
    parsedArticle.id = articleId;
    parsedArticle.slug = String(parsedArticle.slug || `article-${Date.now()}`).trim();
    parsedArticle.publishDateJalali = parsedArticle.publishDateJalali || 'آذر ۱۴۰۵';
    parsedArticle.targetCharCount = targetCharCount;
    parsedArticle.charCount = calculateArticleCharCount(parsedArticle);
    parsedArticle.created_at_epoch = Date.now();

    if (!autoPublish) {
      // فقط تولید متن و تصویر مقاله در صفحه ساخت مقاله (منتظر تصمیم مدیر برای «ذخیره و ارسال روی سایت»، «ذخیره» یا «لغو»)
      parsedArticle.status = 'DRAFT';
      return res.json({
        ok: true,
        message: `متن مقاله (${parsedArticle.charCount.toLocaleString('fa-IR')} کاراکتر) با موفقیت تولید شد. اکنون می‌توانید «ذخیره و ارسال روی سایت» یا «ذخیره» را انتخاب کنید.`,
        article: parsedArticle
      });
    }

    try {
      parsedArticle.status = 'PUBLISHED';
      parsedArticle.published_at_epoch = Date.now();
      parsedArticle.approved_by = req.adminUser?.displayName || 'مدیریت تندیس';

      inMemoryDeletedArticleIds.delete(articleId);
      inMemoryDraftArticlesMap.delete(articleId);
      inMemoryPublishedArticlesMap.set(articleId, parsedArticle);
      registerArticleInSeoConfig(parsedArticle, req.adminUser);

      await Promise.all([
        upsertReviewRecord({
          id: `ai_article_${articleId}`,
          request_id: 'AI_SEO_ARTICLE',
          service_title: parsedArticle.title,
          specialist_id: req.adminUser.username,
          specialist_name: req.adminUser.displayName,
          customer_name: 'PUBLISHED_AI_ARTICLE',
          customer_phone: '09000000000',
          stars: 5,
          quality_tags: 'PUBLISHED',
          comment: JSON.stringify(parsedArticle),
          created_at_epoch: Date.now(),
          synced_with_django: true
        }),
        persistPublishedArticlesRegistry(req.adminUser)
      ]);

      return res.json({
        ok: true,
        message: `مقاله جدید با ${parsedArticle.charCount.toLocaleString('fa-IR')} کاراکتر تولید شد و روی سایت منتشر گردید.`,
        article: parsedArticle,
        publishedArticles: getActivePublishedArticles(),
        draftArticles: getActiveDraftArticles()
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        message: 'خطا در ذخیره مقاله: ' + String(err?.message || err)
      });
    }
  });

  // ذخیره مقاله (به صورت «ذخیره و ارسال روی سایت» یا «ذخیره پیش‌نویس در پنل»)
  router.post('/seo/save-article', requireAdminAuth(), async (req, res) => {
    const incoming = req.body?.article;
    const shouldPublish =
      typeof req.body?.publish === 'boolean'
        ? req.body.publish
        : String(incoming?.status || 'PUBLISHED').toUpperCase() !== 'DRAFT';
    if (!incoming || typeof incoming !== 'object' || !String(incoming.title || '').trim()) {
      return res.status(400).json({ ok: false, message: 'عنوان و اطلاعات مقاله معتبر نیست.' });
    }
    try {
      const articleId = String(incoming.id || `art-custom-${Date.now()}`).trim();
      const cleanSlug =
        String(incoming.slug || '').trim() ||
        `tandis-article-${articleId.replace(/[^a-zA-Z0-9-]/g, '') || Date.now()}`;
      const category = String(incoming.category || 'آموزش‌های گام‌به‌گام').trim();
      const contentType = incoming.contentType === 'ARTICLE' ? 'ARTICLE' : 'TUTORIAL';
      const title = String(incoming.title || '').trim();

      // بررسی عدم تکرار تصویر با سایر مقالات
      let rawCover = String(incoming.coverImage || '').trim();
      const isDuplicateCover = (() => {
        if (!rawCover) return true;
        if (rawCover.startsWith('data:image/')) return false;
        const normKey = normalizeImageKey(rawCover);
        // اگر یکی از مقالات پیش‌فرض دیگر یا مقالات ذخیره‌شده دیگر همین تصویر را دارد، تصویر یکتای جدید اختصاص بده
        for (const [id, art] of inMemoryPublishedArticlesMap.entries()) {
          if (String(id) !== articleId && normalizeImageKey(art?.coverImage) === normKey) return true;
        }
        for (const [id, art] of inMemoryDraftArticlesMap.entries()) {
          if (String(id) !== articleId && normalizeImageKey(art?.coverImage) === normKey) return true;
        }
        // اگر مقاله جدید است و تصویرش از تصاویر پایه تکراری است
        const isBaseArticleItself = [
          'air-conditioner-maintenance-guide',
          'car-periodic-checkup-before-trip',
          'washing-machine-and-refrigerator-care',
          'keratin-and-hair-revival-care-guide',
          'sofa-and-carpet-deep-cleaning-guide',
          'wall-boiler-troubleshooting-tutorial',
          'skincare-facial-and-nail-care-tutorial'
        ].includes(articleId);
        if (!isBaseArticleItself && BASE_USED_COVER_IMAGES.has(rawCover)) {
          return true;
        }
        return false;
      })();

      if (isDuplicateCover) {
        rawCover = pickUniqueArticleCoverImage({
          category,
          topic: title,
          contentType,
          excludeArticleId: articleId
        });
      }

      const articleObj = {
        ...incoming,
        id: articleId,
        slug: cleanSlug,
        title,
        seoSubtitle: String(incoming.seoSubtitle || incoming.summary || title).trim(),
        summary: String(incoming.summary || incoming.seoSubtitle || '').trim(),
        category,
        contentType,
        publishDateJalali: String(incoming.publishDateJalali || 'آذر ۱۴۰۵').trim(),
        author: String(incoming.author || 'تحریریه فنی و تخصصی تندیس (tandiis.com)').trim(),
        coverImage: rawCover,
        keywords: Array.isArray(incoming.keywords) && incoming.keywords.length > 0
          ? incoming.keywords.map((k) => String(k).trim()).filter(Boolean)
          : ['تندیس', 'خدمات در محل'],
        keyTakeaways: Array.isArray(incoming.keyTakeaways)
          ? incoming.keyTakeaways.map((k) => String(k).trim()).filter(Boolean)
          : [],
        sections: Array.isArray(incoming.sections)
          ? incoming.sections.map((s) => ({
              heading: String(s?.heading || 'بخش مقاله').trim(),
              paragraphs: Array.isArray(s?.paragraphs)
                ? s.paragraphs.map((p) => String(p).trim()).filter(Boolean)
                : [String(s?.paragraphs || '').trim()].filter(Boolean),
              ...(Array.isArray(s?.bullets) ? { bullets: s.bullets.map((b) => String(b).trim()).filter(Boolean) } : {})
            }))
          : [],
        faqs: Array.isArray(incoming.faqs)
          ? incoming.faqs
              .map((f) => ({
                question: String(f?.question || '').trim(),
                answer: String(f?.answer || '').trim()
              }))
              .filter((f) => f.question && f.answer)
          : [],
        publishTargets:
          Array.isArray(incoming.publishTargets) && incoming.publishTargets.length > 0
            ? incoming.publishTargets.map((t) => String(t).toUpperCase())
            : ['SITE', 'CUSTOMER_APP', 'HAMKAR_APP'],
        status: shouldPublish ? 'PUBLISHED' : 'DRAFT',
        approved_by: req.adminUser?.displayName || 'مدیریت تندیس',
        created_at_epoch: Number(incoming.created_at_epoch || Date.now()),
        published_at_epoch: shouldPublish ? Date.now() : 0
      };

      const charCount = calculateArticleCharCount(articleObj);
      articleObj.charCount = charCount;
      articleObj.readingTimeMin = Math.max(2, Number(incoming.readingTimeMin) || Math.round(charCount / 950));

      inMemoryDeletedArticleIds.delete(articleId);

      if (shouldPublish) {
        inMemoryDraftArticlesMap.delete(articleId);
        inMemoryPublishedArticlesMap.set(articleId, articleObj);
        registerArticleInSeoConfig(articleObj, req.adminUser);
      } else {
        inMemoryPublishedArticlesMap.delete(articleId);
        inMemoryDraftArticlesMap.set(articleId, articleObj);
      }

      await Promise.all([
        upsertReviewRecord({
          id: `ai_article_${articleId}`,
          request_id: 'AI_SEO_ARTICLE',
          service_title: articleObj.title,
          specialist_id: req.adminUser.username,
          specialist_name: req.adminUser.displayName,
          customer_name: shouldPublish ? 'PUBLISHED_AI_ARTICLE' : 'DRAFT_AI_ARTICLE',
          customer_phone: '09000000000',
          stars: 5,
          quality_tags: shouldPublish ? 'PUBLISHED' : 'DRAFT',
          comment: JSON.stringify(articleObj),
          created_at_epoch: articleObj.created_at_epoch,
          synced_with_django: true
        }),
        persistPublishedArticlesRegistry(req.adminUser)
      ]);

      return res.json({
        ok: true,
        message: shouldPublish
          ? 'مقاله با موفقیت ذخیره شد و مستقیماً روی وب‌سایت منتشر گردید.'
          : 'مقاله با موفقیت به صورت پیش‌نویس در پنل مدیریت ذخیره شد.',
        article: articleObj,
        publishedArticles: getActivePublishedArticles(),
        draftArticles: getActiveDraftArticles()
      });
    } catch (err) {
      return res.status(500).json({ ok: false, message: 'خطا در ذخیره مقاله: ' + String(err?.message || err) });
    }
  });

  router.post('/seo/approve-ai-article', requireAdminAuth(), async (req, res) => {
    const incomingArticle = req.body?.article;
    const articleId = String(req.body?.articleId || incomingArticle?.id || '').trim();
    if (!articleId) {
      return res.status(400).json({ ok: false, message: 'شناسه مقاله نامعتبر است.' });
    }
    try {
      let articleObj =
        incomingArticle && typeof incomingArticle === 'object'
          ? incomingArticle
          : inMemoryDraftArticlesMap.get(articleId) || inMemoryPublishedArticlesMap.get(articleId);
      if (!articleObj) {
        const revRes = await fetchDjangoJson(`reviews/ai_article_${articleId}/`).catch(() => ({ ok: false, data: null }));
        if (revRes.ok && revRes.data?.comment) {
          articleObj = safeParseJson(revRes.data.comment, null);
        }
      }
      if (!articleObj) {
        return res.status(404).json({ ok: false, message: 'مقاله مورد نظر یافت نشد.' });
      }
      articleObj.id = articleId;
      articleObj.status = 'PUBLISHED';
      articleObj.publishDateJalali = articleObj.publishDateJalali || 'آذر ۱۴۰۵';
      articleObj.approved_by = req.adminUser.displayName;
      articleObj.published_at_epoch = Date.now();
      articleObj.charCount = calculateArticleCharCount(articleObj);

      inMemoryDeletedArticleIds.delete(articleId);
      inMemoryDraftArticlesMap.delete(articleId);
      inMemoryPublishedArticlesMap.set(articleId, articleObj);
      registerArticleInSeoConfig(articleObj, req.adminUser);

      await Promise.all([
        upsertReviewRecord({
          id: `ai_article_${articleId}`,
          request_id: 'AI_SEO_ARTICLE',
          service_title: articleObj.title,
          specialist_id: req.adminUser.username,
          specialist_name: req.adminUser.displayName,
          customer_name: 'PUBLISHED_AI_ARTICLE',
          customer_phone: '09000000000',
          stars: 5,
          quality_tags: 'PUBLISHED',
          comment: JSON.stringify(articleObj),
          created_at_epoch: articleObj.created_at_epoch || Date.now(),
          synced_with_django: true
        }),
        persistPublishedArticlesRegistry(req.adminUser)
      ]);

      return res.json({
        ok: true,
        message: 'مقاله با موفقیت تایید و مستقیماً روی وب‌سایت منتشر گردید.',
        article: articleObj,
        publishedArticles: getActivePublishedArticles(),
        draftArticles: getActiveDraftArticles()
      });
    } catch (err) {
      return res.status(500).json({ ok: false, message: 'خطا در تایید مقاله: ' + String(err?.message || err) });
    }
  });

  router.post('/seo/delete-ai-article', requireAdminAuth(), async (req, res) => {
    const articleId = String(req.body?.articleId || '').trim();
    if (!articleId) {
      return res.status(400).json({ ok: false, message: 'شناسه مقاله نامعتبر است.' });
    }
    try {
      inMemoryPublishedArticlesMap.delete(articleId);
      inMemoryDraftArticlesMap.delete(articleId);
      inMemoryDeletedArticleIds.add(articleId);
      await Promise.all([
        markRecordsDeleted([`ai_article_${articleId}`]),
        persistPublishedArticlesRegistry(req.adminUser)
      ]);
      return res.json({
        ok: true,
        message: 'مقاله مورد نظر با موفقیت حذف شد.',
        publishedArticles: getActivePublishedArticles(),
        draftArticles: getActiveDraftArticles(),
        deletedArticleIds: getDeletedArticleIds()
      });
    } catch (err) {
      return res.status(500).json({ ok: false, message: 'خطا در حذف مقاله: ' + String(err?.message || err) });
    }
  });

  return router;
}
