import React, { useState, useEffect } from 'react';
import { isClosedToday } from '../utils/galleryHours';
import { setAsideReason, type SetAsideReason } from '../utils/routeEligibility';
import { visitDate, trafficFor, chooseVisit, effectiveDay, visitQuery, visitDayLabel, visitHourLabel, VISIT_DAYS, VISIT_HOURS, type VisitChoice } from '../utils/visit';
import { RouteOptimizationResult, Gallery, CustomOrigin } from '../types/gallery';
import { useLocale } from '../i18n/LocaleContext';
import {
  toPersianDigits,
  TRAFFIC_MODELS,
  TrafficCondition,
  getGalleryDisplayName,
  formatGalleryAddress,
  TEHRAN_START_HUBS,
  formatDistanceFa,
  formatDurationFa
} from '../utils/persianUtils';
import {
  toLatinDigits,
  TEHRAN_START_HUBS_EN,
  formatDistanceEn,
  formatDurationEn,
  getGalleryDisplayNameEn,
  formatGalleryAddressEn,
  getExhibitionTitleEn,
  formatArtistNameEn,
  getNeighborhoodEn,
  normalizeOriginNameForLocale
} from '../utils/englishUtils';
import { ClayDropdown, DropdownOption } from './ClayDropdown';
import {
  buildGoogleMapsUrl,
  splitGoogleMapsRoute,
  isPhoneBrowser,
  GOOGLE_STOPS_PER_LINK,
  buildNeshanUrl,
  buildWazeUrl,
  exportToGpx
} from '../utils/routeOptimizer';
import { GoogleMapsIcon, WazeIcon, NeshanIcon } from './NavIcons';
import { track, trackExit } from '../utils/analytics';
import {
  Navigation,
  Car,
  Footprints,
  RotateCw,
  ExternalLink,
  Download,
  Share2,
  Trash2,
  MapPin,
  Clock,
  AlertTriangle,
  Check,
  Zap,
  Info,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Sparkles,
  Flag,
  Timer,
  ChevronDown,
  Home,
  Compass,
  Send
} from 'lucide-react';

const VISIT_OPTIONS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];

interface RouteSummaryPanelProps {
  visit: VisitChoice;
  /** The visitor picked a traffic setting by hand. */
  onTrafficPick: (traffic: TrafficCondition) => void;
  onVisitChange: (visit: VisitChoice, traffic: TrafficCondition) => void;
  routeResult: RouteOptimizationResult | null;
  selectedGalleries: Gallery[];
  setAsideGalleries?: { gallery: Gallery; reason: SetAsideReason }[];
  onRouteAnyway?: (galleryId: number) => void;
  isOptimizing: boolean;
  onRemoveGallery: (galleryId: number) => void;
  onClearAll: () => void;
  onRecalculate: (
    mode: 'driving' | 'walking',
    isRoundTrip: boolean,
    trafficCondition: TrafficCondition,
    origin?: CustomOrigin | null
  ) => void;
  onSelectGallery: (gallery: Gallery) => void;
  onSetStartGallery?: (galleryId: number) => void;
  onSetEndGallery?: (galleryId: number) => void;
  onMoveStop?: (fromIdx: number, toIdx: number) => void;
  onReverseRoute?: () => void;
  onResetAutoOrder?: () => void;
  startGalleryId?: number | null;
  endGalleryId?: number | null;
  originLocation: CustomOrigin | null;
  onChangeOrigin: (origin: CustomOrigin | null) => void;
  onRequestGps: () => void;
  isLocatingGps?: boolean;
  currentMode?: 'driving' | 'walking';
  onModeChange?: (mode: 'driving' | 'walking') => void;
  onShowToast?: (title: string, subtitle?: string, type?: 'success' | 'info' | 'warning' | 'error', duration?: number) => void;
}

export const RouteSummaryPanel: React.FC<RouteSummaryPanelProps> = ({
  visit,
  onVisitChange,
  onTrafficPick,
  routeResult,
  selectedGalleries,
  setAsideGalleries = [],
  onRouteAnyway,
  isOptimizing,
  onRemoveGallery,
  onClearAll,
  onRecalculate,
  onSelectGallery,
  onSetStartGallery,
  onSetEndGallery,
  onMoveStop,
  onReverseRoute,
  onResetAutoOrder,
  startGalleryId,
  endGalleryId,
  originLocation,
  onChangeOrigin,
  onRequestGps,
  isLocatingGps = false,
  currentMode,
  onModeChange,
  onShowToast
}) => {
  const { isEn, locale } = useLocale();
  const fmtNum = (v: number | string | null | undefined) => (isEn ? toLatinDigits(v) : toPersianDigits(v));
  const fmtDist = (km: number) => (isEn ? formatDistanceEn(km) : formatDistanceFa(km));
  const fmtDur = (min: number) => (isEn ? formatDurationEn(min) : formatDurationFa(min));
  const getGName = (g: Gallery) => (isEn ? getGalleryDisplayNameEn(g) : getGalleryDisplayName(g));
  const getGAddr = (g: Gallery) => (isEn ? formatGalleryAddressEn(g) : formatGalleryAddress(g.addressFa || g.address));
  const getGNeighborhood = (g: Gallery) =>
    isEn ? getNeighborhoodEn(g.neighborhood, g.neighborhoodFa) : (g.neighborhoodFa || g.cityFa || g.city);
  const getExTitle = (ex: NonNullable<Gallery['activeExhibition']>) => (isEn ? getExhibitionTitleEn(ex) : ex.title);
  const getExArtist = (ex: NonNullable<Gallery['activeExhibition']>) =>
    isEn ? formatArtistNameEn(ex.artist, ex.artistEn) : (ex.artist || '');
  const hubs = isEn ? TEHRAN_START_HUBS_EN : TEHRAN_START_HUBS;
  const reasonText: Record<SetAsideReason, string> = isEn
    ? { 'closed-today': effectiveDay(visit) ? 'Closed that day' : 'Closed today', 'not-yet-open': 'Exhibition has not opened yet', 'show-ended': 'Exhibition has ended', 'no-show': 'No exhibition listed' }
    : { 'closed-today': effectiveDay(visit) ? 'آن روز تعطیل است' : 'امروز تعطیل است', 'not-yet-open': 'نمایشگاه هنوز باز نشده', 'show-ended': 'نمایشگاه پایان‌یافته', 'no-show': 'نمایشگاهی ثبت نشده' };
  const routeSelected = selectedGalleries.filter((g) => !setAsideGalleries.some((a) => a.gallery.id === g.id));
  const getOriginDisplayName = (orig?: { name: string; lat: number; lng: number; type?: string } | null) =>
    normalizeOriginNameForLocale(orig, isEn);

  const [internalMode, setInternalMode] = useState<'driving' | 'walking'>(
    currentMode || routeResult?.mode || 'driving'
  );
  const activeMode = currentMode || internalMode;
  const mode = activeMode;

  useEffect(() => {
    if (currentMode && currentMode !== internalMode) {
      setInternalMode(currentMode);
    }
  }, [currentMode]);

  useEffect(() => {
    if (routeResult?.mode && routeResult.mode !== internalMode) {
      setInternalMode(routeResult.mode);
    }
  }, [routeResult?.mode]);
  // A tour or a new visit time can set the traffic from outside the panel.
  useEffect(() => {
    if (routeResult?.trafficCondition) setTrafficCondition(routeResult.trafficCondition);
  }, [routeResult?.trafficCondition]);

  const [isRoundTrip, setIsRoundTrip] = useState<boolean>(routeResult?.isRoundTrip ?? false);
  const [trafficCondition, setTrafficCondition] = useState<TrafficCondition>(
    routeResult?.trafficCondition || 'peak'
  );
  const [copied, setCopied] = useState(false);
  const [visitDurationMin, setVisitDurationMin] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('gallery_visit_duration_min');
      return saved ? parseInt(saved, 10) : 15;
    } catch {
      return 15;
    }
  });

  const handleVisitDurationChange = (val: number) => {
    setVisitDurationMin(val);
    try {
      localStorage.setItem('gallery_visit_duration_min', val.toString());
    } catch {}
    onRecalculate(activeMode, isRoundTrip, trafficCondition);
  };

  const handleModeChange = (newMode: 'driving' | 'walking') => {
    setInternalMode(newMode);
    if (onModeChange) {
      onModeChange(newMode);
    } else {
      onRecalculate(newMode, isRoundTrip, trafficCondition);
    }
  };

  const handleRoundTripToggle = () => {
    const nextVal = !isRoundTrip;
    setIsRoundTrip(nextVal);
    onRecalculate(activeMode, nextVal, trafficCondition);
  };

  const handleTrafficChange = (cond: TrafficCondition) => {
    setTrafficCondition(cond);
    onTrafficPick(cond);
    onRecalculate(activeMode, isRoundTrip, cond);
  };

  const handleVisitChange = (next: VisitChoice) => {
    // Picking the same time again keeps a traffic setting chosen by hand.
    if (effectiveDay(next) === effectiveDay(visit) && next.hour === visit.hour) return;
    const cond = trafficFor(next);
    setTrafficCondition(cond);
    onVisitChange(next, cond);
  };

  const handleDownloadGpx = () => {
    if (!routeResult) return;
    const gpxContent = exportToGpx(
      isEn ? 'Optimized Tehran Gallery Tour' : 'تور بهینه گالری‌های هنری',
      routeResult.orderedGalleries,
      routeResult.geometryCoords,
      routeResult.originPoint,
      locale
    );
    const blob = new Blob([gpxContent], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `art_tour_tehran_${Date.now()}.gpx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onShowToast?.(
      isEn ? 'GPX Route File Downloaded' : 'فایل مسیر (GPX) دانلود شد',
      isEn
        ? 'Your tour route file has been saved for navigation apps and GPS devices.'
        : 'فایل مسیر گشت ذخیره شد و آماده استفاده در برنامه‌های ناوبری و GPS است.',
      'info',
      3500
    );
  };

  const handleCopySummary = async () => {
    if (!routeResult) return;
    const routeLink = await getRouteLink();
    const originName = getOriginDisplayName(routeResult.originPoint);
    const originText = originName
      ? (isEn ? `Origin: ${originName}\n\n` : `مبدأ حرکت: ${originName}\n\n`)
      : '';
    const summary = routeResult.orderedGalleries
      .map(
        (g, i) =>
          isEn
            ? `Stop ${i + 1}: ${getGName(g)} - ${getGAddr(g)} (${getGNeighborhood(g)})`
            : `توقف ${toPersianDigits(i + 1)}: ${getGalleryDisplayName(g)} - ${formatGalleryAddress(g.addressFa || g.address)} (${g.neighborhoodFa || g.cityFa || g.city})`
      )
      .join('\n\n');

    // The text is opened on phones, where one link holds only 4 stops.
    const phoneParts = googleParts(GOOGLE_STOPS_PER_LINK.phone);
    const mapsLines = phoneParts
      .map((part) =>
        phoneParts.length === 1
          ? `${isEn ? 'Google Maps link' : 'لینک مستقیم گوگل مپس'}: ${part.url}`
          : `${isEn ? 'Google Maps' : 'گوگل مپس'} (${partRange(part)}): ${part.url}`
      )
      .join('\n');

    const textToCopy = isEn
      ? `Art Gasht Gallery Tour Itinerary (${routeResult.orderedGalleries.length} Galleries)\n${originText}Total distance: ${formatDistanceEn(routeResult.totalDistanceKm)}, travel time approx. ${routeResult.totalDurationMin} min\n\n${summary}\n\nOpen this route in Art Gasht: ${routeLink}\n${mapsLines}`
      : `برنامه بازدید و تور بهینه گالری‌های هنری (${toPersianDigits(routeResult.orderedGalleries.length)} گالری)\n${originText}مسافت کل: ${formatDistanceFa(routeResult.totalDistanceKm)}، زمان جابه‌جایی حدود ${toPersianDigits(routeResult.totalDurationMin)} دقیقه\n\n${summary}\n\nهمین گشت در آرت‌گشت: ${routeLink}\n${mapsLines}`;

    await navigator.clipboard.writeText(textToCopy).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    onShowToast?.(
      isEn ? 'Tour Itinerary Copied' : 'متن برنامه بازدید کپی شد',
      isEn
        ? 'Full stop list and direct Google Maps link copied to clipboard.'
        : 'اطلاعات کامل گشت و لینک مستقیم در حافظه کپی شد و آماده اشتراک‌گذاری است.',
      'info',
      3500
    );
  };

  // «ارسال مسیر برای همراه»: a link that opens this same route (?g=ids) for a friend.
  // No ref= here on purpose: ref is reserved for ambassador codes.
  // Short link to this exact route (artgasht.com/s/<code>); falls back to the long ?g= link.
  const getRouteLink = async (): Promise<string> => {
    if (!routeResult) return '';
    const ids = routeResult.orderedGalleries.map((g) => g.id).join(',');
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://artgasht.com';
    // Stops the sender put back: the friend's route takes them too.
    const any = routeResult.orderedGalleries.filter((g) => setAsideReason(g, visitDate(visit))).map((g) => g.id).join(',');
    const query = `g=${ids}${any ? `&any=${any}` : ''}${visitQuery(visit)}&mode=${mode === 'walking' ? 'walk' : 'drive'}&utm_source=invite&utm_medium=share&utm_campaign=intro`;
    let url = `${origin}/${isEn ? 'en' : ''}?${query}`;
    try {
      const ctl = new AbortController();
      const timer = window.setTimeout(() => ctl.abort(), 3000);
      const r = await fetch('/api/short', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, en: isEn }),
        signal: ctl.signal
      });
      window.clearTimeout(timer);
      if (r.ok) {
        const d = await r.json();
        if (d?.code) url = `${origin}/s/${d.code}`;
      }
    } catch {
      // keep the long link
    }
    return url;
  };

  const [shared, setShared] = useState(false);
  const handleShareRoute = async () => {
    if (!routeResult) return;
    const url = await getRouteLink();
    const n = routeResult.orderedGalleries.length;
    const stops = routeResult.orderedGalleries
      .map((g, i) =>
        isEn
          ? `${i + 1}. ${getGName(g)} - ${getGNeighborhood(g)}`
          : `${toPersianDigits(i + 1)}. ${getGalleryDisplayName(g)} - ${g.neighborhoodFa || g.cityFa || g.city}`
      )
      .join('\n');
    const text = isEn
      ? `Gallery tour with Art Gasht (${n} galleries):\n${stops}`
      : `گالری‌گردی با آرت‌گشت (${toPersianDigits(n)} گالری):\n${stops}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: isEn ? 'Art Gasht route' : 'مسیر آرت‌گشت', text, url });
        track('route_shared', { method: 'web_share', stops_count: n });
        return;
      }
    } catch (e) {
      // User closed the share sheet: nothing to do.
      if ((e as Error)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setShared(true);
      setTimeout(() => setShared(false), 2500);
      track('route_shared', { method: 'copy', stops_count: n });
      onShowToast?.(
        isEn ? 'Route link copied' : 'لینک مسیر کپی شد',
        isEn ? 'Send it to your friend; it opens this same route.' : 'برای همراهت بفرست؛ همین مسیر برایش باز می‌شود.',
        'info',
        3500
      );
    } catch {
      onShowToast?.(
        isEn ? 'Could not copy' : 'کپی نشد',
        url,
        'info',
        6000
      );
    }
  };

  const googleParts = (perLink: number) => routeResult
    ? splitGoogleMapsRoute(routeResult.orderedGalleries, routeResult.originPoint, mode, Boolean(routeResult.isRoundTrip), perLink)
    : [];
  const mapsParts = googleParts(isPhoneBrowser() ? GOOGLE_STOPS_PER_LINK.phone : GOOGLE_STOPS_PER_LINK.desktop);
  const partRange = (part: { first: number; last: number }) =>
    part.first > part.last
      ? (isEn ? 'Back to start' : 'برگشت به مبدأ')
      : part.first === part.last
        ? (isEn ? `Stop ${part.first}` : `گالری ${toPersianDigits(part.first)}`)
        : isEn ? `Stops ${part.first}–${part.last}` : `گالری ${toPersianDigits(part.first)} تا ${toPersianDigits(part.last)}`;

  const originDropdownOptions: DropdownOption[] = [
    { value: 'gps', label: isEn ? 'My Current Location (GPS)' : 'موقعیت فعلی من (GPS)' },
    { value: 'none', label: isEn ? 'Start from First Gallery' : 'از اولین گالری مسیر' },
    ...hubs.map((hub) => ({
      value: hub.id,
      label: isEn ? `Area: ${hub.label}` : `محله: ${hub.label}`
    }))
  ];

  let currentOriginValue = 'gps';
  if (originLocation) {
    if (originLocation.type === 'gps') {
      currentOriginValue = 'gps';
    } else if (originLocation.type === 'hub') {
      const matched = hubs.find(
        (h) => h.label === originLocation.name || (Math.abs(h.lat - originLocation.lat) < 0.002 && Math.abs(h.lng - originLocation.lng) < 0.002)
      );
      currentOriginValue = matched ? matched.id : 'saadat_abad';
    }
  } else {
    try {
      if (localStorage.getItem('artgasht_origin_disabled') === 'true') {
        currentOriginValue = 'none';
      }
    } catch {}
  }

  const handleOriginChange = (val: string) => {
    if (val === 'gps') {
      onRequestGps();
    } else if (val === 'none') {
      onChangeOrigin(null);
    } else {
      const hub = hubs.find((h) => h.id === val);
      if (hub) {
        onChangeOrigin({
          type: 'hub',
          name: hub.label,
          lat: hub.lat,
          lng: hub.lng
        });
      }
    }
  };

  // Calculate Average Times as the main large metrics (Based on user-selected visit duration per gallery)
  const dwellTimeMin = (routeResult?.orderedGalleries.length || 0) * visitDurationMin;
  // اگر برنامه‌ی زمانی هست، «کل گشت» همان فاصله‌ی حرکت تا پایان است تا با کاشی‌های حرکت/پایان یکی باشد
  const hhmm = (t?: string) => {
    const m = t && /^(\d{1,2}):(\d{2})$/.exec(t.trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const schedStart = hhmm(routeResult?.tspTwSolution?.routeStartFormatted);
  const schedEnd = hhmm(routeResult?.tspTwSolution?.routeEndFormatted);
  const avgTotalTourTimeMin =
    schedStart !== null && schedEnd !== null && schedEnd > schedStart
      ? schedEnd - schedStart
      : (routeResult?.totalDurationMin || 0) + dwellTimeMin;
  const avgHours = Math.floor(avgTotalTourTimeMin / 60);
  const avgMins = avgTotalTourTimeMin % 60;

  // Extreme condition calculation (traffic surge during rush hours)
  const trafficDelayMin = Math.max(
    0,
    (routeResult?.totalDurationWithTrafficMin || 0) - (routeResult?.totalDurationMin || 0)
  );

  return (
    <div className="clay-card flex flex-col h-full bg-white/95 dark:bg-[#181d27] overflow-hidden border border-[#E1E1E1] dark:border-stone-800 shadow-sm font-sans">
      {/* Header Bar */}
      <div className="p-4 border-b border-[#E1E1E1] dark:border-stone-800 bg-[#f7f9fc] dark:bg-[#141822]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#1d2d4c] dark:text-white truncate">
              {isEn ? 'Route Planner' : 'برنامه سفر و مسیر بهینه'}
            </h2>
            <p className="text-xs text-[#3D5B99] dark:text-[#A3C2E4] mt-0.5 font-medium whitespace-nowrap">
              {isEn
                ? `${selectedGalleries.length} ${selectedGalleries.length === 1 ? 'gallery' : 'galleries'} in your itinerary`
                : `${toPersianDigits(selectedGalleries.length)} گالری در برنامه بازدید شما`}
            </p>
          </div>

          {selectedGalleries.length > 0 && (
            <button
              onClick={onClearAll}
              className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 transition-colors flex items-center gap-1 font-bold whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Clear All' : 'پاک کردن همه'}</span>
            </button>
          )}
        </div>

        {/* Travel Mode, Route Type & Smart Traffic Controls (Spacious, Mobile-First Architecture) */}
        {selectedGalleries.length >= 1 && (
          <div className="mt-4 space-y-3">
            {/* Origin / Starting Location Selector Card */}
            <div className="clay-card p-3 bg-[#f0f3f8] dark:bg-stone-900/90 rounded-2xl border border-[#E1E1E1]/80 dark:border-stone-800 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between px-1 gap-2">
                <span className="text-sm font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5 whitespace-nowrap">
                  <Navigation className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{isEn ? 'Starting Point' : 'مبدأ حرکت'}</span>
                </span>
                {isLocatingGps ? (
                  <span className="text-xs font-bold text-stone-500 dark:text-stone-400 whitespace-nowrap">
                    {isEn ? 'Locating GPS…' : 'در حال گرفتن موقعیت…'}
                  </span>
                ) : originLocation?.type === 'gps' && (
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span>{isEn ? 'Live GPS' : 'موقعیت زنده GPS'}</span>
                  </span>
                )}
                {originLocation?.type === 'hub' && (
                  <span className="text-xs font-bold text-[#1856C7] dark:text-[#93c5fd] whitespace-nowrap">
                    {isEn ? 'Selected District' : 'محله انتخابی'}
                  </span>
                )}
              </div>

              {/* یک کنترل برای مبدأ: GPS، شروع از اولین گالری یا یکی از محله‌ها (قبلاً دکمه‌ی GPS + منو + ردیف «حذف مبدأ» تکراری بودند) */}
              <ClayDropdown
                value={currentOriginValue}
                onChange={handleOriginChange}
                options={originDropdownOptions}
                prefix={
                  currentOriginValue === 'gps'
                    ? <Navigation className={`w-3.5 h-3.5 text-emerald-600 ${isLocatingGps ? 'animate-spin' : ''}`} />
                    : <MapPin className="w-3.5 h-3.5 text-[#3D5B99]" />
                }
                className="w-full text-xs"
                buttonClassName="w-full"
                size="sm"
              />
            </div>
            {/* روز و ساعت بازدید: باز/بسته و افتتاح‌شدن برای همان روز حساب می‌شود */}
            <div className="clay-card p-3 bg-[#f0f3f8] dark:bg-stone-900/90 rounded-2xl border border-[#E1E1E1]/80 dark:border-stone-800 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between px-1 gap-2">
                <span className="text-sm font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5 whitespace-nowrap">
                  <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{isEn ? 'When' : 'زمان بازدید'}</span>
                </span>
              </div>
              <ClayDropdown
                value={String(effectiveDay(visit))}
                onChange={(value) => handleVisitChange(chooseVisit(Number(value), visit.hour))}
                options={Array.from({ length: VISIT_DAYS }, (_, day) => ({ value: String(day), label: visitDayLabel(day, isEn) }))}
                className="w-full text-xs"
                buttonClassName="w-full"
                size="sm"
              />
              <ClayDropdown
                value={visit.hour === null ? '' : String(visit.hour)}
                onChange={(value) => handleVisitChange(chooseVisit(effectiveDay(visit), value ? Number(value) : null))}
                options={[null, ...VISIT_HOURS].map((hour) => ({ value: hour === null ? '' : String(hour), label: visitHourLabel(hour, effectiveDay(visit), isEn) }))}
                className="w-full text-xs"
                buttonClassName="w-full"
                size="sm"
              />
            </div>
            {/* Row 1: Mode Switch & Route Pattern (Two spacious, balanced Segmented Controls) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Mode: Driving vs Walking */}
              <div className="clay-card clay-track p-1.5 bg-[#f0f3f8] dark:bg-stone-900/90 flex items-center border border-[#E1E1E1]/80 dark:border-stone-800 shadow-xs">
                <button
                  type="button"
                  onClick={() => handleModeChange('driving')}
                  className={`flex-1 py-2 sm:py-2.5 ${isEn ? 'px-2 text-xs sm:text-sm gap-1.5' : 'px-3 text-sm gap-2'} rounded-full font-bold transition-all flex items-center justify-center whitespace-nowrap ${
                    activeMode === 'driving'
                      ? 'clay-button clay-base text-[#1d2d4c] dark:text-white shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                  }`}
                >
                  <Car className="w-4 h-4 text-[#3D5B99] shrink-0" />
                  <span>{isEn ? 'Drive' : 'با خودرو'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('walking')}
                  className={`flex-1 py-2 sm:py-2.5 ${isEn ? 'px-2 text-xs sm:text-sm gap-1.5' : 'px-3 text-sm gap-2'} rounded-full font-bold transition-all flex items-center justify-center whitespace-nowrap ${
                    activeMode === 'walking'
                      ? 'clay-button clay-base text-[#1d2d4c] dark:text-white shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                  }`}
                >
                  <Footprints className="w-4 h-4 text-[#F76B1C] shrink-0" />
                  <span>{isEn ? 'Walk' : 'پیاده‌روی'}</span>
                </button>
              </div>

              {/* Pattern: One-Way vs Loop */}
              <div className="clay-card clay-track p-1.5 bg-[#f0f3f8] dark:bg-stone-900/90 flex items-center border border-[#E1E1E1]/80 dark:border-stone-800 shadow-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (isRoundTrip) {
                      setIsRoundTrip(false);
                      onRecalculate(mode, false, trafficCondition);
                    }
                  }}
                  className={`flex-1 py-2 sm:py-2.5 ${isEn ? 'px-2 text-xs sm:text-sm gap-1' : 'px-3 text-sm gap-1.5'} rounded-full font-bold transition-all flex items-center justify-center whitespace-nowrap ${
                    !isRoundTrip
                      ? 'clay-button clay-base text-[#1d2d4c] dark:text-white shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                  }`}
                >
                  <span>{isEn ? 'One-Way' : 'تک‌مسیره'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isRoundTrip) {
                      setIsRoundTrip(true);
                      onRecalculate(mode, true, trafficCondition);
                    }
                  }}
                  title={isEn ? 'Round-trip loop returning to start' : undefined}
                  className={`flex-1 py-2 sm:py-2.5 ${isEn ? 'px-2 text-xs sm:text-sm gap-1' : 'px-3 text-sm gap-1.5'} rounded-full font-bold transition-all flex items-center justify-center whitespace-nowrap ${
                    isRoundTrip
                      ? 'clay-button clay-darkblue text-white shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Loop' : 'رفت‌وبرگشت'}</span>
                </button>
              </div>
            </div>

            {/* Row 2: Traffic Scenario Selector (Generous Full-Width Card with Breathing Room) */}
            {mode === 'driving' && (
              <div className="clay-card p-3 sm:p-3.5 bg-[#f0f3f8] dark:bg-stone-900/90 rounded-2xl border border-[#E1E1E1]/80 dark:border-stone-800 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between px-1 mb-0.5 gap-2">
                  <span className="text-sm font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5 whitespace-nowrap">
                    <Clock className="w-4 h-4 text-[#F76B1C] shrink-0" />
                    <span>{isEn ? 'Tehran Traffic Time:' : 'ساعت حرکت در ترافیک تهران:'}</span>
                  </span>
                  <span className="text-xs font-medium text-stone-400 hidden xs:inline whitespace-nowrap">
                    {isEn ? 'Smart ETA' : 'تخمین هوشمند'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleTrafficChange('normal')}
                    className={`py-2 px-2 rounded-full text-center font-bold text-sm transition-all flex flex-col items-center justify-center min-h-[44px] ${
                      trafficCondition === 'normal'
                        ? 'clay-button clay-base text-[#F76B1C] shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 hover:bg-white/60'
                    }`}
                  >
                    <span className="whitespace-nowrap">{isEn ? 'Normal' : 'عادی'}</span>
                    <span className="text-xs font-normal opacity-70 whitespace-nowrap">
                      {isEn ? '(Smooth)' : '(روان)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrafficChange('peak')}
                    className={`py-2 px-2 rounded-full text-center font-bold text-sm transition-all flex flex-col items-center justify-center min-h-[44px] ${
                      trafficCondition === 'peak'
                        ? 'clay-button clay-base text-[#F76B1C] shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 hover:bg-white/60'
                    }`}
                  >
                    <span className="whitespace-nowrap">{isEn ? 'Evening' : 'عصر'}</span>
                    <span className="text-xs font-normal opacity-70 whitespace-nowrap">
                      {isEn ? '(Rush)' : '(شلوغ)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrafficChange('weekend')}
                    className={`py-2 px-2 rounded-full text-center font-bold text-sm transition-all flex flex-col items-center justify-center min-h-[44px] ${
                      trafficCondition === 'weekend'
                        ? 'clay-button clay-base text-[#F76B1C] shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 hover:bg-white/60'
                    }`}
                  >
                    <span className="whitespace-nowrap">{isEn ? 'Friday' : 'جمعه'}</span>
                    <span className="text-xs font-normal opacity-70 whitespace-nowrap">
                      {isEn ? '(Holiday)' : '(تعطیلات)'}
                    </span>
                  </button>
                </div>
              </div>
            )}
            {/* Row 3: Gallery Visit Duration Dropdown: 5 to 60 min (Default: 15 min) */}
            <div className="clay-card p-2 sm:p-2.5 bg-[#f0f3f8] dark:bg-stone-900/90 rounded-2xl border border-[#E1E1E1]/80 dark:border-stone-800 flex items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300 font-bold text-sm ps-1 whitespace-nowrap">
                <Timer className="w-4 h-4 text-[#3D5B99] shrink-0" />
                <span>{isEn ? 'Visit per Gallery' : 'بازدید هر گالری'}</span>
              </div>
              <ClayDropdown
                value={String(visitDurationMin)}
                onChange={(val) => handleVisitDurationChange(Number(val))}
                options={VISIT_OPTIONS.map((m) => ({
                  value: String(m),
                  label: isEn ? `${m} min` : `${toPersianDigits(m)} دقیقه`,
                  badge: isEn
                    ? (m === 15 ? 'Default' : m === 60 ? '1 hr' : undefined)
                    : (m === 15 ? 'پیش‌فرض' : m === 60 ? '۱ ساعت' : undefined),
                }))}
                size="sm"
                align="end"
              />
            </div>
          </div>
        )}
      </div>

      {/* TRIP STATS & INSIGHTS CARD: Harmonious, balanced, and clean */}
      {routeResult && (
        <div className="p-3 sm:p-3.5 bg-[#f7f9fc] dark:bg-[#131722] border-b border-[#E1E1E1] dark:border-stone-800 space-y-2.5">
          {/* خلاصه‌ی گشت: یک کارت با چهار کاشی هم‌شکل (همان زبان کارت‌های گالری) + یادداشت‌ها با آیکون، بدون جعبه‌های رنگی جدا */}
          {(() => {
            const sol = routeResult.tspTwSolution;
            const note = 'flex items-start gap-2 text-sm leading-relaxed text-stone-600 dark:text-stone-300';
            const notes: React.ReactNode[] = [];
            if (sol && (sol.departureDelayMinutes ?? 0) > 0) {
              notes.push(
                <div key="delay" className={note}>
                  <Clock className="w-4 h-4 mt-0.5 shrink-0 text-[#3D5B99] dark:text-[#A3C2E4]" aria-hidden="true" />
                  <span>
                    {isEn
                      ? 'Galleries are not open yet; departure time is adjusted so you arrive as doors open.'
                      : 'گالری‌ها هنوز باز نیستند؛ ساعت حرکت طوری تنظیم شده که سر ساعت باز شدن برسی.'}
                  </span>
                </div>
              );
            }
            if (routeResult.trafficZoneWarningsCount > 0) {
              notes.push(
                <div key="zone" className={note}>
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-[#F76B1C]" aria-hidden="true" />
                  <span>
                    {isEn
                      ? `${routeResult.trafficZoneWarningsCount} ${routeResult.trafficZoneWarningsCount === 1 ? 'gallery is' : 'galleries are'} inside Tehran Traffic Control Zone.`
                      : `${toPersianDigits(routeResult.trafficZoneWarningsCount)} گالری در محدوده‌ی طرح ترافیک است.`}
                  </span>
                </div>
              );
            }
            if (trafficCondition === 'peak' && trafficDelayMin > 0) {
              notes.push(
                <div key="peak" className={note}>
                  <Car className="w-4 h-4 mt-0.5 shrink-0 text-[#3D5B99] dark:text-[#A3C2E4]" aria-hidden="true" />
                  <span>
                    {isEn
                      ? `Evening congestion adds ~${trafficDelayMin} min to driving time.`
                      : `ترافیک عصر حدود ${toPersianDigits(trafficDelayMin)} دقیقه به رانندگی اضافه می‌کند.`}
                  </span>
                </div>
              );
            }
            if (sol?.suggestedEarlierStartMinutes) {
              notes.push(
                <div key="earlier" className={note}>
                  <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-[#F76B1C]" aria-hidden="true" />
                  <span>
                    {isEn
                      ? `Leave ${sol.suggestedEarlierStartMinutes} min earlier to reach every gallery before closing.`
                      : `اگر ${toPersianDigits(sol.suggestedEarlierStartMinutes)} دقیقه زودتر راه بیفتی، به همه‌ی گالری‌ها پیش از تعطیلی می‌رسی.`}
                  </span>
                </div>
              );
            }
            if (sol && sol.droppedStops.length > 0) {
              notes.push(
                <div key="dropped" className={note}>
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <span className="font-bold text-rose-700 dark:text-rose-300">
                      {isEn
                        ? `Cannot reach ${sol.droppedStops.length} ${sol.droppedStops.length === 1 ? 'gallery' : 'galleries'} before closing:`
                        : `به ${toPersianDigits(sol.droppedStops.length)} گالری پیش از تعطیلی نمی‌رسی:`}
                    </span>
                    {sol.droppedStops.map((d, i) => {
                      const matchedGallery = selectedGalleries.find(
                        (g) => g.nameFa === d.name || g.name === d.name || getGalleryDisplayName(g) === d.name
                      );
                      const stopTitle = matchedGallery
                        ? getGName(matchedGallery)
                        : d.name || (isEn ? `Stop ${d.nodeIndex + 1}` : `ایستگاه ${toPersianDigits(d.nodeIndex + 1)}`);
                      return (
                        <div key={i}>
                          {isEn
                            ? `${stopTitle}: closes ${toLatinDigits(d.closingTimeFormatted)}, earliest arrival ~${toLatinDigits(d.earliestPossibleArrivalFormatted)}`
                            : `${stopTitle}: تعطیلی ${toPersianDigits(d.closingTimeFormatted)}، رسیدن حدود ${toPersianDigits(d.earliestPossibleArrivalFormatted)}`}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }
            // همان الگوی ردیف «بازدید هر گالری»: کارت رسی خاکستری، برچسب با آیکون شروع، مقدار در پایان
            const row = 'flex items-center justify-between gap-2 py-2.5';
            const rowLabel = 'flex items-center gap-2 text-stone-700 dark:text-stone-300 font-bold text-sm ps-1 whitespace-nowrap';
            // مقدارها متن ساده‌اند، نه قرص: قرص سفید در این اپ یعنی «قابل کلیک»
            const pill = 'pe-2 text-sm font-bold text-[#1d2d4c] dark:text-white tabular-nums text-end whitespace-nowrap';
            return (
              <div className="space-y-2.5">
                <div className="clay-card p-2 sm:p-2.5 bg-[#f0f3f8] dark:bg-stone-900/90 rounded-2xl border border-[#E1E1E1]/80 dark:border-stone-800 shadow-xs divide-y divide-[#E1E1E1]/70 dark:divide-stone-800">
                  <div className={row}>
                    <span className={rowLabel}>
                      <Timer className="w-4 h-4 text-[#3D5B99] shrink-0" aria-hidden="true" />
                      {isEn ? 'Total Tour' : 'کل گشت'}
                    </span>
                    <span className={`${pill} !text-[#E05A10] dark:!text-[#ff8a3d]`}>
                      {isEn
                        ? `${avgHours > 0 ? `${avgHours} hr ` : ''}${avgMins} min`
                        : `${avgHours > 0 ? `${toPersianDigits(avgHours)} ساعت و ` : ''}${toPersianDigits(avgMins)} دقیقه`}
                    </span>
                  </div>
                  {sol && (
                    <div className={row}>
                      <span className={rowLabel}>
                        <Clock className="w-4 h-4 text-[#3D5B99] shrink-0" aria-hidden="true" />
                        {isEn ? 'Window' : 'حرکت تا پایان'}
                      </span>
                      <span className={pill}>
                        {isEn
                          ? `${toLatinDigits(sol.routeStartFormatted)} – ${toLatinDigits(sol.routeEndFormatted)}`
                          : `${toPersianDigits(sol.routeStartFormatted)} تا ${toPersianDigits(sol.routeEndFormatted)}`}
                      </span>
                    </div>
                  )}
                  <div className={row}>
                    <span className={rowLabel}>
                      {mode === 'walking'
                        ? <Footprints className="w-4 h-4 text-[#F76B1C] shrink-0" aria-hidden="true" />
                        : <Car className="w-4 h-4 text-[#3D5B99] shrink-0" aria-hidden="true" />}
                      {isEn ? (mode === 'walking' ? 'Walking' : 'Driving') : (mode === 'walking' ? 'پیاده‌روی' : 'رانندگی')}
                    </span>
                    <span className={pill}>
                      {fmtDur(routeResult.totalDurationMin)}{isEn ? ', ' : '، '}{fmtDist(routeResult.totalDistanceKm)}
                    </span>
                  </div>
                </div>
                {notes.length > 0 && <div className="space-y-2 px-1">{notes}</div>}
              </div>
            );
          })()}
        </div>
      )}

      {/* Main Stops List (Spacious with comfortable measure) */}
      <div className="flex-1 overflow-y-auto px-2 py-3 sm:p-4 space-y-3 min-h-[160px]">
        {selectedGalleries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-stone-400 dark:text-stone-500">
            <MapPin className="w-10 h-10 stroke-1 mb-2 opacity-50 text-[#3D5B99]" />
            <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
              {isEn ? 'No galleries selected yet' : 'هنوز گالری‌ای انتخاب نکرده‌اید'}
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xs mt-1 leading-relaxed">
              {isEn
                ? 'Select 4 to 6 galleries from the directory or pick a Curated Tour to compute the fastest route.'
                : '۴، ۵ یا ۶ گالری را از لیست یا بخش «گشت‌های هنری آماده» اضافه کنید تا بهترین توالی مسیر برایتان محاسبه شود.'}
            </p>
          </div>
        ) : !routeResult ? (
          <div className="space-y-3">
            {routeSelected.length > 0 && (
            <div className="text-xs text-stone-600 dark:text-stone-300 bg-[#ebf3fb] dark:bg-stone-900 p-3 rounded-2xl border border-[#A3C2E4]/40 dark:border-stone-800 flex items-start gap-2 leading-relaxed">
              <Info className="w-4 h-4 text-[#3D5B99] shrink-0 mt-0.5" />
              <span>
                {routeSelected.length < 2 ? (
                  isEn ? 'Only 1 gallery is in the route. A route needs at least 2.' : 'فقط ۱ گالری در مسیر است. برای ساختن مسیر دست‌کم ۲ گالری لازم است.'
                ) : isEn ? (
                  <>
                    You selected {routeSelected.length} galleries. Click{' '}
                    <strong>Optimize Route</strong> above to compute the shortest path.
                  </>
                ) : (
                  <>
                    شما {toPersianDigits(routeSelected.length)} گالری انتخاب کرده‌اید. برای محاسبه کوتاه‌ترین مسیر روی دکمه{' '}
                    <strong>مسیریابی بهینه</strong> در بالای صفحه کلیک کنید.
                  </>
                )}
              </span>
            </div>
            )}

            <div className="space-y-2">
              {routeSelected.map((g, idx) => (
                <div
                  key={g.id}
                  className="clay-card p-3 bg-white dark:bg-[#1a202c] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <span className="w-6 h-6 rounded-full bg-[#E1E1E1] dark:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold flex items-center justify-center shrink-0">
                      {fmtNum(idx + 1)}
                    </span>
                    <div className="truncate">
                      <div className="font-bold text-[#1d2d4c] dark:text-white truncate text-sm sm:text-base">
                        {getGName(g)}
                      </div>
                      <div className="text-stone-500 dark:text-stone-400 truncate text-sm">
                        {getGNeighborhood(g)} · {getGAddr(g)}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => onRemoveGallery(g.id)}
                    className="text-stone-400 hover:text-rose-600 p-1.5 rounded-full shrink-0"
                    title={isEn ? 'Remove from tour' : 'حذف از گشت'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-sm font-bold text-[#3D5B99] dark:text-[#A3C2E4] flex items-center justify-between pb-1 flex-wrap gap-2.5">
              <span className="whitespace-nowrap">
                {isEn
                  ? `Stops Sequence (${routeResult.orderedGalleries.length})`
                  : `توالی توقف‌ها (${toPersianDigits(routeResult.orderedGalleries.length)} گالری)`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onReverseRoute}
                  className="clay-button clay-base text-xs sm:text-sm font-bold px-3 py-2 min-h-10 rounded-full flex items-center gap-1.5 text-stone-700 dark:text-stone-300 hover:text-[#F76B1C] hover:scale-105 active:scale-95 transition-all shadow-xs whitespace-nowrap"
                  title={isEn ? 'Reverse tour order (start from last stop)' : 'ترتیب گشت برعکس شود (آخرین گالری اول)'}
                >
                  <ArrowUpDown className="w-4 h-4 text-[#F76B1C] shrink-0" />
                  <span>{isEn ? 'Reverse' : 'مسیر معکوس'}</span>
                </button>
                <button
                  type="button"
                  onClick={onResetAutoOrder}
                  className="clay-button clay-base text-xs sm:text-sm font-bold px-3 py-2 min-h-10 rounded-full flex items-center gap-1.5 text-[#3D5B99] dark:text-[#A3C2E4] hover:text-[#F76B1C] hover:scale-105 active:scale-95 transition-all shadow-xs whitespace-nowrap"
                  title={isEn ? 'Discard manual edits and re-optimize order' : 'ترتیب دستی کنار گذاشته شود و بهترین ترتیب دوباره حساب شود'}
                >
                  <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{isEn ? 'Auto-Order' : 'چینش خودکار'}</span>
                </button>
              </div>
            </div>

            <div className="relative ps-6 sm:ps-8 space-y-3 before:absolute before:start-3 sm:before:start-4 before:top-4 before:bottom-4 before:w-0.5 before:bg-stone-200 dark:before:bg-stone-700">
              {/* Origin Point Stop (If user location/hub is active) */}
              {routeResult.originPoint && (
                <div className="relative group">
                  {/* Origin Pin on Timeline */}
                  <div className="absolute -start-6 sm:-start-7.5 top-2 w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full text-xs font-bold flex items-center justify-center border-2 border-white dark:border-stone-900 shadow-sm z-10 bg-emerald-600 text-white">
                    <Navigation className="w-3.5 h-3.5" />
                  </div>

                  {/* Origin Item Card */}
                  <div className="clay-card p-3 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs border border-emerald-200 dark:border-emerald-800/60 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 truncate">
                        <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300 text-sm sm:text-base truncate">
                          <span className="truncate">{getOriginDisplayName(routeResult.originPoint)}</span>
                          <span className="text-xs bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 rounded-full font-bold whitespace-nowrap shrink-0">
                            {isEn ? 'Origin' : 'مبدأ حرکت'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Transit Leg 0: Origin to First Gallery */}
                  {routeResult.legs[0] && (
                    <div className="my-2.5 flex items-center justify-center">
                      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f1f4fa] dark:bg-[#151a24] text-xs sm:text-sm text-stone-600 dark:text-stone-300 border border-emerald-200/80 dark:border-emerald-800/50 shadow-2xs tabular-nums whitespace-nowrap">
                        {mode === 'walking' ? (
                          <Footprints className="w-4 h-4 text-[#F76B1C] shrink-0" />
                        ) : (
                          <Car className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span className="font-bold text-[#1d2d4c] dark:text-white">
                          {isEn
                            ? `~${routeResult.legs[0].durationWithTrafficMin || routeResult.legs[0].durationMin} min to 1st stop`
                            : `حدود ${toPersianDigits(routeResult.legs[0].durationWithTrafficMin || routeResult.legs[0].durationMin)} دقیقه تا اولین نگارخانه`}
                        </span>
                        <span className="font-medium text-stone-500 dark:text-stone-400">
                          ({fmtDist(routeResult.legs[0].distanceKm)})
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {routeResult.orderedGalleries.map((gallery, idx) => {
                const hasOrigin = Boolean(routeResult.originPoint);
                const isFirst = idx === 0;
                const isLast = idx === routeResult.orderedGalleries.length - 1;
                const leg = hasOrigin ? routeResult.legs[idx + 1] : routeResult.legs[idx];

                return (
                  <div key={gallery.id} className="relative group">
                    {/* Order Pin on Timeline */}
                    <div
                      className={`absolute -start-6 sm:-start-7.5 top-2 w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full text-sm font-bold flex items-center justify-center border-2 border-white dark:border-stone-900 shadow-sm z-10 tabular-nums ${
                        isFirst && !hasOrigin
                          ? 'bg-[#1856C7] text-white'
                          : isLast && !routeResult.isRoundTrip
                          ? 'bg-[#F76B1C] text-white'
                          : 'bg-stone-800 text-white dark:bg-stone-700'
                      }`}
                    >
                      {fmtNum(idx + 1)}
                    </div>

                    {/* کارت توقف (فشرده): نام + اقدام‌ها ← نمایشگاه ← یک ردیف زمان ← یک ردیف کنترل/ناوبری */}
                    {(() => {
                      const scheduledStop = routeResult.tspTwSolution?.scheduledStops.find((s) => s.id === gallery.id);
                      const navBtn = 'clay-button clay-base w-11 h-11 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-all border border-stone-200/80 dark:border-stone-700';
                      const iconBtn = 'w-10 h-10 rounded-full flex items-center justify-center text-stone-400 disabled:opacity-20 disabled:pointer-events-none hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors';
                      return (
                        <div className="clay-card p-3.5 bg-white dark:bg-[#1a202c] text-sm border border-stone-200 dark:border-stone-800 shadow-xs space-y-2.5">
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => onSelectGallery(gallery)}
                                className="font-bold text-[#1d2d4c] dark:text-white hover:text-[#F76B1C] block leading-snug text-base truncate max-w-full text-start"
                              >
                                {getGName(gallery)}
                              </button>
                              <div className="text-sm text-stone-500 dark:text-stone-400 truncate mt-0.5">
                                {getGNeighborhood(gallery)} · {getGAddr(gallery)}
                              </div>
                            </div>
                            <div className="flex items-center shrink-0 -me-1">
                              <button type="button" disabled={idx === 0} onClick={() => onMoveStop?.(idx, idx - 1)} className={`${iconBtn} hover:text-[#3D5B99]`} title={isEn ? 'Move stop earlier' : 'یک توقف جلوتر'} aria-label={isEn ? 'Move stop earlier' : 'یک توقف جلوتر'}>
                                <ArrowUp className="w-5 h-5" />
                              </button>
                              <button type="button" disabled={isLast} onClick={() => onMoveStop?.(idx, idx + 1)} className={`${iconBtn} hover:text-[#3D5B99]`} title={isEn ? 'Move stop later' : 'یک توقف عقب‌تر'} aria-label={isEn ? 'Move stop later' : 'یک توقف عقب‌تر'}>
                                <ArrowDown className="w-5 h-5" />
                              </button>
                              <button type="button" onClick={() => onRemoveGallery(gallery.id)} className={`${iconBtn} hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40`} title={isEn ? 'Remove this stop' : 'حذف این توقف'} aria-label={isEn ? 'Remove this stop' : 'حذف این توقف'}>
                                <Trash2 className="w-[18px] h-[18px]" />
                              </button>
                            </div>
                          </div>

                          {isClosedToday(gallery.id, visitDate(visit)) && (
                            <div data-testid="closed-today" className="flex items-center gap-1.5 text-sm font-bold text-rose-700 dark:text-rose-300">
                              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>{effectiveDay(visit)
                                ? (isEn ? 'This gallery is closed that day' : 'این گالری آن روز تعطیل است')
                                : (isEn ? 'This gallery is closed today' : 'این گالری امروز تعطیل است')}</span>
                            </div>
                          )}

                          {(() => {
                            const reason = setAsideReason(gallery, visitDate(visit));
                            return reason && reason !== 'closed-today' ? (
                              <div className="flex items-center gap-1.5 text-sm font-bold text-rose-700 dark:text-rose-300">
                                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>{reasonText[reason]}</span>
                              </div>
                            ) : null;
                          })()}

                          {gallery.activeExhibition && (
                            <div className="min-w-0">
                              <div className="font-exhibit text-xl text-[#10335e] dark:text-[#dbeafe] truncate">
                                {getExTitle(gallery.activeExhibition)}
                              </div>
                              {gallery.activeExhibition.artist && (
                                <div className="text-sm text-stone-600 dark:text-stone-300 truncate" title={getExArtist(gallery.activeExhibition)}>
                                  {getExArtist(gallery.activeExhibition)}
                                </div>
                              )}
                            </div>
                          )}

                          {scheduledStop && !isClosedToday(gallery.id, visitDate(visit)) && (
                            <div className="flex items-center gap-x-2.5 gap-y-1.5 flex-wrap text-sm tabular-nums">
                              <span className="inline-flex items-center gap-1 font-bold text-stone-700 dark:text-stone-200 whitespace-nowrap">
                                <Clock className="w-4 h-4 text-[#3D5B99] dark:text-[#A3C2E4] shrink-0" aria-hidden="true" />
                                <span>
                                  {isEn
                                    ? `${toLatinDigits(scheduledStop.visitStartFormatted)} – ${toLatinDigits(scheduledStop.departureTimeFormatted)}`
                                    : `${toPersianDigits(scheduledStop.visitStartFormatted)} تا ${toPersianDigits(scheduledStop.departureTimeFormatted)}`}
                                </span>
                              </span>
                              {scheduledStop.waitMinutes >= 5 && (
                                <span
                                  className="px-2.5 py-1 rounded-full text-xs bg-blue-50 dark:bg-blue-900/40 text-[#1856C7] dark:text-[#93c5fd] font-bold whitespace-nowrap"
                                  title={
                                    isEn
                                      ? `Arrive around ${toLatinDigits(scheduledStop.arrivalTimeFormatted)}; opens at ${toLatinDigits(scheduledStop.visitStartFormatted)}`
                                      : `ساعت ${scheduledStop.arrivalTimeFormatted} می‌رسی ولی گالری ${scheduledStop.visitStartFormatted} باز می‌شود`
                                  }
                                >
                                  {isEn
                                    ? `${formatDurationEn(scheduledStop.waitMinutes)} wait for opening`
                                    : `${formatDurationFa(scheduledStop.waitMinutes)} صبر تا باز شدن`}
                                </span>
                              )}
                              {scheduledStop.isCompressedVisit && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-bold inline-flex items-center gap-1 whitespace-nowrap">
                                  <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>{isEn ? 'Short Visit' : 'بازدید کوتاه'}</span>
                                </span>
                              )}
                              {scheduledStop.slackMinutesBeforeClose >= 0 && scheduledStop.slackMinutesBeforeClose <= 60 && (
                                <span className="text-stone-500 dark:text-stone-400 whitespace-nowrap">
                                  {isEn
                                    ? `Closes ${toLatinDigits(scheduledStop.closingTimeFormatted)}`
                                    : `تعطیلی ${toPersianDigits(scheduledStop.closingTimeFormatted)}`}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-2.5 pt-3 border-t border-stone-100 dark:border-stone-800/80">
                            <div className="flex items-center gap-2 min-w-0">
                              {/* شروع/پایان: همان کنترل دوتایی «با خودرو / پیاده‌روی»؛ گزینه‌ی فعال قرص سفید برجسته */}
                              <div className="p-1 bg-[#f0f3f8] dark:bg-stone-900/90 rounded-full flex items-center gap-1 border border-[#E1E1E1]/80 dark:border-stone-800">
                                {(() => {
                                  const seg = `min-h-9 ${isEn ? 'px-2.5 text-xs sm:text-sm gap-1' : 'px-3 text-sm gap-1.5'} rounded-full font-bold transition-all flex items-center justify-center whitespace-nowrap`;
                                  const on = 'clay-button clay-base text-[#1d2d4c] dark:text-white shadow-xs';
                                  const off = 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200';
                                  const startLabel = isEn ? (hasOrigin ? 'First' : 'Start') : (hasOrigin ? 'اولین مقصد' : 'شروع');
                                  return (
                                    <>
                                      <button
                                        type="button"
                                        aria-pressed={isFirst}
                                        disabled={isFirst}
                                        onClick={() => onSetStartGallery?.(gallery.id)}
                                        className={`${seg} ${isFirst ? `${on} cursor-default` : off}`}
                                        title={isEn
                                          ? (isFirst
                                            ? (hasOrigin ? 'First gallery after your origin' : 'Your tour starts at this gallery')
                                            : (hasOrigin ? 'Visit this gallery first after origin; remaining stops re-optimize' : 'Start tour at this gallery; remaining stops re-optimize'))
                                          : (isFirst
                                            ? (hasOrigin ? 'بعد از مبدأ، اول به این گالری می‌روی' : 'گشت از این گالری شروع می‌شود')
                                            : (hasOrigin ? 'اول به این گالری برو؛ ترتیب بقیه دوباره بهینه می‌شود' : 'گشت از این گالری شروع شود؛ ترتیب بقیه دوباره بهینه می‌شود'))}
                                      >
                                        <Navigation className="w-4 h-4 text-[#3D5B99] dark:text-[#A3C2E4] shrink-0" aria-hidden="true" />
                                        <span>{startLabel}</span>
                                      </button>
                                      {!routeResult.isRoundTrip && (
                                        <button
                                          type="button"
                                          aria-pressed={isLast}
                                          disabled={isLast}
                                          onClick={() => onSetEndGallery?.(gallery.id)}
                                          className={`${seg} ${isLast ? `${on} cursor-default` : off}`}
                                          title={isEn
                                            ? (isLast ? 'Your tour ends at this gallery' : 'End tour at this gallery; remaining stops re-optimize')
                                            : (isLast ? 'گشت در این گالری تمام می‌شود' : 'گشت در این گالری تمام شود؛ ترتیب بقیه دوباره بهینه می‌شود')}
                                        >
                                          <Flag className="w-4 h-4 text-[#F76B1C] shrink-0" aria-hidden="true" />
                                          <span>{isEn ? 'End' : 'پایان'}</span>
                                        </button>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0" role="group" aria-label={isEn ? `Navigate to ${getGName(gallery)}` : `مسیریابی تا ${getGalleryDisplayName(gallery)}`}>
                              <a href={buildNeshanUrl(gallery, undefined, mode)} onClick={() => trackExit('neshan', 'stop')} target="_blank" rel="noopener noreferrer" className={navBtn} title={isEn ? 'Open directions in Neshan' : 'باز کردن مسیر تا این گالری در نشان'} aria-label={isEn ? 'Open directions in Neshan' : 'باز کردن مسیر تا این گالری در نشان'}>
                                <NeshanIcon className="w-[22px] h-[22px]" />
                              </a>
                              <a href={buildWazeUrl(gallery)} onClick={() => trackExit('waze', 'stop')} target="_blank" rel="noopener noreferrer" className={navBtn} title={isEn ? 'Open directions in Waze' : 'باز کردن مسیر تا این گالری در Waze'} aria-label={isEn ? 'Open directions in Waze' : 'باز کردن مسیر تا این گالری در Waze'}>
                                <WazeIcon className="w-[22px] h-[22px]" />
                              </a>
                              <a href={buildGoogleMapsUrl([gallery], undefined, mode)} onClick={() => trackExit('google_maps', 'stop')} target="_blank" rel="noopener noreferrer" className={navBtn} title={isEn ? 'Open directions in Google Maps' : 'باز کردن مسیر تا این گالری در Google Maps'} aria-label={isEn ? 'Open directions in Google Maps' : 'باز کردن مسیر تا این گالری در Google Maps'}>
                                <GoogleMapsIcon className="w-[22px] h-[22px]" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Transit Leg Info: Clean Centered Travel Pill */}
                    {leg && (() => {
                      // A hop of a few hundred metres is walked even on a driving tour.
                      const isReturn = isLast && routeResult.isRoundTrip;
                      const walkHop = !isReturn && mode !== 'walking' && leg.distanceKm < 0.3;
                      const sameBuilding = walkHop && leg.distanceKm < 0.05;
                      const minutes = walkHop
                        ? Math.max(1, Math.round((leg.distanceKm / 4.5) * 60))
                        : leg.durationWithTrafficMin || leg.durationMin;
                      const showFoot = mode === 'walking' || walkHop;
                      const label = isEn
                        ? sameBuilding
                          ? 'Same building, a few steps'
                          : `~${minutes} min ${isReturn ? 'return to start' : showFoot ? 'walk' : 'drive'}`
                        : sameBuilding
                        ? 'همین ساختمان، چند قدم'
                        : `حدود ${toPersianDigits(minutes)} دقیقه ${isReturn ? 'بازگشت به مبدأ' : showFoot ? 'پیاده' : 'رانندگی'}`;
                      return (
                        <div className="my-2.5 flex items-center justify-center">
                          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f1f4fa] dark:bg-[#151a24] text-xs sm:text-sm text-stone-600 dark:text-stone-300 border border-stone-200/70 dark:border-stone-800 shadow-2xs tabular-nums whitespace-nowrap">
                            {showFoot ? (
                              <Footprints className="w-4 h-4 text-[#F76B1C] shrink-0" />
                            ) : (
                              <Car className="w-4 h-4 text-[#3D5B99] shrink-0" />
                            )}
                            <span className="font-bold text-[#1d2d4c] dark:text-white">{label}</span>
                            {!sameBuilding && (
                              <span className="font-medium text-stone-500 dark:text-stone-400">
                                ({fmtDist(leg.distanceKm)})
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}

              {/* Final Return Card for Round-Trip */}
              {routeResult.isRoundTrip && (
                <div className="relative group">
                  <div className="absolute -start-6 sm:-start-7.5 top-2 w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full text-xs font-bold flex items-center justify-center border-2 border-white dark:border-stone-900 shadow-sm z-10 bg-amber-600 text-white tabular-nums">
                    🏁
                  </div>
                  <div className="clay-card p-3 bg-amber-50/70 dark:bg-amber-950/30 text-xs border border-amber-200 dark:border-amber-800/60 shadow-xs flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-800 dark:text-amber-300 truncate">
                      {isEn
                        ? `Return to ${routeResult.originPoint ? getOriginDisplayName(routeResult.originPoint) : 'Start (First Gallery)'}`
                        : `بازگشت به ${routeResult.originPoint ? getOriginDisplayName(routeResult.originPoint) : 'نقطه آغاز (گالری اول)'}`}
                    </span>
                    <span className="text-xs bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 px-2 py-0.5 rounded-full font-bold whitespace-nowrap shrink-0">
                      {isEn ? 'Round-Trip End' : 'پایان مسیر رفت‌وبرگشت'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {setAsideGalleries.length > 0 && (
          <div data-testid="set-aside" className="space-y-2">
            <div className="text-sm font-bold text-[#3D5B99] dark:text-[#A3C2E4] pt-1">
              {isEn
                ? `Left out of the route (${setAsideGalleries.length})`
                : `بیرون از مسیر (${toPersianDigits(setAsideGalleries.length)} گالری)`}
            </div>
            {setAsideGalleries.map(({ gallery, reason }) => (
              <div key={gallery.id} className="clay-card p-3 bg-white dark:bg-[#1a202c] space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => onSelectGallery(gallery)} className="min-w-0 text-start">
                    <div className="font-bold text-[#1d2d4c] dark:text-white truncate text-sm sm:text-base">{getGName(gallery)}</div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{reasonText[reason]}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveGallery(gallery.id)}
                    className="text-stone-400 hover:text-rose-600 p-1.5 rounded-full shrink-0"
                    title={isEn ? 'Remove from tour' : 'حذف از گشت'}
                    aria-label={isEn ? 'Remove from tour' : 'حذف از گشت'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onRouteAnyway?.(gallery.id)}
                  className="clay-button clay-base text-xs sm:text-sm font-bold px-3 py-2 min-h-10 rounded-full text-[#3D5B99] dark:text-[#A3C2E4] hover:text-[#F76B1C] active:scale-95 transition-all shadow-xs"
                >
                  {isEn ? 'Add to the route anyway' : 'با این حال در مسیر بگذار'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* NAVIGATION & EXPORT ACTIONS: 2x2 GRID AS REQUESTED */}
      {routeResult && (() => {
        const totalStops = routeResult.orderedGalleries.length;

        return (
          <div className="p-3 sm:p-4 pb-5 border-t border-[#E1E1E1] dark:border-stone-800 bg-[#f7f9fc] dark:bg-[#141822] space-y-2.5 shrink-0">
            {/* کل گشت در گوگل‌مپ: یک خط، بدون برچسب اضافه */}
            <div className={mapsParts.length > 1 ? 'grid grid-cols-2 gap-2' : ''}>
              {mapsParts.map((part, index) => (
                <a
                  key={index}
                  href={part.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="maps-part"
                  onClick={() => trackExit('google_maps', 'tour', { stops_count: totalStops, part: index + 1, parts: mapsParts.length })}
                  className="clay-button clay-base border border-[#E1E1E1] dark:border-stone-700 w-full py-3 px-4 rounded-full flex items-center justify-center gap-2.5 text-stone-800 dark:text-stone-100 shadow-md hover:scale-[1.01] active:scale-[0.98] transition-all cursor-pointer group whitespace-nowrap"
                  title={mapsParts.length > 1
                    ? (isEn ? `Open ${partRange(part)} in Google Maps` : `باز کردن ${partRange(part)} در گوگل مپس`)
                    : isEn ? `Open full ${totalStops}-stop route in Google Maps` : `باز کردن مسیر کامل شامل ${toPersianDigits(totalStops)} گالری در گوگل مپس`}
                >
                  <GoogleMapsIcon className="w-6 h-6 shrink-0 group-hover:scale-110 transition-transform" />
                  <span className="font-bold text-sm sm:text-base">
                    {mapsParts.length > 1 ? (
                      partRange(part)
                    ) : isEn ? (
                      <>Full Tour in <span className="font-ubuntu">Google Maps</span></>
                    ) : (
                      <>همهٔ مسیر در <span className="font-ubuntu">Google Maps</span></>
                    )}
                  </span>
                </a>
              ))}
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 text-center leading-relaxed">
              {mapsParts.length > 1
                ? isEn
                  ? `Google Maps takes only a few stops per link: open the parts in order. For Neshan or Waze, use the buttons on each card.`
                  : `گوگل مپس در هر لینک فقط چند گالری می‌گیرد؛ بخش‌ها را به ترتیب باز کن. برای نشان یا Waze از دکمه‌های هر کارت استفاده کن.`
                : isEn
                  ? `All ${totalStops} stops in exact order. For Neshan or Waze, use the buttons on each card.`
                  : `همه‌ی ${toPersianDigits(totalStops)} گالری به همین ترتیب. برای نشان یا Waze از دکمه‌های هر کارت استفاده کن.`}
            </p>

            {/* Primary share: send this route to a companion */}
            <button
              type="button"
              onClick={handleShareRoute}
              className="clay-button w-full py-3 px-4 text-white text-sm font-black rounded-full flex items-center justify-center gap-2 transition-all bg-[#3D5B99] hover:brightness-105 shadow-md active:scale-95 cursor-pointer whitespace-nowrap"
            >
              {shared ? <Check className="w-4 h-4 shrink-0" /> : <Send className="w-4 h-4 shrink-0" />}
              <span>{shared ? (isEn ? 'Link copied!' : 'لینک کپی شد!') : isEn ? 'Send route' : 'ارسال مسیر'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('ag-open-report'))}
              className="text-xs text-stone-500 dark:text-stone-400 hover:text-[#F76B1C] underline underline-offset-4 decoration-stone-300 dark:decoration-stone-600 cursor-pointer self-center"
            >
              {isEn ? 'Something wrong with this route? Report it' : 'مشکلی در این مسیر دیدی؟ گزارش بده'}
            </button>

          </div>
        );
      })()}
    </div>
  );
};
