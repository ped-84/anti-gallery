import React, { useState, useEffect, useRef } from 'react';
import { openStatus, scheduleLines, verifiedHours } from '../utils/galleryHours';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { Gallery } from '../types/gallery';
import {
  toPersianDigits,
  getGalleryDisplayName,
  getExhibitionMedium,
  MEDIUM_UNKNOWN,
  formatGalleryAddress,
  formatArtistName,
  getExhibitionStatus,
  formatHoursFa,
  isNotYetOpen
} from '../utils/persianUtils';
import {
  getGalleryDisplayNameEn,
  getExhibitionMediumEn,
  formatGalleryAddressEn,
  formatArtistNameEn,
  formatPhoneEn,
  phoneHrefE164,
  getExhibitionStatusEn,
  formatHoursEn,
  getExhibitionTitleEn,
  getNeighborhoodEn,
  formatGregorianDateRange,
  parsePersianDateToGregorian,
  toLatinDigits
} from '../utils/englishUtils';
import { toOptimizedImageUrl } from '../utils/imageUrl';
import { useLocale } from '../i18n/LocaleContext';
import {
  X,
  MapPin,
  Clock,
  Phone,
  Globe,
  Instagram,
  Plus,
  Check,
  Calendar,
  User,
  Palette,
  AlertTriangle,
  Maximize2,
  ExternalLink
} from 'lucide-react';
import { buildGoogleMapsUrl, buildNeshanUrl, buildWazeUrl } from '../utils/routeOptimizer';
import { trackExit } from '../utils/analytics';
import { GoogleMapsIcon, WazeIcon, NeshanIcon } from './NavIcons';

interface GalleryDetailModalProps {
  gallery: Gallery | null;
  isSelected: boolean;
  selectedGalleryIds?: number[];
  isStartGallery?: boolean;
  maxOpeningScore?: number;
  /** Open on this show of the gallery (the one a filtered card showed) instead of the main one. */
  showEventId?: number | null;
  onClose: () => void;
  onToggle: (gallery: Gallery) => void;
  onSetStart?: (galleryId: number) => void;
}

export const GalleryDetailModal: React.FC<GalleryDetailModalProps> = ({
  gallery,
  isSelected,
  selectedGalleryIds,
  isStartGallery,
  maxOpeningScore,
  showEventId,
  onClose,
  onToggle,
  onSetStart
}) => {
  const { isEn, dir } = useLocale();

  // 1. All hooks declared at top level (MUST be before any conditional returns!)
  const [useLocalFallback, setUseLocalFallback] = useState<boolean>(false);
  const [isPosterEnlarged, setIsPosterEnlarged] = useState<boolean>(false);
  const [posterLoadError, setPosterLoadError] = useState<boolean>(false);
  const [useProxy, setUseProxy] = useState<boolean>(true);
  const [selectedSpaceIndex, setSelectedSpaceIndex] = useState<number>(0);

  // Group all co-located sibling spaces at this venue (active exhibitions first)
  const allSpaces = React.useMemo(() => {
    if (!gallery) return [];
    const list = [gallery, ...(gallery.siblingSpaces || [])];
    const unique = Array.from(new Map(list.map((item) => [item.id, item])).values());
    return unique.sort((a, b) => {
      const aActive = Boolean(a.activeExhibition || a.posterImage) ? 1 : 0;
      const bActive = Boolean(b.activeExhibition || b.posterImage) ? 1 : 0;
      return bActive - aActive;
    });
  }, [gallery]);

  useEffect(() => {
    setSelectedSpaceIndex(0);
  }, [gallery?.id]);

  const currentSpace = allSpaces[selectedSpaceIndex] || gallery;
  const chosenShow = showEventId
    ? [currentSpace?.activeExhibition, ...(currentSpace?.exhibitions || [])].find((e) => e?.eventId === showEventId)
    : null;
  const activeExhibition =
    chosenShow || currentSpace?.activeExhibition || (currentSpace?.exhibitions && currentSpace.exhibitions[0]) || null;

  useEffect(() => {
    setUseLocalFallback(false);
    setIsPosterEnlarged(false);
    setPosterLoadError(false);
    setUseProxy(true);
  }, [currentSpace?.id, activeExhibition?.eventId]);

  // Handle ESC key to close modal or lightbox
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isPosterEnlarged) {
          setIsPosterEnlarged(false);
        } else if (gallery) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPosterEnlarged, gallery, onClose]);

  useBodyScrollLock(Boolean(gallery));

  // Keyboard and screen reader: focus moves into the dialog, Tab stays inside, focus returns on close.
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isOpen = Boolean(gallery);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
    const before = document.activeElement as HTMLElement | null;
    dialog.focus({ preventScroll: true });
    const keepTabInside = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = Array.from(
        dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])')
      ).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    dialog.addEventListener('keydown', keepTabInside);
    return () => {
      dialog.removeEventListener('keydown', keepTabInside);
      before?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  // Early return if no gallery selected
  if (!gallery) return null;

  // Determine effective poster URL with robust fallback for currentSpace
  let posterUrl: string | null = null;
  if (!posterLoadError && currentSpace) {
    if (useLocalFallback && activeExhibition?.eventId === 21551) {
      posterUrl = `${import.meta.env.BASE_URL}assets/events/Event_21551.jpg`;
    } else {
      const rawPoster =
        activeExhibition?.poster ||
        (chosenShow && chosenShow !== currentSpace.activeExhibition ? null : currentSpace.posterImage) ||
        activeExhibition?.posterSmall ||
        (chosenShow && chosenShow !== currentSpace.activeExhibition ? null : currentSpace.posterSmall) ||
        null;
      posterUrl = useProxy ? toOptimizedImageUrl(rawPoster) : rawPoster;
    }
  }

  const galleryLogoUrl = useProxy
    ? toOptimizedImageUrl(currentSpace.logoImage || currentSpace.image || gallery.logoImage || gallery.image)
    : (currentSpace.logoImage || currentSpace.image || gallery.logoImage || gallery.image);
  const galleryDisplayName = isEn ? getGalleryDisplayNameEn(gallery) : getGalleryDisplayName(gallery);
  const displayNeighborhood = isEn
    ? getNeighborhoodEn(currentSpace.neighborhood || gallery.neighborhood, currentSpace.neighborhoodFa || gallery.neighborhoodFa)
    : (currentSpace.neighborhoodFa || gallery.neighborhoodFa || 'تهران');
  const displayAddress = isEn
    ? formatGalleryAddressEn(currentSpace.addressFa || currentSpace.address ? currentSpace : gallery)
    : formatGalleryAddress(currentSpace.addressFa || currentSpace.address || gallery.addressFa || gallery.address);

  const exhibitionTitle = activeExhibition
    ? (isEn ? getExhibitionTitleEn(activeExhibition) : activeExhibition.title)
    : '';
  const exhibitionArtist = activeExhibition?.artist
    ? (isEn ? formatArtistNameEn(activeExhibition.artist, activeExhibition.artistEn) : formatArtistName(activeExhibition.artist))
    : '';
  const exhibitionMedium = activeExhibition
    ? (isEn
        ? getExhibitionMediumEn(
            activeExhibition.title,
            activeExhibition.artist,
            activeExhibition.type,
            activeExhibition.eventId,
            activeExhibition.medium,
            activeExhibition.mediumEn
          )
        : getExhibitionMedium(
            activeExhibition.title,
            activeExhibition.artist,
            activeExhibition.type,
            activeExhibition.eventId,
            activeExhibition.medium
          ))
    : '';

  // Check if this venue is part of current tour
  const isVenueSelected = selectedGalleryIds
    ? allSpaces.some((s) => selectedGalleryIds.includes(s.id))
    : isSelected;

  const isVenueStart = selectedGalleryIds && gallery
    ? Boolean(isStartGallery || allSpaces.some((s) => s.id === gallery.id && isStartGallery))
    : Boolean(isStartGallery);

  const handlePosterError = () => {
    if (activeExhibition?.eventId === 21551 && !useLocalFallback) {
      setUseLocalFallback(true);
    } else if (useProxy) {
      setUseProxy(false);
    } else {
      setPosterLoadError(true);
    }
  };

  const hall = currentSpace || gallery;
  const verified = verifiedHours(hall.id);
  const openNow = openStatus(hall.id, isEn);
  const rawHours = hall.hoursFa || hall.hours || activeExhibition?.openingHours;
  const listedHours = isEn ? formatHoursEn(rawHours) : formatHoursFa(rawHours);
  const openingHours = isEn ? formatHoursEn(activeExhibition?.openingHours) : formatHoursFa(activeExhibition?.openingHours);
  // Header chip: today's verified hours, otherwise the listed ones (marked unconfirmed below).
  const hoursDisplay = verified
    ? openNow.short
    : (listedHours || (isEn ? 'Not listed' : 'ثبت نشده'));

  const hasShortHours = hoursDisplay !== 'Not listed' && hoursDisplay !== 'ثبت نشده' && hoursDisplay.length <= 24;
  const hoursChip = !hasShortHours ? '' : verified ? hoursDisplay : isEn ? hoursDisplay : `ساعت ${hoursDisplay}`;

  // Other shows running now in the same gallery (a twin record or a second hall).
  const otherShows = allSpaces
    .flatMap((sp) => [sp.activeExhibition, ...(sp.exhibitions || [])])
    .filter((ex, i, all): ex is NonNullable<typeof ex> => {
      if (!ex || !ex.title || ex.title === activeExhibition?.title) return false;
      if (all.findIndex((x) => x?.title === ex.title) !== i) return false;
      const end = parsePersianDateToGregorian(ex.closingDate);
      return !!end && !isNotYetOpen(ex) && getExhibitionStatus(ex, maxOpeningScore).badgeType !== 'ended';
    });

  const openingDateEn = activeExhibition?.openingDate
    ? parsePersianDateToGregorian(activeExhibition.openingDate)?.formattedWithWeekday
    : undefined;
  const dateRangeEn = activeExhibition
    ? formatGregorianDateRange(activeExhibition.fullDateRange, activeExhibition.openingDate, activeExhibition.closingDate)
    : '';

  return (
    <>
      {/* Main Detail Modal */}
      <div
        dir={dir}
        onClick={onClose}
        role="dialog"
        ref={dialogRef}
        tabIndex={-1}
        aria-label={galleryDisplayName}
        aria-modal="true"
        className="fixed inset-0 z-[1200] outline-none flex items-center justify-center p-3 sm:p-4 bg-stone-950/80 backdrop-blur-md animate-fade-in font-sans"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="clay-card relative w-full max-w-lg bg-white dark:bg-[#181d27] rounded-3xl overflow-hidden flex flex-col max-h-[92vh] border border-[#E1E1E1] dark:border-stone-800 shadow-2xl"
        >
          {/* 1. Modal Top Bar: Header info + Close Button */}
          <div className="p-4 sm:p-4.5 bg-[#f6f9fc] dark:bg-[#131722] border-b border-[#E1E1E1] dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 truncate">
              {/* Gallery Logo */}
              <div className="w-12 h-12 rounded-2xl overflow-hidden bg-stone-100 dark:bg-stone-800 shadow-xs border border-[#E1E1E1] dark:border-stone-700 shrink-0 flex items-center justify-center">
                {galleryLogoUrl ? (
                  <img
                    src={galleryLogoUrl}
                    alt={galleryDisplayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Palette className="w-5 h-5 text-stone-400" />
                )}
              </div>

              <div className="truncate">
                <h2 className="font-bold text-lg sm:text-xl text-[#1d2d4c] dark:text-white truncate leading-tight">
                  {galleryDisplayName}
                </h2>
                <div className="text-xs sm:text-sm text-[#3D5B99] dark:text-[#A3C2E4] truncate mt-0.5 font-medium flex items-center gap-1.5">
                  <span className="shrink-0">{displayNeighborhood}</span>
                  <span className="text-stone-300 dark:text-stone-600 shrink-0">·</span>
                  <span className="truncate text-stone-500 dark:text-stone-400">
                    {displayAddress}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(currentSpace.isInTrafficZone || gallery.isInTrafficZone) && (
                <span className="bg-[#F76B1C]/15 text-[#F76B1C] border border-[#F76B1C]/30 text-xs sm:text-sm font-bold px-2.5 py-0.5 rounded-full hidden sm:inline-flex items-center gap-1 whitespace-nowrap">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Traffic Zone' : 'طرح ترافیک'}</span>
                </span>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 flex items-center justify-center transition-colors shadow-xs"
                title={isEn ? 'Close' : 'بستن پنجره'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Space / Hall Switcher Tabs for venues with multiple spaces/floors */}
          {allSpaces.length > 1 && (
            <div className="px-4 py-2.5 bg-[#edf3fb] dark:bg-[#10141e] border-b border-[#E1E1E1] dark:border-stone-800 flex items-center flex-wrap gap-2 shrink-0">
              <span className="text-xs sm:text-sm font-bold text-stone-600 dark:text-stone-300 shrink-0 whitespace-nowrap">
                {isEn ? `Spaces (${allSpaces.length}):` : `سالن‌ها و فضاها (${toPersianDigits(allSpaces.length)}):`}
              </span>
              <div className="flex items-center flex-wrap gap-1.5">
                {allSpaces.map((space, idx) => {
                  const isSpaceActive = Boolean(space.activeExhibition || space.posterImage);
                  const isSelectedTab = idx === selectedSpaceIndex;
                  const rawName = isEn ? getGalleryDisplayNameEn(space) : (space.nameFa || space.name);
                  let tabLabel = '';
                  if (rawName.includes('(')) {
                    const match = rawName.match(/\(([^)]+)\)/);
                    tabLabel = match ? match[1] : rawName;
                  } else if (space.activeExhibition?.title) {
                    const spaceShow = isEn ? getExhibitionTitleEn(space.activeExhibition) : space.activeExhibition.title;
                    tabLabel = isEn ? `Hall ${idx + 1}: ${spaceShow}` : `سالن ${toPersianDigits(idx + 1)}: ${spaceShow}`;
                  } else {
                    tabLabel = isEn ? `Hall ${idx + 1}` : `سالن ${toPersianDigits(idx + 1)}`;
                  }

                  return (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => {
                        setSelectedSpaceIndex(idx);
                        setPosterLoadError(false);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer whitespace-nowrap ${
                        isSelectedTab
                          ? 'bg-[#3D5B99] text-white shadow-xs'
                          : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-[#E1E1E1] dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isSpaceActive ? 'bg-[#F76B1C]' : 'bg-stone-300 dark:bg-stone-600'
                        }`}
                      />
                      <span className="truncate max-w-[130px] sm:max-w-[160px]">{tabLabel}</span>
                      {isSpaceActive ? (
                        <span
                          className={`text-2xs sm:text-xs px-1.5 py-0.5 rounded-md whitespace-nowrap ${
                            isSelectedTab
                              ? 'bg-white/20 text-white'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          }`}
                        >
                          {isEn ? 'Active' : 'فعال'}
                        </span>
                      ) : (
                        <span
                          className={`text-2xs sm:text-xs px-1.5 py-0.5 rounded-md whitespace-nowrap ${
                            isSelectedTab
                              ? 'bg-white/20 text-white'
                              : 'bg-stone-200 text-stone-600 dark:bg-stone-700 dark:text-stone-400'
                          }`}
                        >
                          {isEn ? 'No Show' : 'بین دو نمایشگاه'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Scrollable Body: Content is FRONT AND CENTER! */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs sm:text-sm text-stone-700 dark:text-stone-300 flex-1">
            {/* Traffic Zone notice for mobile */}
            {gallery.isInTrafficZone && (
              <div className="sm:hidden bg-[#F76B1C]/10 text-[#F76B1C] border border-[#F76B1C]/25 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Inside Tehran Traffic Zone' : 'در محدوده طرح ترافیک'}</span>
              </div>
            )}

            {/* Exhibition Details Box */}
            {activeExhibition ? (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-[#f0f4fa] dark:bg-[#1b2230] shadow-sm space-y-2.5 border border-[#A3C2E4]/40 dark:border-stone-700/60">
                {(() => {
                  const status = isEn
                    ? getExhibitionStatusEn(activeExhibition, maxOpeningScore)
                    : getExhibitionStatus(activeExhibition, maxOpeningScore);
                  const isOpening = status.badgeType === 'opening';
                  const isClosingToday = status.badgeType === 'closing-today';
                  const isClosingSoon = status.badgeType === 'closing-soon';

                  let badgeColors = 'bg-white/95 dark:bg-stone-900/95 text-[#10335e] dark:text-[#dbeafe] border-[#10335e]/15 dark:border-[#93c5fd]/20';
                  let clockColor = 'text-[#3D5B99] dark:text-[#A3C2E4]';
                  let timeBadge = (
                    <span className="text-xs sm:text-xs font-bold bg-[#10335e] dark:bg-[#253555] text-white px-2.5 py-1 rounded-xl shadow-xs shrink-0 whitespace-nowrap">
                      {/* Real hours of this show; it used to be a fixed «۱۶ تا ۲۰» (bug report, 17 Azar 1405) */}
                      {isEn
                        ? (hoursChip || 'Hours not listed')
                        : (hoursChip || 'ساعت ثبت نشده')}
                    </span>
                  );

                  if (isOpening) {
                    badgeColors = 'bg-white/95 dark:bg-stone-900/95 text-[#F76B1C] border-[#F76B1C]/25';
                    clockColor = 'text-[#F76B1C]';
                    timeBadge = (
                      <span className="text-xs sm:text-xs font-bold bg-[#F76B1C] text-white px-2.5 py-1 rounded-xl shadow-xs shrink-0 whitespace-nowrap">
                        {isEn
                          ? (hoursChip || 'Opening')
                          : (hoursChip || 'افتتاحیه')}
                      </span>
                    );
                  } else if (isClosingToday) {
                    badgeColors = 'bg-rose-50/95 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800';
                    timeBadge = (
                      <span className="text-xs sm:text-xs font-bold bg-rose-600 text-white px-2.5 py-1 rounded-xl shadow-xs shrink-0 whitespace-nowrap animate-pulse">
                        {isEn ? 'Ends Today' : 'امروز پایان'}
                      </span>
                    );
                  } else if (status.badgeType === 'ended') {
                    badgeColors = 'bg-stone-100/95 dark:bg-stone-800/60 text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-600';
                    clockColor = 'text-stone-500 dark:text-stone-400';
                    timeBadge = (
                      <span className="text-xs sm:text-xs font-bold bg-stone-500 dark:bg-stone-600 text-white px-2.5 py-1 rounded-xl shadow-xs shrink-0 whitespace-nowrap">
                        {isEn ? 'Ended' : 'تمام شده'}
                      </span>
                    );
                  } else if (isClosingSoon) {
                    badgeColors = 'bg-amber-50/95 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-800';
                    timeBadge = (
                      <span className="text-xs sm:text-xs font-bold bg-amber-600 text-white px-2.5 py-1 rounded-xl shadow-xs shrink-0 whitespace-nowrap">
                        {isEn ? 'Final Days' : 'روزهای پایانی'}
                      </span>
                    );
                  }

                  return (
                    <div className={`flex items-center justify-between gap-1.5 flex-nowrap px-3 py-2 rounded-xl font-bold shadow-xs border ${badgeColors}`}>
                      <div className="flex items-center gap-1.5 text-sm sm:text-base font-bold min-w-0">
                        {isClosingToday ? (
                          <Clock className="w-4.5 h-4.5 shrink-0 text-rose-600 dark:text-rose-400 animate-pulse" />
                        ) : (
                          <Calendar className={`w-4.5 h-4.5 shrink-0 ${clockColor}`} />
                        )}
                        <span className="truncate">{status.statusBadge}</span>
                      </div>
                      {timeBadge}
                    </div>
                  );
                })()}

                {/* Exhibition Title */}
                <div className="pt-1 mt-0.5">
                  <h3 className="font-exhibit text-2xl sm:text-3xl text-[#10335e] dark:text-[#dbeafe]">
                    {exhibitionTitle}
                  </h3>
                </div>

                {/* Artist Name */}
                {exhibitionArtist && (
                  <div className="flex items-start gap-2 text-md text-[#1d2d4c] dark:text-stone-200 font-bold pt-2 border-t border-[#A3C2E4]/30 dark:border-stone-700/60">
                    <User className="w-4 h-4 text-[#3D5B99] dark:text-[#A3C2E4] shrink-0 mt-1" />
                    <span className="text-stone-500 dark:text-stone-400 font-medium text-md shrink-0">
                      {isEn ? 'Artist:' : 'هنرمند:'}
                    </span>
                    <span className="text-md font-bold">{exhibitionArtist}</span>
                  </div>
                )}

                {/* Medium (hidden when unknown) */}
                {exhibitionMedium && exhibitionMedium !== MEDIUM_UNKNOWN && exhibitionMedium !== 'Unspecified' && (
                <div className="flex items-center justify-between gap-2 text-md pt-2 border-t border-[#A3C2E4]/30 dark:border-stone-700/60">
                  <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300 font-bold text-md whitespace-nowrap">
                    <Palette className="w-4.5 h-4.5 text-[#F76B1C] shrink-0" />
                    <span>{isEn ? 'Medium:' : 'موضوع و مدیوم آثار:'}</span>
                  </div>
                  <span className="px-3.5 py-1 rounded-xl text-xs font-bold bg-[#edf3ff] dark:bg-blue-950/60 text-[#1856C7] dark:text-[#93c5fd] border border-blue-200/80 dark:border-blue-800 shadow-2xs whitespace-nowrap">
                    {exhibitionMedium}
                  </span>
                </div>
                )}
              </div>
            ) : (
              <div className="clay-card clay-gray-subtle p-3.5 rounded-2xl border border-[#E1E1E1] dark:border-stone-800 text-stone-600 dark:text-stone-400 text-sm leading-relaxed">
                <span className="font-bold text-stone-800 dark:text-stone-200">
                  {isEn ? 'Gallery Status:' : 'وضعیت نگارخانه:'}
                </span>{' '}
                {isEn
                  ? 'Currently between exhibitions. Contact the gallery directly for upcoming exhibition dates.'
                  : 'در حال حاضر بین دو دوره نمایشگاه قرار دارد. برای اطلاع از تاریخ رویداد بعدی با تلفن گالری تماس حاصل فرمایید.'}
              </div>
            )}

            {otherShows.length > 0 && (
              <div className="clay-card p-3.5 rounded-2xl bg-white dark:bg-[#151922] border border-[#E1E1E1] dark:border-stone-800 space-y-1">
                <span className="font-bold text-stone-800 dark:text-stone-200 block text-base">
                  {isEn ? 'Also on now:' : 'نمایشگاه دیگر همین گالری:'}
                </span>
                {otherShows.map((ex) => (
                  <div key={ex.title} className="text-stone-600 dark:text-stone-300 text-md leading-relaxed font-medium">
                    • {isEn ? getExhibitionTitleEn(ex) : ex.title}
                    {ex.artist ? ` — ${isEn ? formatArtistNameEn(ex.artist, /exhibition/i.test(ex.artistEn || '') ? undefined : ex.artistEn) : formatArtistName(ex.artist)}` : ''}
                  </div>
                ))}
              </div>
            )}

            {/* Poster Showcase (Interactive Click to Enlarge Lightbox) */}
            {posterUrl && (
              <div className="rounded-2xl overflow-hidden bg-[#f4f7fb] dark:bg-[#121620] border border-[#E1E1E1] dark:border-stone-800 flex items-center justify-center p-2 shadow-inner">
                <div className="relative group inline-flex items-center justify-center max-w-full">
                  <img
                    src={posterUrl}
                    alt={exhibitionTitle || galleryDisplayName}
                    referrerPolicy="no-referrer"
                    onClick={() => setIsPosterEnlarged(true)}
                    className="max-h-60 sm:max-h-72 w-auto h-auto max-w-full object-contain rounded-xl shadow-xs cursor-zoom-in group-hover:scale-[1.01] transition-transform duration-200"
                    onError={handlePosterError}
                  />
                  <button
                    type="button"
                    onClick={() => setIsPosterEnlarged(true)}
                    className="absolute bottom-2.5 end-2.5 bg-black/65 hover:bg-black/85 text-white text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-md transition-all active:scale-95 whitespace-nowrap cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{isEn ? 'Enlarge' : 'نمایش بزرگ پوستر'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Visiting Schedule & Contact Details */}
            <div className="clay-card p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#151922] border border-[#E1E1E1] dark:border-stone-800 space-y-3">
              {/* Visiting Days & Hours */}
              <div className="flex items-start gap-3">
                <Clock className="w-6 h-6 text-[#3D5B99] dark:text-[#A3C2E4] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-stone-800 dark:text-stone-200 block text-base">
                    {isEn ? 'Schedule & Visiting Hours:' : 'برنامه و ساعات بازدید:'}
                  </span>
                  <div className="text-stone-600 dark:text-stone-300 text-md leading-relaxed mt-1 space-y-0.5 font-medium">
                    {(isEn ? dateRangeEn : activeExhibition?.fullDateRange) && (
                      <div>
                        • {isEn ? 'Exhibition Run:' : 'دوره برگزاری:'}{' '}
                        {isEn ? dateRangeEn : toPersianDigits(activeExhibition?.fullDateRange)}
                      </div>
                    )}
                    {(isEn ? openingDateEn : activeExhibition?.openingDate) && (
                      <div>
                        • {isEn ? 'Opening:' : 'افتتاحیه:'}{' '}
                        {isEn ? openingDateEn : toPersianDigits(activeExhibition?.openingDate)}
                      </div>
                    )}
                    {openingHours && (isEn ? openingDateEn : activeExhibition?.openingDate) && (
                      <div>• {isEn ? 'Opening hours:' : 'ساعت افتتاحیه:'} <bdi>{openingHours}</bdi></div>
                    )}
                    <div data-testid="open-status" className={`mt-1.5 font-bold ${openNow.state === 'open' ? 'text-emerald-700 dark:text-emerald-300' : openNow.state === 'closed' ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-200'}`}>
                      {openNow.text}
                    </div>
                    {verified ? (
                      <>
                        {scheduleLines(verified, isEn).map((line) => <div key={line}>• {line}</div>)}
                        <div className="text-stone-500 dark:text-stone-400 text-sm">
                          {isEn ? 'On public holidays, ask the gallery.' : 'در تعطیلات رسمی از گالری بپرسید.'}
                        </div>
                      </>
                    ) : (
                      <div>• {isEn ? 'Visiting Hours:' : 'ساعت بازدید:'} <bdi>{listedHours || (isEn ? 'Not listed' : 'ثبت نشده')}</bdi></div>
                    )}
                  </div>
                </div>
              </div>

              {/* Address */}
              <div className="flex items-start gap-3 pt-2.5 border-t border-stone-200/70 dark:border-stone-800">
                <MapPin className="w-6 h-6 text-[#3D5B99] dark:text-[#A3C2E4] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-stone-800 dark:text-stone-200 block text-base">
                    {isEn ? 'Address:' : 'نشانی:'}
                  </span>
                  <span className="text-stone-600 dark:text-stone-300 text-md leading-relaxed block mt-1 font-medium">
                    {displayAddress}
                  </span>
                </div>
              </div>

              {/* Phone */}
              {gallery.phone && (
                <div className="flex items-center gap-3 pt-2.5 border-t border-stone-200/70 dark:border-stone-800 text-base">
                  <Phone className="w-5 h-5 text-[#3D5B99] dark:text-[#A3C2E4] shrink-0" />
                  <span className="font-bold text-stone-800 dark:text-stone-200 text-base">
                    {isEn ? 'Phone:' : 'تلفن:'}
                  </span>
                  <a
                    href={`tel:${phoneHrefE164(gallery.phone)}`}
                    dir="ltr"
                    className="text-[#F76B1C] font-bold hover:underline tabular-nums text-sm sm:text-base"
                  >
                    {isEn ? formatPhoneEn(gallery.phone) : toPersianDigits(gallery.phone)}
                  </a>
                </div>
              )}
            </div>

            {/* Social Links & Web */}
            {(gallery.website || gallery.instagram) && (
              <div className="flex items-center gap-2.5 flex-wrap">
                {gallery.website && (
                  <a
                    href={gallery.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="clay-button clay-base px-4 py-2 font-bold flex items-center gap-2 text-[#3D5B99] dark:text-[#A3C2E4] text-sm hover:scale-105 transition-all shadow-xs rounded-full whitespace-nowrap"
                  >
                    <Globe className="w-4 h-4" />
                    <span>{isEn ? 'Gallery Website' : 'وبسایت نگارخانه'}</span>
                  </a>
                )}

                {gallery.instagram && (
                  <a
                    href={gallery.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="clay-button clay-orange-subtle px-4 py-2 font-bold flex items-center gap-2 text-[#F76B1C] text-sm hover:scale-105 transition-all shadow-xs rounded-full whitespace-nowrap"
                  >
                    <Instagram className="w-4 h-4" />
                    <span>{isEn ? 'Instagram' : 'صفحه اینستاگرام'}</span>
                  </a>
                )}
              </div>
            )}

            {/* 3. Direct Navigation Apps Row */}
            <div className="pt-2.5 border-t border-stone-200/70 dark:border-stone-800">
              <span className="text-base font-bold text-stone-700 dark:text-stone-200 block mb-2.5">
                {isEn ? 'Navigate with Maps:' : 'مسیریابی مستقیم با اپلیکیشن‌ها:'}
              </span>
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={buildNeshanUrl(currentSpace)}
                  onClick={() => trackExit('neshan', 'gallery')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clay-button clay-base py-3 px-1 flex flex-col items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all shadow-xs rounded-full"
                >
                  <NeshanIcon className="w-7 h-7 shrink-0" />
                  <span className="text-md font-bold text-stone-800 dark:text-white">
                    {isEn ? 'Neshan' : 'نشان'}
                  </span>
                </a>

                <a
                  href={buildWazeUrl(currentSpace)}
                  onClick={() => trackExit('waze', 'gallery')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clay-button clay-base py-3 px-1 flex flex-col items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all shadow-xs rounded-full"
                >
                  <WazeIcon className="w-7 h-7 shrink-0" />
                  <span className="text-md font-bold text-stone-800 dark:text-white font-ubuntu">Waze</span>
                </a>

                <a
                  href={buildGoogleMapsUrl([currentSpace])}
                  onClick={() => trackExit('google_maps', 'gallery')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clay-button clay-base py-3 px-1 flex flex-col items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all shadow-xs rounded-full"
                >
                  <GoogleMapsIcon className="w-7 h-7 shrink-0" />
                  <span className="text-md font-bold text-stone-800 dark:text-white font-ubuntu">Google</span>
                </a>
              </div>
            </div>
          </div>

          {/* 4. Docked Action Footer */}
          <div className="p-3 sm:p-3.5 bg-[#f6f9fc] dark:bg-[#131722] border-t border-[#E1E1E1] dark:border-stone-800 space-y-2 shrink-0">
            {isVenueSelected && (
              <div>
                {isVenueStart ? (
                  <div className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 py-2 px-3 rounded-xl border border-emerald-300 dark:border-emerald-700/60 flex items-center justify-center gap-2 shadow-xs">
                    <span>🟢</span>
                    <span>{isEn ? 'Tour Starting Point' : 'مبدأ گشت (نقطه شروع مسیر)'}</span>
                  </div>
                ) : onSetStart ? (
                  <button
                    type="button"
                    onClick={() => onSetStart(currentSpace.id)}
                    className="w-full clay-button clay-base text-xs sm:text-sm font-bold py-2.5 px-3 text-[#3D5B99] dark:text-[#A3C2E4] hover:text-[#F76B1C] flex items-center justify-center gap-2 transition-all shadow-xs rounded-full"
                  >
                    <MapPin className="w-4 h-4 text-[#F76B1C]" />
                    <span>{isEn ? 'Start Tour From This Gallery' : 'شروع گشت از این گالری (تغییر مبدأ)'}</span>
                  </button>
                ) : null}
              </div>
            )}

            <button
              type="button"
              onClick={() => onToggle(currentSpace)}
              className={`w-full clay-button py-3 px-4 text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-95 rounded-full whitespace-nowrap ${
                isVenueSelected
                  ? 'clay-base text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 shadow-xs'
                  : 'clay-orange text-white shadow-md hover:brightness-105'
              }`}
            >
              {isVenueSelected ? (
                <>
                  <Check className="w-4 h-4 text-rose-600 dark:text-rose-400 stroke-[2.5]" />
                  <span>{isEn ? 'In Your Tour (Click to Remove)' : 'در برنامه گشت شما قرار دارد (کلیک برای حذف)'}</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{isEn ? 'Add Gallery to Tour' : 'افزودن این گالری به برنامه گشت'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 5. Fullscreen Poster Lightbox */}
      {isPosterEnlarged && posterUrl && (
        <div
          dir={dir}
          onClick={() => setIsPosterEnlarged(false)}
          role="dialog"
          aria-label={isEn ? 'Poster' : 'پوستر نمایشگاه'}
          className="fixed inset-0 z-[1300] flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-lg animate-fade-in font-sans cursor-zoom-out"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[92vh] flex flex-col items-center cursor-default"
          >
            {/* Top Lightbox Bar */}
            <div className="w-full flex items-center justify-between pb-3 text-white gap-3">
              <div className="truncate">
                <h3 className="font-bold text-sm sm:text-base text-white truncate">
                  {exhibitionTitle || galleryDisplayName}
                </h3>
                {exhibitionArtist && (
                  <p className="text-xs text-stone-300 truncate">
                    {exhibitionArtist}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!/galleryinfo/i.test(posterUrl) && (
                  <a
                    href={posterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-white/15 hover:bg-white/25 text-white p-2 rounded-full transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
                    title={isEn ? 'Open original file in new tab' : 'مشاهده فایل اصلی در برگه جدید'}
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span className="hidden sm:inline">{isEn ? 'Original Size' : 'اندازه اصلی'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setIsPosterEnlarged(false)}
                  className="bg-white/20 hover:bg-white/35 text-white p-2 rounded-full transition-colors"
                  title={isEn ? 'Close (ESC)' : 'بستن (ESC)'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Poster Image */}
            <div className="relative rounded-2xl overflow-hidden bg-stone-900 shadow-2xl border border-white/10 flex items-center justify-center max-h-[82vh]">
              <img
                src={posterUrl}
                alt={exhibitionTitle || galleryDisplayName}
                referrerPolicy="no-referrer"
                className="max-h-[80vh] w-auto max-w-full object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
