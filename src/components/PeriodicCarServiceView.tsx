import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Gauge,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wrench,
} from 'lucide-react';
import { createServiceRequest, updateCustomerWallet } from '../services/tandisApi';
import {
  CAR_BRANDS_MODELS_CATALOG,
  CAR_PRODUCTION_YEARS,
  formatToman,
  toPersianDigits,
  toPurePersianText,
} from '../services/tandisDefaults';
import type { TandisCityInfo } from '../types/tandis';

export interface PeriodicCarServiceViewProps {
  cityInfo: TandisCityInfo;
  phone: string;
  customerName: string;
  walletBalance: number;
  basePriceToman?: number;
  onBack: () => void;
  onRequireLogin: () => void;
  onRequestShaparak: (
    amountToman: number,
    title: string,
    onSuccess: () => Promise<void>,
    paymentMeta?: Record<string, unknown>
  ) => void;
  onSubmitted: () => void;
  onToast: (msg: string) => void;
}

const PERIODIC_CONSUMABLES_CHECKLIST: Array<{
  id: string;
  title: string;
  subtitle: string;
  category: string;
}> = [
  {
    id: 'engine_oil_filter',
    title: 'تعویض روغن موتور و فیلتر روغن',
    subtitle: 'روغن موتور استاندارد + فیلتر روغن اصلی با بررسی سطح و نشتی',
    category: 'روغن و فیلترها',
  },
  {
    id: 'air_cabin_fuel_filters',
    title: 'تعویض فیلتر هوا، فیلتر کابین و صافی بنزین',
    subtitle: 'بهبود تنفس موتور، تهویه مطبوع کابین و سوخت‌رسانی تمیز',
    category: 'روغن و فیلترها',
  },
  {
    id: 'brake_pads',
    title: 'تعویض لنت ترمز جلو و لنت ترمز عقب',
    subtitle: 'بازدید دیسک چرخ، تعویض لنت‌های فرسوده و رگلاژ ترمز دستی',
    category: 'ترمز و ایمنی',
  },
  {
    id: 'gaskets_seals',
    title: 'تعویض واشر سرسیلندر، واشر درب سوپاپ و واشر منیفولد',
    subtitle: 'رفع روغن‌ریزی، آب‌رد کردن و آب‌بندی کامل موتور خودرو',
    category: 'موتور و واشرها',
  },
  {
    id: 'timing_alternator_belts',
    title: 'تعویض تسمه تایم، تسمه دینام و تسمه کولر (با بلبرینگ تایم)',
    subtitle: 'پیشگیری از بریدن تسمه و آسیب به سوپاپ‌ها و سرسیلندر',
    category: 'تسمه‌ها و موتور',
  },
  {
    id: 'spark_plugs_wires',
    title: 'تعویض شمع موتور، وایر شمع و کوئل احتراق',
    subtitle: 'افزایش شتاب خودرو، کاهش مصرف سوخت و رفع ریپ زدن موتور',
    category: 'برق و احتراق',
  },
  {
    id: 'gearbox_oil',
    title: 'تعویض روغن گیربکس (اتوماتیک / دستی) و واسکازین',
    subtitle: 'روان‌کاری دنده‌ها و محافظت از جعبه دنده در برابر سایش',
    category: 'گیربکس و انتقال قدرت',
  },
  {
    id: 'brake_hydraulic_fluid',
    title: 'تعویض روغن ترمز، روغن هیدرولیک فرمان و هواگیری ترمز',
    subtitle: 'نرم شدن فرمان و تضمین عملکرد ایمن پدال ترمز',
    category: 'ترمز و ایمنی',
  },
  {
    id: 'antifreeze_radiator',
    title: 'تعویض ضدیخ، آب رادیاتور، ترموستات و شستشوی مدار خنک‌کننده',
    subtitle: 'جلوگیری از جوش آوردن موتور در تابستان و یخ‌زدگی در زمستان',
    category: 'سیستم خنک‌کننده',
  },
  {
    id: 'battery_alternator',
    title: 'تست و تعویض باتری خودرو، دینام و استارت',
    subtitle: 'تست سلامت باتری و شارژ دینام با دستگاه دیجیتال در محل',
    category: 'برق و احتراق',
  },
  {
    id: 'clutch_kit',
    title: 'تعویض دیسک و صفحه کلاچ، سیم کلاچ و بلبرینگ کلاچ',
    subtitle: 'رفع سفتی پدال کلاچ و بهبود انتقال قدرت موتور به چرخ‌ها',
    category: 'گیربکس و انتقال قدرت',
  },
  {
    id: 'suspension_front',
    title: 'سرویس جلوبندی، طبق، سیبک، موج‌گیر، بوش و کمک‌فنرها',
    subtitle: 'رفع لاستیک‌سایی، لرزش فرمان و صداهای اضافی زیربندی',
    category: 'جلوبندی و تعلیق',
  },
  {
    id: 'oil_seals',
    title: 'تعویض کاسه‌نمدها (پلوس، میل‌لنگ، سوپاپ) و رفع نشتی روغن',
    subtitle: 'جلوگیری از کم کردن روغن موتور و گیربکس',
    category: 'موتور و واشرها',
  },
  {
    id: 'injector_throttle',
    title: 'شستشوی سوزن انژکتور، دریچه گاز و استپر موتور',
    subtitle: 'تنظیم دور موتور، رفع خاموش شدن ناگهانی و کاهش مصرف سوخت',
    category: 'سوخت‌رسانی',
  },
  {
    id: 'wiper_bulbs',
    title: 'تعویض تیغه برف‌پاک‌کن، پمپ آب‌پاش و لامپ‌های خودرو',
    subtitle: 'تأمین دید کامل راننده و روشنایی استاندارد چراغ‌های جلو و خطر',
    category: 'دید و روشنایی',
  },
  {
    id: 'ac_gas_service',
    title: 'شارژ گاز کولر، نشت‌یابی و سرویس کمپرسور تهویه',
    subtitle: 'خنک‌کنندگی مطبوع کابین و بررسی سلامت لوله‌ها و کندانسور',
    category: 'سیستم تهویه',
  },
];

const QUICK_MILEAGE_OPTIONS = [
  '۱۰,۰۰۰ کیلومتر',
  '۲۰,۰۰۰ کیلومتر',
  '۳۵,۰۰۰ کیلومتر',
  '۵۰,۰۰۰ کیلومتر',
  '۷۰,۰۰۰ کیلومتر',
  '۹۰,۰۰۰ کیلومتر',
  '۱۲۰,۰۰۰ کیلومتر',
  'بیش از ۱۵۰,۰۰۰ کیلومتر',
];

const QUICK_LAST_SERVICE_DATES = [
  '۱ ماه پیش',
  '۲ ماه پیش',
  '۳ ماه پیش',
  '۶ ماه پیش',
  '۹ ماه پیش',
  '۱ سال پیش',
  'بیش از ۱ سال پیش',
  'یادم نیست / اولین سرویس',
];

const QUICK_LAST_SERVICE_ITEMS = [
  'تعویض روغن موتور و فیلتر روغن',
  'تعویض روغن و تمام فیلترها (هوا، کابین، بنزین)',
  'تعویض لنت ترمز جلو و عقب',
  'تعویض تسمه تایم و تسمه دینام',
  'تعمیر واشر سرسیلندر / درب سوپاپ',
  'تعویض شمع و وایر و شستشوی انژکتور',
  'سرویس کامل دوره‌ای و جلوبندی',
  'اطلاعی ندارم / خودرو تازه خریداری شده',
];

export const PeriodicCarServiceView: React.FC<PeriodicCarServiceViewProps> = ({
  cityInfo,
  phone,
  customerName,
  walletBalance,
  basePriceToman = 480000,
  onBack,
  onRequireLogin,
  onRequestShaparak,
  onSubmitted,
  onToast,
}) => {
  const carBrandsList = useMemo(() => Object.keys(CAR_BRANDS_MODELS_CATALOG), []);

  // گام فعلی پرسش‌وپاسخ: ۱ تا ۵
  const [questionStep, setQuestionStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // سوال ۱: ماشینت چیه؟ (برند، مدل، سال ساخت، پلاک)
  const [carBrand, setCarBrand] = useState<string>(() => carBrandsList[0] || '');
  const availableModels = useMemo(
    () => (carBrand ? CAR_BRANDS_MODELS_CATALOG[carBrand] || [] : []),
    [carBrand]
  );
  const [carModelName, setCarModelName] = useState<string>(() => {
    const firstBrand = Object.keys(CAR_BRANDS_MODELS_CATALOG)[0] || '';
    const models = CAR_BRANDS_MODELS_CATALOG[firstBrand] || [];
    return models[0] || '';
  });
  const [carYear, setCarYear] = useState<string>('۱۴۰۲ (۲۰۲۳)');
  const [carPlate, setCarPlate] = useState<string>('');

  // سوال ۲: کیلومتر فعلی ماشینت چنده؟
  const [carMileage, setCarMileage] = useState<string>('۴۵,۰۰۰ کیلومتر');

  // سوال ۳: آخرین سرویس کی بوده و چی بوده؟
  const [lastServiceDate, setLastServiceDate] = useState<string>('۳ ماه پیش');
  const [lastServiceDescription, setLastServiceDescription] = useState<string>(
    'تعویض روغن موتور و فیلتر روغن'
  );

  // سوال ۴: چه سرویس‌ها و قطعات مصرفی می‌خوای؟ (چک‌باکس تمام مصرفی‌ها)
  const [selectedConsumables, setSelectedConsumables] = useState<string[]>([
    'تعویض روغن موتور و فیلتر روغن',
    'تعویض لنت ترمز جلو و لنت ترمز عقب',
  ]);
  const [extraNotes, setExtraNotes] = useState<string>('');

  // سوال ۵: زمان و نشانی اعزام متخصص و ثبت نهایی
  const [neighborhood, setNeighborhood] = useState<string>(cityInfo.neighborhoods[0] || '');
  const [address, setAddress] = useState<string>(cityInfo.defaultAddress);
  const [isUrgent, setIsUrgent] = useState<boolean>(true);
  const [scheduleSlot, setScheduleSlot] = useState<string>('فردا صبح (۰۹:۰۰ تا ۱۲:۰۰)');
  const [paymentMethod, setPaymentMethod] = useState<'ON_SITE' | 'WALLET' | 'SHAPARAK'>('ON_SITE');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const totalAmount = isUrgent ? Math.round(basePriceToman * 1.15) : basePriceToman;

  const toggleConsumable = (title: string) => {
    setSelectedConsumables((prev) =>
      prev.includes(title) ? prev.filter((item) => item !== title) : [...prev, title]
    );
  };

  const buildOrderPayload = () => {
    const timeTag = isUrgent ? '[اعزام فوری]' : `[نوبت: ${scheduleSlot}]`;
    const modelSummary = `${carBrand} - ${carModelName} | سال ${carYear} (${carMileage})`;
    const detailsLines: string[] = [
      `برند خودرو: ${carBrand}`,
      `مدل خودرو: ${carModelName}`,
      `سال ساخت: ${carYear}`,
    ];
    if (carPlate.trim()) {
      detailsLines.push(`پلاک خودرو: ${carPlate.trim()}`);
    }
    detailsLines.push(`کیلومتر فعلی خودرو: ${carMileage}`);
    detailsLines.push(`زمان آخرین سرویس: ${lastServiceDate}`);
    detailsLines.push(`اقلام آخرین سرویس: ${lastServiceDescription}`);
    detailsLines.push(
      `سرویس‌ها و قطعات مصرفی انتخاب‌شده: ${
        selectedConsumables.length > 0 ? selectedConsumables.join('، ') : 'سرویس دوره‌ای کامل'
      }`
    );
    if (extraNotes.trim()) {
      detailsLines.push(`توضیحات تکمیلی مشتری: ${extraNotes.trim()}`);
    }
    const fullIssueDescription = `${timeTag} ${detailsLines.join(' | ')}`.trim();
    return { modelSummary, fullIssueDescription };
  };

  const executeOrderCreation = async (isPaidOnline: boolean, newWallet?: number) => {
    const { modelSummary, fullIssueDescription } = buildOrderPayload();
    await createServiceRequest({
      customer_name: customerName || 'مشتری تندیس',
      customer_phone: phone,
      service_category_id: 'periodic-car-service',
      service_title: toPurePersianText('سرویس دوره‌ای خودرو و تعویض قطعات مصرفی'),
      car_model: modelSummary,
      car_plate: carPlate.trim(),
      issue_description: fullIssueDescription,
      neighborhood,
      home_address: address,
      city: cityInfo.name,
      customer_lat: cityInfo.lat,
      customer_lng: cityInfo.lng,
      price_toman: totalAmount,
      is_paid_online: isPaidOnline,
      ...(isPaidOnline ? { payment_reference_id: `تندیس-${String(Date.now()).slice(-6)}` } : {}),
      is_urgent: isUrgent,
    });

    if (typeof newWallet === 'number') {
      await updateCustomerWallet(phone, customerName || 'مشتری تندیس', newWallet);
    }

    onToast('درخواست سرویس دوره‌ای خودرو ثبت شد و به پنل همکار و مدیریت ارسال گردید.');
    onSubmitted();
  };

  const handleFinalSubmit = async () => {
    if (!phone) {
      onRequireLogin();
      return;
    }

    if (selectedConsumables.length === 0) {
      onToast('لطفاً حداقل یک سرویس یا قطعه مصرفی را انتخاب کنید.');
      setQuestionStep(4);
      return;
    }

    if (!address.trim() || address.trim().length < 5) {
      onToast('لطفاً نشانی دقیق محل خودرو را وارد کنید.');
      return;
    }

    if (paymentMethod === 'WALLET') {
      if (walletBalance < totalAmount) {
        onToast('موجودی کیف پول شما کافی نیست. لطفاً پرداخت در محل یا درگاه آنلاین را انتخاب کنید.');
        return;
      }
      setSubmitting(true);
      try {
        await executeOrderCreation(true, walletBalance - totalAmount);
      } catch (err: unknown) {
        onToast(err instanceof Error ? err.message : 'خطا در ثبت درخواست سرویس دوره‌ای');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (paymentMethod === 'SHAPARAK') {
      const { modelSummary, fullIssueDescription } = buildOrderPayload();
      onRequestShaparak(
        totalAmount,
        'پیش‌پرداخت سرویس دوره‌ای خودرو تندیس',
        async () => {
          await executeOrderCreation(true);
        },
        {
          kind: 'service',
          phone,
          customerName: customerName || 'مشتری تندیس',
          serviceCategoryId: 'periodic-car-service',
          serviceTitle: 'سرویس دوره‌ای خودرو و تعویض قطعات مصرفی',
          carModel: modelSummary,
          carPlate: carPlate.trim(),
          issueDescription: fullIssueDescription,
          neighborhood,
          address,
          city: cityInfo.name,
          lat: cityInfo.lat,
          lng: cityInfo.lng,
          isUrgent,
        }
      );
      return;
    }

    setSubmitting(true);
    try {
      await executeOrderCreation(false);
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'خطا در ثبت درخواست سرویس دوره‌ای');
    } finally {
      setSubmitting(false);
    }
  };

  const stepsMeta: Array<{ step: 1 | 2 | 3 | 4 | 5; label: string; question: string }> = [
    { step: 1, label: 'خودرو', question: 'ماشینت چیه و مدل و سال ساختش چنده؟' },
    { step: 2, label: 'کارکرد', question: 'کیلومتر فعلی ماشینت چنده؟' },
    { step: 3, label: 'سرویس قبلی', question: 'آخرین سرویس ماشینت کی بوده و چی عوض کردی؟' },
    { step: 4, label: 'مصرفی‌ها', question: 'الان چه سرویس‌ها و قطعات مصرفی برای ماشینت می‌خوای؟' },
    { step: 5, label: 'نشانی و ثبت', question: 'متخصص تندیس کجا و چه زمانی برای سرویس ماشینت بیاد؟' },
  ];

  const currentMeta = stepsMeta.find((s) => s.step === questionStep) || stepsMeta[0];

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-10">
      {/* نوار بالای صفحه مستقل سرویس دوره‌ای خودرو */}
      <div className="rounded-3xl bg-gradient-to-l from-[#0b5c60] via-[#0e6b70] to-[#0a8387] text-white p-5 sm:p-6 shadow-[0_14px_34px_rgba(11,92,96,0.22)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Car className="w-6 h-6 text-[#f2a900]" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-teal-100 bg-white/10 px-2.5 py-0.5 rounded-full">
                <Sparkles className="w-3.5 h-3.5 text-[#f2a900]" />
                <span>سامانه هوشمند سرویس دوره‌ای خودرو در محل</span>
              </div>
              <h1 className="text-lg sm:text-xl font-black mt-1">
                ثبت گام‌به‌گام سرویس دوره‌ای و تعویض مصرفی‌های خودرو
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2.5 text-xs font-black text-white transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>بازگشت به صفحه خدمات</span>
          </button>
        </div>

        {/* نوار پیشرفت سوالات */}
        <div className="mt-5 pt-4 border-t border-white/15">
          <div className="grid grid-cols-5 gap-2">
            {stepsMeta.map((item) => {
              const isDone = questionStep > item.step;
              const isCurrent = questionStep === item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setQuestionStep(item.step)}
                  className={`rounded-2xl p-2 sm:p-2.5 text-center transition-all cursor-pointer flex flex-col items-center gap-1 ${
                    isCurrent
                      ? 'bg-[#f2a900] text-[#12292c] font-black shadow-sm'
                      : isDone
                        ? 'bg-white/20 text-white font-bold hover:bg-white/30'
                        : 'bg-white/10 text-white/70 font-semibold hover:bg-white/15'
                  }`}
                >
                  <div className="text-[11px] sm:text-xs font-black flex items-center gap-1">
                    {isDone ? <Check className="w-3.5 h-3.5" /> : null}
                    <span>سوال {toPersianDigits(item.step)}</span>
                  </div>
                  <div className="text-[10px] truncate max-w-full">{item.label}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* باکس سوال فعلی */}
      <div className="rounded-3xl bg-white border border-[#dfecec] p-5 sm:p-7 shadow-[0_8px_28px_rgba(11,92,96,0.06)] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#eef4f5]">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#0a8387] bg-[#f0f9f9] px-3 py-1 rounded-xl border border-[#d5ebeb]">
              سوال {toPersianDigits(questionStep)} از {toPersianDigits(5)}
            </span>
            <h2 className="text-lg sm:text-2xl font-black text-[#12292c] pt-1">
              {currentMeta.question}
            </h2>
          </div>

          {/* خلاصه کوتاه انتخاب‌های قبلی */}
          {questionStep > 1 && (
            <div className="rounded-2xl bg-[#f4fafa] border border-[#dcecec] px-3.5 py-2 text-xs font-bold text-[#0b5c60] flex flex-wrap items-center gap-2">
              <Car className="w-4 h-4 text-[#0a8387]" />
              <span>
                {carBrand} - {carModelName} ({carYear})
              </span>
              {questionStep > 2 && <span>• {carMileage}</span>}
            </div>
          )}
        </div>

        {/* ==================== سوال ۱: ماشینت چیه؟ ==================== */}
        {questionStep === 1 && (
          <div className="space-y-6">
            <div className="space-y-2.5">
              <label className="block text-sm font-black text-[#12292c]">
                ۱. ابتدا برند یا شرکت سازنده ماشینت رو انتخاب کن:
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {carBrandsList.map((brand) => {
                  const active = carBrand === brand;
                  return (
                    <button
                      key={brand}
                      type="button"
                      onClick={() => {
                        setCarBrand(brand);
                        const models = CAR_BRANDS_MODELS_CATALOG[brand] || [];
                        setCarModelName(models[0] || '');
                      }}
                      className={`p-3 rounded-2xl border text-right text-xs font-black transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#0b5c60] text-white border-[#0b5c60] shadow-sm'
                          : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec] hover:border-[#0a8387]'
                      }`}
                    >
                      <span className="truncate">{brand}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-[#f2a900] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#eef4f5]">
              <label className="block text-sm font-black text-[#12292c]">
                ۲. مدل دقیق ماشینت چیه؟
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {availableModels.map((mdl) => {
                  const active = carModelName === mdl;
                  return (
                    <button
                      key={mdl}
                      type="button"
                      onClick={() => setCarModelName(mdl)}
                      className={`p-3 rounded-2xl border text-right text-xs font-bold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#0a8387]/12 text-[#0b5c60] border-[#0b5c60] font-black ring-2 ring-[#0b5c60]/15'
                          : 'bg-white text-[#334155] border-[#dcecec] hover:border-[#0a8387]'
                      }`}
                    >
                      <span className="truncate">{mdl}</span>
                      {active && <Check className="w-4 h-4 text-[#0b5c60] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#eef4f5]">
              <div className="space-y-1.5">
                <label className="block text-xs font-black text-[#12292c]">
                  ۳. تاریخ / سال ساخت خودرو:
                </label>
                <select
                  value={carYear}
                  onChange={(e) => setCarYear(e.target.value)}
                  className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] px-4 py-3 text-sm font-bold text-[#12292c] outline-none"
                >
                  {CAR_PRODUCTION_YEARS.map((yr) => (
                    <option key={yr} value={yr}>
                      سال {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-black text-[#12292c]">
                  ۴. شماره پلاک خودرو (اختیاری - جهت ثبت در پرونده سرویس):
                </label>
                <input
                  type="text"
                  value={carPlate}
                  onChange={(e) => setCarPlate(e.target.value)}
                  placeholder="مثال: ایران ۱۴ - ۳۴۵ ب ۷۸"
                  className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] px-4 py-3 text-sm font-bold text-[#12292c] outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* ==================== سوال ۲: کیلومتر فعلی ماشینت چنده؟ ==================== */}
        {questionStep === 2 && (
          <div className="space-y-5">
            <div className="space-y-2">
              <label className="block text-sm font-black text-[#12292c]">
                کارکرد (کیلومتر) فعلی خودرو را انتخاب کن یا دقیق بنویس:
              </label>
              <div className="relative">
                <Gauge className="w-5 h-5 text-[#0a8387] absolute right-4 top-3.5" />
                <input
                  type="text"
                  value={carMileage}
                  onChange={(e) => setCarMileage(e.target.value)}
                  placeholder="مثال: ۶۸,۰۰۰ کیلومتر"
                  className="w-full rounded-2xl border-2 border-[#0b5c60]/40 focus:border-[#0b5c60] bg-[#f8fbfb] pr-12 pl-4 py-3.5 text-base font-black text-[#12292c] outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold text-[#5f777b]">
                یا از گزینه‌های آماده کارکرد انتخاب کن:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {QUICK_MILEAGE_OPTIONS.map((km) => {
                  const active = carMileage === km;
                  return (
                    <button
                      key={km}
                      type="button"
                      onClick={() => setCarMileage(km)}
                      className={`p-3 rounded-2xl border text-xs font-black transition-all cursor-pointer ${
                        active
                          ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                          : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec] hover:border-[#0a8387]'
                      }`}
                    >
                      {km}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== سوال ۳: آخرین سرویس کی بوده و چی بوده؟ ==================== */}
        {questionStep === 3 && (
          <div className="space-y-6">
            <div className="space-y-2.5">
              <label className="block text-sm font-black text-[#12292c]">
                ۱. آخرین بار کی ماشینت رو سرویس کردی؟ (تاریخ یا بازه زمانی):
              </label>
              <div className="relative">
                <Calendar className="w-5 h-5 text-[#0a8387] absolute right-4 top-3.5" />
                <input
                  type="text"
                  value={lastServiceDate}
                  onChange={(e) => setLastServiceDate(e.target.value)}
                  placeholder="مثال: ۳ ماه پیش یا ۱۴۰۳/۰۶/۱۵ یا روی کارکرد ۴۰ هزار"
                  className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] pr-12 pl-4 py-3 text-sm font-black text-[#12292c] outline-none"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {QUICK_LAST_SERVICE_DATES.map((dt) => {
                  const active = lastServiceDate === dt;
                  return (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setLastServiceDate(dt)}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                          : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec] hover:border-[#0a8387]'
                      }`}
                    >
                      {dt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-[#eef4f5]">
              <label className="block text-sm font-black text-[#12292c]">
                ۲. توی آخرین سرویس چه کاری انجام دادی یا چه قطعه‌ای عوض شد؟
              </label>
              <div className="relative">
                <Wrench className="w-5 h-5 text-[#0a8387] absolute right-4 top-3.5" />
                <input
                  type="text"
                  value={lastServiceDescription}
                  onChange={(e) => setLastServiceDescription(e.target.value)}
                  placeholder="مثال: تعویض روغن موتور، فیلتر روغن و لنت جلو"
                  className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] pr-12 pl-4 py-3 text-sm font-black text-[#12292c] outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {QUICK_LAST_SERVICE_ITEMS.map((srv) => {
                  const active = lastServiceDescription === srv;
                  return (
                    <button
                      key={srv}
                      type="button"
                      onClick={() => setLastServiceDescription(srv)}
                      className={`p-2.5 rounded-xl border text-right text-xs font-bold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#0a8387]/12 text-[#0b5c60] border-[#0b5c60] font-black'
                          : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec] hover:border-[#0a8387]'
                      }`}
                    >
                      <span>{srv}</span>
                      {active && <Check className="w-4 h-4 text-[#0b5c60] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== سوال ۴: انتخاب مصرفی‌ها با چک‌باکس ==================== */}
        {questionStep === 4 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#f4fafa] border border-[#d6ebeb] rounded-2xl p-3.5">
              <div className="text-xs font-bold text-[#12292c]">
                هر تعداد سرویس یا قطعه مصرفی (لنت، واشر، روغن، فیلتر، تسمه و...) که نیاز داری تیک بزن:
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-xl bg-[#0b5c60] text-white px-3 py-1 text-xs font-black">
                  {toPersianDigits(selectedConsumables.length)} مورد انتخاب‌شده
                </span>
                {selectedConsumables.length < PERIODIC_CONSUMABLES_CHECKLIST.length ? (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedConsumables(PERIODIC_CONSUMABLES_CHECKLIST.map((i) => i.title))
                    }
                    className="text-xs font-black text-[#0a8387] hover:underline cursor-pointer"
                  >
                    انتخاب همه
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedConsumables([])}
                    className="text-xs font-black text-rose-600 hover:underline cursor-pointer"
                  >
                    پاک کردن همه
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PERIODIC_CONSUMABLES_CHECKLIST.map((item) => {
                const isChecked = selectedConsumables.includes(item.title);
                return (
                  <div
                    key={item.id}
                    onClick={() => toggleConsumable(item.title)}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer select-none flex items-start gap-3 ${
                      isChecked
                        ? 'bg-[#0b5c60]/10 border-[#0b5c60] shadow-2xs'
                        : 'bg-[#f8fbfb] border-[#dcecec] hover:border-[#0a8387]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      readOnly
                      className="mt-1 w-4 h-4 accent-[#0b5c60] rounded pointer-events-none shrink-0"
                    />
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs sm:text-sm font-black ${
                            isChecked ? 'text-[#0b5c60]' : 'text-[#12292c]'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white border border-[#dcecec] text-[#5f777b] shrink-0">
                          {item.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5f777b] leading-5">{item.subtitle}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-2">
              <label className="block text-xs font-black text-[#12292c]">
                توضیحات تکمیلی یا برند قطعه مصرفی دلخواه (اختیاری):
              </label>
              <textarea
                rows={2}
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="مثال: روغن موتور ۱۰W۴۰ بهران یا لنت سرامیکی همراه داشته باشید..."
                className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] p-3.5 text-xs font-bold text-[#12292c] outline-none"
              />
            </div>
          </div>
        )}

        {/* ==================== سوال ۵: نشانی، زمان اعزام و ثبت نهایی ==================== */}
        {questionStep === 5 && (
          <div className="space-y-6">
            {/* خلاصه کامل پاسخ‌های سوالات قبلی */}
            <div className="rounded-2xl bg-[#f4fafa] border border-[#cde6e6] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[#0b5c60]">
                  خلاصه شناسنامه سرویس دوره‌ای خودروی شما:
                </span>
                <button
                  type="button"
                  onClick={() => setQuestionStep(1)}
                  className="text-[11px] font-black text-[#0a8387] hover:underline cursor-pointer"
                >
                  ویرایش مشخصات خودرو
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl bg-white p-2.5 border border-[#e2efef]">
                  <span className="text-[#5f777b] block text-[11px]">خودرو و سال ساخت:</span>
                  <span className="font-black text-[#12292c]">
                    {carBrand} - {carModelName} ({carYear})
                  </span>
                </div>
                <div className="rounded-xl bg-white p-2.5 border border-[#e2efef]">
                  <span className="text-[#5f777b] block text-[11px]">کیلومتر فعلی خودرو:</span>
                  <span className="font-black text-[#12292c]">{carMileage}</span>
                </div>
                <div className="rounded-xl bg-white p-2.5 border border-[#e2efef]">
                  <span className="text-[#5f777b] block text-[11px]">آخرین سرویس انجام‌شده:</span>
                  <span className="font-black text-[#12292c]">
                    {lastServiceDate} ({lastServiceDescription})
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-white p-3 border border-[#e2efef] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#5f777b] font-bold">
                    سرویس‌ها و قطعات مصرفی انتخاب‌شده ({toPersianDigits(selectedConsumables.length)}{' '}
                    مورد):
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuestionStep(4)}
                    className="text-[11px] font-black text-[#0a8387] hover:underline cursor-pointer"
                  >
                    تغییر مصرفی‌ها
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedConsumables.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0b5c60]/10 text-[#0b5c60] px-2.5 py-1 text-[11px] font-black"
                    >
                      <Check className="w-3 h-3" />
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* نشانی و زمان اعزام */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-black text-[#12292c]">
                  محله اعزام متخصص در شهر {cityInfo.name}:
                </label>
                <select
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] px-4 py-3 text-sm font-bold text-[#12292c] outline-none"
                >
                  {cityInfo.neighborhoods.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-black text-[#12292c]">
                  زمان مراجعه مکانیک سیار تندیس:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsUrgent(true)}
                    className={`py-3 px-3 rounded-2xl border text-xs font-black cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                      isUrgent
                        ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                        : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec]'
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                    <span>اعزام فوری امروز</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsUrgent(false)}
                    className={`py-3 px-3 rounded-2xl border text-xs font-black cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                      !isUrgent
                        ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                        : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec]'
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span>رزرو نوبت دلخواه</span>
                  </button>
                </div>
              </div>
            </div>

            {!isUrgent && (
              <div className="space-y-1.5">
                <label className="block text-xs font-black text-[#12292c]">
                  انتخاب بازه زمانی حضور متخصص:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    'فردا صبح (۰۹:۰۰ تا ۱۲:۰۰)',
                    'فردا عصر (۱۶:۰۰ تا ۲۰:۰۰)',
                    'پس‌فردا صبح (۰۹:۰۰ تا ۱۲:۰۰)',
                  ].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setScheduleSlot(slot)}
                      className={`p-3 rounded-2xl border text-xs font-bold cursor-pointer ${
                        scheduleSlot === slot
                          ? 'bg-[#0a8387]/15 border-[#0b5c60] text-[#0b5c60] font-black'
                          : 'bg-[#f8fbfb] border-[#dcecec] text-[#12292c]'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-black text-[#12292c]">
                نشانی دقیق محل توقف خودرو (خیابان، کوچه، پلاک):
              </label>
              <div className="relative">
                <MapPin className="w-5 h-5 text-[#0a8387] absolute right-4 top-3.5" />
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="نشانی دقیق محل خودرو جهت اعزام واحد سرویس دوره‌ای..."
                  className="w-full rounded-2xl border border-[#cbd5e1] focus:border-[#0b5c60] bg-[#f8fbfb] pr-12 pl-4 py-3 text-sm font-bold text-[#12292c] outline-none"
                />
              </div>
            </div>

            {/* روش پرداخت */}
            <div className="space-y-2 pt-2 border-t border-[#eef4f5]">
              <label className="block text-xs font-black text-[#12292c]">
                شیوه تسویه هزینه سرویس دوره‌ای (اجرت پایه کارشناسی و اعزام:{' '}
                <span className="text-[#0b5c60]">{formatToman(totalAmount)}</span>):
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('ON_SITE')}
                  className={`p-3.5 rounded-2xl border text-right cursor-pointer transition-all flex items-center gap-2.5 ${
                    paymentMethod === 'ON_SITE'
                      ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                      : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec]'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <div>
                    <div className="text-xs font-black">پرداخت در محل پس از انجام سرویس</div>
                    <div className="text-[10px] opacity-80">پس از صدور فاکتور توسط متخصص همکار</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('WALLET')}
                  className={`p-3.5 rounded-2xl border text-right cursor-pointer transition-all flex items-center gap-2.5 ${
                    paymentMethod === 'WALLET'
                      ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                      : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec]'
                  }`}
                >
                  <Wallet className="w-5 h-5 shrink-0" />
                  <div>
                    <div className="text-xs font-black">کسر از کیف پول تندیس</div>
                    <div className="text-[10px] opacity-80">
                      موجودی: {formatToman(walletBalance)}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('SHAPARAK')}
                  className={`p-3.5 rounded-2xl border text-right cursor-pointer transition-all flex items-center gap-2.5 ${
                    paymentMethod === 'SHAPARAK'
                      ? 'bg-[#0b5c60] text-white border-[#0b5c60]'
                      : 'bg-[#f8fbfb] text-[#12292c] border-[#dcecec]'
                  }`}
                >
                  <CreditCard className="w-5 h-5 shrink-0" />
                  <div>
                    <div className="text-xs font-black">پرداخت آنلاین درگاه شاپرک</div>
                    <div className="text-[10px] opacity-80">کلیه کارت‌های عضو شبکه شتاب</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* دکمه‌های حرکت بین سوالات (قبلی / سوال بعدی / ثبت نهایی) */}
        <div className="pt-5 border-t border-[#eef4f5] flex items-center justify-between gap-3">
          {questionStep > 1 ? (
            <button
              type="button"
              onClick={() => setQuestionStep((prev) => Math.max(1, prev - 1) as 1 | 2 | 3 | 4 | 5)}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[#cbd5e1] hover:border-[#0b5c60] bg-white px-5 py-3 text-xs sm:text-sm font-black text-[#12292c] transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>سوال قبلی</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[#cbd5e1] hover:border-[#0b5c60] bg-white px-5 py-3 text-xs sm:text-sm font-black text-[#5f777b] transition-colors cursor-pointer"
            >
              <span>انصراف و بازگشت</span>
            </button>
          )}

          {questionStep < 5 ? (
            <button
              type="button"
              onClick={() => {
                if (questionStep === 4 && selectedConsumables.length === 0) {
                  onToast('لطفاً حداقل یک قطعه مصرفی یا سرویس مورد نیاز را تیک بزنید.');
                  return;
                }
                setQuestionStep((prev) => Math.min(5, prev + 1) as 1 | 2 | 3 | 4 | 5);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#0b5c60] hover:bg-[#0a8387] text-white px-6 py-3 text-xs sm:text-sm font-black shadow-[0_10px_24px_rgba(11,92,96,0.22)] transition-all cursor-pointer"
            >
              <span>تایید و سوال بعدی</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleFinalSubmit}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#f2a900] hover:bg-[#e09b00] text-[#12292c] px-7 py-3.5 text-xs sm:text-sm font-black shadow-[0_10px_24px_rgba(242,169,0,0.3)] transition-all cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>
                {submitting
                  ? 'در حال ثبت و ارسال به همکار و مدیریت...'
                  : 'ثبت نهایی درخواست سرویس دوره‌ای خودرو'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
