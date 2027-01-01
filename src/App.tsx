import React, { useState, useMemo, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Gallery, Exhibition, RouteOptimizationResult, CustomOrigin } from './types/gallery';
import rawGalleriesData from './data/galleries.json';
import {
  PERSIAN_CURATED_TOURS,
  PersianCuratedTour,
  CuratedTourFilterMode,
  getCuratedToursByMode,
  getShortCuratedTourTitle
} from './data/curatedTours';
import { optimizeGalleryRoute, calculateFixedRoute } from './utils/routeOptimizer';
import { readGalleryParam, findLinkedGallery, isRouteForSelection, withFreshStops } from './utils/sharedLinks';
import { splitForRoute } from './utils/routeEligibility';
import { NOW_CHOICE, visitDate, startMinutes, trafficFor, dayWhenOpen, visitFromQuery, effectiveDay, chosenDate, visitDayLabel, type VisitChoice } from './utils/visit';
import { dedupeGalleries } from './utils/dedupeGalleries';
import { applyDataCorrections, isShownInTehran } from './utils/dataCorrections';
import { useLocale } from './i18n/LocaleContext';
import {
  toPersianDigits,
  TrafficCondition,
  getPersianNeighborhood,
  getGalleryDisplayName,
  parsePersianDateToScore,
  isThisWeekOpening,
  isExhibitionExpired,
  latestOpeningScore,
  isNotYetOpen,
  isLatestOpeningBatchThisWeek,
  normalizeForSearch,
  searchIncludes,
  matchesAtWordStart,
  formatGalleryAddress
} from './utils/persianUtils';
import {
  getGalleryDisplayNameEn,
  formatGalleryAddressEn,
  getExhibitionTitleEn,
  formatArtistNameEn,
  getNeighborhoodEn
} from './utils/englishUtils';
import { Header, APP_VERSION } from './components/Header';
import { GalleryCard } from './components/GalleryCard';
import { getTourColorTheme, TOUR_COLOR_THEMES } from './utils/roadLayout';
import { track } from './utils/analytics';
import { rememberPopup } from './utils/instagramPopup';
import { instagramUrl, INSTAGRAM_POPUP_PAUSED } from './utils/instagram';
import { InstagramGlyph } from './components/InstagramGlyph';
import { expireSavedTour, saveTour } from './utils/tourExpiry';
import { readMyTour, readTourSource, sameStops, sourceAfterEdit, writeMyTour, writeTourSource, type MyTour, type TourSource } from './utils/myTour';
import { TopicFilter } from './components/TopicFilter';
import { TOPICS, TopicChoice, countTopics, hasUnknownTopic, showForTopic, withShow, closingShow } from './utils/topicFilter';
import { noteRouteUser } from './utils/ambassador';
import { ClayDropdown } from './components/ClayDropdown';
import { ToastNotification, ToastData, ToastType } from './components/ToastNotification';

// Lazy-loaded heavy components for optimal initial mobile bundle & fast Core Web Vitals
const RouteSummaryPanel = lazy(() => import('./components/RouteSummaryPanel').then(m => ({ default: m.RouteSummaryPanel })));
const InteractiveMap = lazy(() => import('./components/InteractiveMap').then(m => ({ default: m.InteractiveMap })));
const GalleryDetailModal = lazy(() => import('./components/GalleryDetailModal').then(m => ({ default: m.GalleryDetailModal })));
const CuratedRouteRoadModal = lazy(() => import('./components/CuratedRouteRoadModal').then(m => ({ default: m.CuratedRouteRoadModal })));
const AdminModal = lazy(() => import('./components/AdminModal').then(m => ({ default: m.AdminModal })));
const InstagramFollowPopup = lazy(() => import('./components/InstagramFollowPopup').then(m => ({ default: m.InstagramFollowPopup })));
const PwaInstallPrompt = lazy(() => import('./components/PwaInstallPrompt').then(m => ({ default: m.PwaInstallPrompt })));
const PrivacyPolicyModal = lazy(() => import('./components/PrivacyPolicyModal').then(m => ({ default: m.PrivacyPolicyModal })));
const ReportProblemModal = lazy(() => import('./components/ReportProblemModal').then(m => ({ default: m.ReportProblemModal })));
import {
  Search,
  Sparkles,
  MapPin,
  RotateCcw,
  Palette,
  Grid,
  ArrowUpDown,
  ChevronDown,
  Map as MapIcon,
  Compass,
  Flame,
  Building2,
  Navigation,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Car,
  Footprints,
  UserRound
} from 'lucide-react';

const STICKDAZZLE_THEMES = ['darkblue', 'orange', 'softblue', 'gray'] as const;

const STORAGE_KEYS = {
  SELECTED_IDS: 'gallerygardi_selected_ids',
  START_ID: 'gallerygardi_start_id',
  END_ID: 'gallerygardi_end_id',
  ORDERED_IDS: 'gallerygardi_ordered_ids',
  DARK_MODE: 'gallerygardi_dark_mode',
  ORIGIN_LOCATION: 'gallerygardi_origin_location',
  ACTIVE_MODAL_ID: 'artgasht_active_modal_id',
  MOBILE_TAB: 'artgasht_mobile_active_tab',
  ROUTE_ANYWAY: 'artgasht_route_anyway'
};

const LEGACY_DEFAULT_IDS = [1023, 485, 25, 182];

function isLegacyDefaultList(ids: any): boolean {
  if (!Array.isArray(ids) || ids.length !== 4) return false;
  return ids.every((id) => LEGACY_DEFAULT_IDS.includes(id));
}

function removeGalleryParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('gallery')) return;
  url.searchParams.delete('gallery');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

export default function App() {
  const { locale, isEn, dir } = useLocale();
  // All galleries in database (seeded from bundled rawGalleriesData, synced dynamically with server)
  const [allGalleries, setAllGalleries] = useState<Gallery[]>(() => rawGalleriesData as Gallery[]);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [serverConfig, setServerConfig] = useState<{
    serverRole?: string;
    adminEnabled?: boolean;
    isStandalone?: boolean;
    neshanKey?: string;
  }>({
    serverRole: 'primary',
    adminEnabled: true,
    isStandalone: false
  });

  // True once the server list arrived or failed: only then is the list final.
  const [isServerListSettled, setIsServerListSettled] = useState(false);

  // Sync dynamic galleries and config from backend server
  useEffect(() => {
    const giveUp = setTimeout(() => setIsServerListSettled(true), 5000);
    // 1. Fetch domain-specific Neshan Web Key & app metadata
    fetch('/api/config')
      .then((res) => res.json())
      .then((cfg) => {
        if (cfg) {
          setServerConfig(cfg);
          if (typeof window !== 'undefined') {
            (window as any).__ARTGASHT_CONFIG__ = cfg;
          }
        }
      })
      .catch(() => {});

    // 2. Fetch fresh galleries from server database (if server is running)
    fetch('/api/galleries')
      .then((res) => {
        if (!res.ok) throw new Error('Server API unavailable');
        return res.json();
      })
      .then((freshList: Gallery[]) => {
        // The server merges the bundled seed into its live data on every start, so its list is
        // never older than the bundle. Always prefer it: it carries admin edits and deletions.
        if (Array.isArray(freshList) && freshList.length > 0) {
          setAllGalleries(freshList);
        }
      })
      .catch(() => {
        // Graceful offline fallback: already seeded with bundled rawGalleriesData
      })
      .finally(() => setIsServerListSettled(true));
    return () => clearTimeout(giveUp);
  }, []);

  // The admin login opens only on the secret admin address: the server marks that page with
  // window.__AG_ADMIN__. /admin, #/admin and ?admin=1 no longer do anything (first guesses).
  useEffect(() => {
    if ((window as unknown as { __AG_ADMIN__?: boolean }).__AG_ADMIN__) setIsAdminOpen(true);
  }, []);

  // Filter for Tehran-only display per user instructions (non-Tehran preserved in DB for future expansion)
  const galleries = useMemo<Gallery[]>(() => {
    const tehranList = dedupeGalleries(applyDataCorrections(allGalleries)).filter(isShownInTehran);

    // Link sibling spaces / halls sharing the exact same physical building
    const mapKey = (lat: number, lng: number) => `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const locGroups = new Map<string, Gallery[]>();
    tehranList.forEach((g) => {
      const key = mapKey(g.lat, g.lng);
      if (!locGroups.has(key)) locGroups.set(key, []);
      locGroups.get(key)!.push(g);
    });

    return tehranList.map((g): Gallery => {
      const key = mapKey(g.lat, g.lng);
      const coLocated = locGroups.get(key) || [];
      const siblings = coLocated.filter((s) => s.id !== g.id);
      return {
        ...g,
        siblingSpaces: siblings.length > 0 ? siblings : undefined
      };
    });
  }, [allGalleries]);

  // Restore user selected galleries or default to an empty itinerary
  const [selectedGalleryIds, setSelectedGalleryIds] = useState<number[]>(() => {
    try {
      expireSavedTour(localStorage);
      const saved = localStorage.getItem(STORAGE_KEYS.SELECTED_IDS);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // If the stored selection is the legacy placeholder sample, purge it
          if (isLegacyDefaultList(parsed)) {
            localStorage.removeItem(STORAGE_KEYS.SELECTED_IDS);
            localStorage.removeItem(STORAGE_KEYS.ORDERED_IDS);
            localStorage.removeItem(STORAGE_KEYS.START_ID);
            localStorage.removeItem(STORAGE_KEYS.END_ID);
            return [];
          }
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Storage read error:', e);
    }
    // Clean slate: user starts with empty tour until they pick galleries
    return [];
  });

  const [routeResult, setRouteResult] = useState<RouteOptimizationResult | null>(null);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.DARK_MODE);
      if (saved !== null) return JSON.parse(saved);
    } catch {}
    return false;
  });

  // Responsive mobile view tab ('catalog' vs 'map') - Persisted across app switches
  const [mobileActiveTabState, setMobileActiveTabState] = useState<'catalog' | 'map'>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEYS.MOBILE_TAB);
      if (saved === 'catalog' || saved === 'map') return saved;
    } catch {}
    return 'catalog';
  });

  // Where the visitor was in the list, so that coming back from the map does not lose it.
  const listScrollRef = useRef<number | null>(null);
  const tabRef = useRef(mobileActiveTabState);
  tabRef.current = mobileActiveTabState;

  const setMobileActiveTab = useCallback((tab: 'catalog' | 'map') => {
    if (tab === 'map' && tabRef.current === 'catalog') listScrollRef.current = window.scrollY;
    tabRef.current = tab;
    setMobileActiveTabState(tab);
    try {
      sessionStorage.setItem(STORAGE_KEYS.MOBILE_TAB, tab);
    } catch {}
  }, []);

  const mobileActiveTab = mobileActiveTabState;

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const listToolbarRef = useRef<HTMLDivElement | null>(null);
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string>('All');
  const [galleryFilterTab, setGalleryFilterTab] = useState<'this-week' | 'all-active' | 'all'>('this-week');
  const [sortBy, setSortBy] = useState<'latest' | 'name'>('latest');
  const [topic, setTopic] = useState<TopicChoice>('all');

  // Modals (Persist active gallery ID so app switching on mobile never loses modal state)
  const [activeModalGalleryState, setActiveModalGalleryState] = useState<Gallery | null>(() => {
    try {
      const savedId = sessionStorage.getItem(STORAGE_KEYS.ACTIVE_MODAL_ID);
      if (savedId) {
        const idNum = parseInt(savedId, 10);
        const found = galleries.find((g) => g.id === idNum);
        if (found) return found;
      }
    } catch {}
    return null;
  });

  const [modalShowId, setModalShowId] = useState<number | null>(null);
  const setActiveModalGallery = useCallback((gallery: Gallery | null) => {
    setActiveModalGalleryState(gallery);
    setModalShowId(null);
    try {
      if (gallery) {
        sessionStorage.setItem(STORAGE_KEYS.ACTIVE_MODAL_ID, String(gallery.id));
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_MODAL_ID);
        removeGalleryParam();
      }
    } catch {}
  }, []);

  // Always show the newest data for the open gallery (the server list arrives after first paint).
  const activeModalGallery = activeModalGalleryState
    ? findLinkedGallery(galleries, activeModalGalleryState.id) || activeModalGalleryState
    : null;
  const [isCuratedModalOpen, setIsCuratedModalOpen] = useState<boolean>(false);
  const [highlightedGalleryId, setHighlightedGalleryId] = useState<number | null>(null);
  const [activeCuratedRouteId, setActiveCuratedRouteId] = useState<string | null>(null);
  const [pwaInstallTrigger, setPwaInstallTrigger] = useState<number>(0);
  const [isPwaPromptOpen, setIsPwaPromptOpen] = useState<boolean>(false);

  // Check if running in standalone mode (already installed PWA)
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  // Background Auto-Sync State
  // Unified Standard Toast Notification State & Handler
  const [toastData, setToastData] = useState<ToastData | null>(null);

  const showToast = useCallback((
    title: string,
    subtitle?: string,
    type: ToastType = 'success',
    duration = 4500,
    action?: { label: string; onClick: () => void }
  ) => {
    setToastData({
      id: String(Date.now()),
      title,
      subtitle,
      type,
      duration,
      action
    });
  }, []);

  const closeToast = useCallback(() => {
    setToastData(null);
  }, []);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('report') !== '1') return;
      url.searchParams.delete('report');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch {
      return;
    }
    const t = setTimeout(() => {
      showToast(
        isEn ? 'Help improve Art Gasht' : 'به بهتر شدن آرت‌گشت کمک کن',
        isEn ? 'Look around; whenever something is wrong, send it from «Report a problem».' : 'سایت را بگرد؛ هر جا مشکلی دیدی، از «گزارش مشکل» بفرست.',
        'info',
        15000,
        { label: isEn ? 'Report a problem' : 'گزارش مشکل', onClick: () => setIsReportOpen(true) }
      );
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dark Mode Toggle
  const toggleDarkMode = () => {
    setIsDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEYS.DARK_MODE, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Sync dark class, document color-scheme, body background, and Android navigation bar/status bar theme-color
  useEffect(() => {
    const themeColor = isDarkMode ? '#131722' : '#f4f6fa';
    const themeMetas = document.querySelectorAll('meta[name="theme-color"]');
    themeMetas.forEach((meta) => {
      meta.setAttribute('content', themeColor);
    });

    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute('content', isDarkMode ? 'dark' : 'light');
    }

    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
    document.documentElement.style.backgroundColor = themeColor;
    if (document.body) {
      document.body.style.backgroundColor = themeColor;
    }

    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const selectedGalleries = useMemo(() => {
    return selectedGalleryIds
      .map((id) => galleries.find((g) => g.id === id))
      .filter((g): g is Gallery => !!g);
  }, [galleries, selectedGalleryIds]);

  // Closed today, finished or unrecorded show: kept in the selection, left out of the route until
  // the visitor puts it back. Derived from the current list, so the server's data re-decides it.
  const [routeAnywayIds, setRouteAnywayIds] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.ROUTE_ANYWAY) || '[]');
      return Array.isArray(saved) ? saved.filter((x): x is number => typeof x === 'number') : [];
    } catch {
      return [];
    }
  });
  const routeAnyway = useMemo(() => new Set(routeAnywayIds), [routeAnywayIds]);

  // Whether the selection is the visitor's own or came from a ready tour or a link (utils/myTour).
  const [tourSource, setTourSource] = useState<TourSource>(() => readTourSource(localStorage));
  const [myTour, setMyTour] = useState<MyTour>(() => readMyTour(localStorage));
  // Route builders held by older callbacks (ready tours, walk/drive switch) must see today's choice.
  const routeAnywayRef = useRef(routeAnyway);
  routeAnywayRef.current = routeAnyway;
  // The planned day and hour. Not saved: a stored «tomorrow» would be wrong on the next visit.
  const [visit, setVisit] = useState<VisitChoice>(NOW_CHOICE);
  const visitRef = useRef(visit);
  visitRef.current = visit;
  // The traffic setting that goes with the planned time (or was picked by hand). It stays, so a
  // second rebuild started before the first one ends cannot fall back to an older setting.
  const plannedTrafficRef = useRef<TrafficCondition | null>(null);
  // The visitor's own choice, while a ready tour of a coming opening night has moved the day.
  const dayBeforeTourRef = useRef<VisitChoice | null>(null);
  const { route: routeGalleries, aside: setAsideGalleries } = useMemo(
    () => splitForRoute(selectedGalleries, routeAnyway, visitDate(visit)),
    [selectedGalleries, routeAnyway, visit]
  );
  // A new day or hour re-times the route even when the same galleries stay in it.
  const routeKey = `${routeGalleries.map((g) => g.id).sort((a, b) => a - b).join(',')}@${chosenDate(visit)}:${visit.hour ?? ''}`;
  const routeKeyRef = useRef(routeKey);
  routeKeyRef.current = routeKey;
  useEffect(() => {
    // Leaving the tour forgets the override.
    setRouteAnywayIds((prev) => {
      const next = prev.filter((id) => selectedGalleryIds.includes(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectedGalleryIds]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ROUTE_ANYWAY, JSON.stringify(routeAnywayIds));
    } catch {}
  }, [routeAnywayIds]);

  // Read by async route builders, so a late answer for an older tour is dropped.
  const selectedIdsRef = useRef<number[]>(selectedGalleryIds);
  selectedIdsRef.current = selectedGalleryIds;

  // Direct gallery link: ?gallery=<id> opens that gallery and leaves the visitor's tour alone.
  // It waits for the server list (it has deletions and newer galleries). The address keeps the
  // parameter while the gallery is open, so a refresh or «open in browser» shows it again.
  const [linkedGalleryId] = useState<number | null>(() =>
    typeof window === 'undefined' ? null : readGalleryParam(window.location.search)
  );
  const galleryLinkHandledRef = useRef(false);
  useEffect(() => {
    if (linkedGalleryId === null || galleryLinkHandledRef.current || !isServerListSettled) return;
    galleryLinkHandledRef.current = true;
    const target = findLinkedGallery(galleries, linkedGalleryId);
    if (!target) {
      setActiveModalGallery(null);
      showToast(
        isEn ? 'This gallery is no longer listed' : 'این گالری دیگر در فهرست نیست',
        isEn ? 'See the other galleries below.' : 'گالری‌های دیگر را ببین.',
        'info',
        6000
      );
      return;
    }
    setActiveModalGallery(target);
    track('gallery_link_opened', { gallery_id: linkedGalleryId });
  }, [galleries, linkedGalleryId, isServerListSettled]);

  const totalWithPosters = useMemo(() => {
    return galleries.filter((g) => {
      const hasPoster = Boolean(g.posterImage || g.activeExhibition?.poster);
      if (!hasPoster) return false;
      if (g.activeExhibition && (isExhibitionExpired(g.activeExhibition) || isNotYetOpen(g.activeExhibition))) return false;
      return true;
    }).length;
  }, [galleries]);

  const maxOpeningScore = useMemo(() => {
    return latestOpeningScore(galleries.map((g) => g.activeExhibition?.openingDate));
  }, [galleries]);

  const openingsAreThisWeek = useMemo(() => isLatestOpeningBatchThisWeek(maxOpeningScore), [maxOpeningScore]);

  const totalThisWeek = useMemo(() => {
    return galleries.filter((g) => isThisWeekOpening(g.activeExhibition?.openingDate, maxOpeningScore)).length;
  }, [galleries, maxOpeningScore]);

  const [curatedTourMode, setCuratedTourMode] = useState<CuratedTourFilterMode>('openings-only');
  const [travelMode, setTravelMode] = useState<'driving' | 'walking'>(() => {
    try {
      const saved = localStorage.getItem('gallerygardi_travel_mode');
      if (saved === 'walking' || saved === 'driving') return saved;
    } catch {}
    return 'driving';
  });

  // Typing in the top search: on the first character show the list and scroll to it.
  const handleTopSearchChange = (value: string) => {
    const wasEmpty = !searchQuery.trim();
    setSearchQuery(value);
    if (wasEmpty && value.trim()) {
      if (mobileActiveTab === 'map') setMobileActiveTab('catalog');
      window.setTimeout(() => {
        listToolbarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem('gallerygardi_travel_mode', travelMode);
    } catch {}
  }, [travelMode]);

  const currentCuratedTours = useMemo(() => {
    return getCuratedToursByMode(galleries, curatedTourMode, travelMode, locale, visitDate(visit));
  }, [galleries, curatedTourMode, travelMode, locale, visit]);

  const neighborhoods = useMemo(() => {
    const byLabel = new Map<string, { value: string; label: string }>();
    galleries.forEach((g) => {
      const value = getPersianNeighborhood(g.neighborhood || g.neighborhoodFa || '');
      const label = isEn ? getNeighborhoodEn(g.neighborhood, value) : value;
      if (value && label && !byLabel.has(label)) {
        byLabel.set(label, { value, label });
      }
    });
    return Array.from(byLabel.values()).sort((a, b) =>
      a.label.localeCompare(b.label, isEn ? 'en' : 'fa')
    );
  }, [galleries, isEn]);

  // Filtered and sorted galleries (Default: Sorted by latest exhibition / latest additions)
  const listFor = useCallback((tab: typeof galleryFilterTab) => {
    const filtered = galleries.filter((gallery) => {
      const hasPoster = Boolean(gallery.posterImage || gallery.activeExhibition?.poster);

      if (tab === 'this-week') {
        if (!isThisWeekOpening(gallery.activeExhibition?.openingDate, maxOpeningScore)) {
          return false;
        }
      } else if (tab === 'all-active') {
        if (!hasPoster) {
          return false;
        }
        if (gallery.activeExhibition && (isExhibitionExpired(gallery.activeExhibition) || isNotYetOpen(gallery.activeExhibition))) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        // Names, titles and artists match anywhere; addresses, areas and show types only at the
        // start of a word, so «ارسیا» no longer finds a gallery whose address has «پارسیان».
        const q = normalizeForSearch(searchQuery);
        const has = (s?: string | null) => searchIncludes(s, q);
        const startsWord = (s?: string | null) => matchesAtWordStart(s, q);
        const matchesName =
          has(gallery.nameFa) ||
          has(gallery.name) ||
          has(getGalleryDisplayName(gallery)) ||
          has(getGalleryDisplayNameEn(gallery));
        const matchesAddr =
          startsWord(formatGalleryAddress(gallery.addressFa || gallery.address)) ||
          startsWord(formatGalleryAddressEn(gallery));
        const neighFa = gallery.neighborhoodFa || getPersianNeighborhood(gallery.neighborhood);
        const matchesNeigh =
          startsWord(neighFa) || startsWord(getNeighborhoodEn(gallery.neighborhood, neighFa));

        const matchesShow = (e: Exhibition) =>
          has(e.title) ||
          has(getExhibitionTitleEn(e)) ||
          has(e.artist) ||
          has(formatArtistNameEn(e.artist, e.artistEn)) ||
          startsWord(e.type);
        const activeEx = gallery.activeExhibition;
        const matchesActiveEx = Boolean(activeEx && matchesShow(activeEx));
        const matchesOtherExhibitions = Boolean(gallery.exhibitions?.some(matchesShow));

        if (!matchesName && !matchesAddr && !matchesNeigh && !matchesActiveEx && !matchesOtherExhibitions) {
          return false;
        }
      }

      if (selectedNeighborhood !== 'All') {
        const currentNeigh = getPersianNeighborhood(gallery.neighborhood || gallery.neighborhoodFa || '');
        if (currentNeigh !== selectedNeighborhood) return false;
      }

      return true;
    });

    // Default Sorting: Latest exhibition / newest event ID descending
    return filtered.sort((a, b) => {
      if (sortBy === 'name') {
        return isEn
          ? getGalleryDisplayNameEn(a).localeCompare(getGalleryDisplayNameEn(b), 'en')
          : getGalleryDisplayName(a).localeCompare(getGalleryDisplayName(b), 'fa');
      }

      const aEventId = a.activeExhibition?.eventId || (a.posterImage ? a.id : 0);
      const bEventId = b.activeExhibition?.eventId || (b.posterImage ? b.id : 0);

      if (bEventId !== aEventId) {
        return bEventId - aEventId;
      }

      return b.id - a.id;
    });
  }, [galleries, searchQuery, selectedNeighborhood, maxOpeningScore, sortBy, isEn]);

  const listedGalleries = useMemo(() => listFor(galleryFilterTab), [listFor, galleryFilterTab]);

  // «رو به پایان»: one touch from any tab; it lists shows on now that end within five days.
  const [closingOnly, setClosingOnly] = useState(false);
  const closingCount = useMemo(() => listFor('all-active').filter((g) => closingShow(g)).length, [listFor]);
  const toggleClosing = () => {
    if (!closingOnly) {
      if (galleryFilterTab === 'this-week') setGalleryFilterTab('all-active');
      track('topic_filtered', { topic: 'closing' });
    }
    setClosingOnly(!closingOnly);
  };
  useEffect(() => {
    if (galleryFilterTab === 'this-week') setClosingOnly(false);
  }, [galleryFilterTab]);

  // In that view a gallery stands for its closing show, also when topics are counted.
  const topicSource = useMemo(() => {
    if (!closingOnly) return listedGalleries.map((g) => ({ gallery: g, view: g }));
    return listedGalleries.flatMap((g) => {
      const show = closingShow(g);
      return show ? [{ gallery: withShow(g, show), view: { ...g, activeExhibition: show, exhibitions: [] } }] : [];
    });
  }, [listedGalleries, closingOnly]);

  const topicCounts = useMemo(
    () => countTopics(topicSource.map((t) => t.view), galleryFilterTab, maxOpeningScore),
    [topicSource, galleryFilterTab, maxOpeningScore]
  );

  // Under a topic each card shows the show that matched it.
  const filteredGalleries = useMemo(() => {
    if (topic === 'all') return topicSource.map((t) => t.gallery);
    return topicSource.flatMap(({ gallery, view }) => {
      const show = showForTopic(view, topic, galleryFilterTab, maxOpeningScore);
      return show ? [withShow(gallery, show)] : [];
    });
  }, [topicSource, topic, galleryFilterTab, maxOpeningScore]);

  const topicLabel = TOPICS.find((t) => t.id === topic)?.[isEn ? 'en' : 'fa'] || '';

  // Galleries left out of a topic only because nobody knows their topic yet.
  const unknownTopicCount = useMemo(() => {
    if (topic === 'all' || topic === 'other') return 0;
    const shown = new Set(filteredGalleries.map((g) => g.id));
    return topicSource.filter((t) => !shown.has(t.view.id) && hasUnknownTopic(t.view, galleryFilterTab, maxOpeningScore)).length;
  }, [topicSource, filteredGalleries, topic, galleryFilterTab, maxOpeningScore]);

  const chooseTopic = (value: TopicChoice) => {
    setTopic(value);
    if (value !== 'all') track('topic_filtered', { topic: value });
  };

  const [startGalleryId, setStartGalleryId] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.START_ID);
      if (saved !== null) return JSON.parse(saved);
    } catch {}
    return null;
  });

  const [endGalleryId, setEndGalleryId] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.END_ID);
      if (saved !== null) return JSON.parse(saved);
    } catch {}
    return null;
  });

  const [originLocation, setOriginLocation] = useState<CustomOrigin | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ORIGIN_LOCATION);
      if (saved !== null) return JSON.parse(saved);
    } catch {}
    return null;
  });
  const [isLocatingGps, setIsLocatingGps] = useState<boolean>(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(() => typeof window !== 'undefined' && window.innerWidth >= 1024);
  const [isMapActive, setIsMapActive] = useState<boolean>(false);
  // «گزارش مشکل»: footer link or the route panel. The bug-challenge link (?report=1) no longer
  // opens the dialog over the page (user report, 17 Azar): it shows a toast with a button instead.
  const [isReportOpen, setIsReportOpen] = useState<boolean>(false);
  useEffect(() => {
    const open = () => setIsReportOpen(true);
    window.addEventListener('ag-open-report', open);
    return () => window.removeEventListener('ag-open-report', open);
  }, []);

  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.pathname === '/privacy' ||
      window.location.pathname === '/en/privacy' ||
      window.location.hash.includes('privacy')
    );
  });

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Defer heavy Neshan Map SDK loading until user interaction or explicit mobile map tab selection
  useEffect(() => {
    if (mobileActiveTab === 'map') {
      setIsMapActive(true);
      return;
    }
    if (typeof window !== 'undefined') {
      const activate = () => {
        setIsMapActive(true);
        window.removeEventListener('scroll', activate);
        window.removeEventListener('mousemove', activate);
        window.removeEventListener('touchstart', activate);
      };
      window.addEventListener('scroll', activate, { passive: true, once: true });
      window.addEventListener('mousemove', activate, { passive: true, once: true });
      window.addEventListener('touchstart', activate, { passive: true, once: true });

      return () => {
        window.removeEventListener('scroll', activate);
        window.removeEventListener('mousemove', activate);
        window.removeEventListener('touchstart', activate);
      };
    }
  }, [mobileActiveTab]);

  // Progressive card hydration: mounts top 6 cards (above the fold) first, then loads remaining in background to eliminate React long tasks
  const [visibleCardCount, setVisibleCardCount] = useState<number>(6);
  useEffect(() => {
    const timer = setTimeout(() => {
      setVisibleCardCount(9999);
    }, 280);
    return () => clearTimeout(timer);
  }, []);

  // Auto-acquire current GPS position by default on startup (user request: GPS is the primary default)
  useEffect(() => {
    let savedOrigin = null;
    let explicitlyDisabled = false;
    try {
      savedOrigin = localStorage.getItem(STORAGE_KEYS.ORIGIN_LOCATION);
      explicitlyDisabled = localStorage.getItem('artgasht_origin_disabled') === 'true';
    } catch {}

    if (savedOrigin || explicitlyDisabled) return;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setIsLocatingGps(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setIsLocatingGps(false);
          const defaultOrigin: CustomOrigin = {
            type: 'gps',
            name: isEn ? 'Your Location (GPS)' : 'موقعیت فعلی شما (GPS)',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          };
          setOriginLocation(defaultOrigin);
          try {
            localStorage.setItem(STORAGE_KEYS.ORIGIN_LOCATION, JSON.stringify(defaultOrigin));
          } catch {}
          if (selectedGalleries.length >= 1) {
            runRouteOptimization(
              travelMode,
              routeResult?.isRoundTrip ?? false,
              routeResult?.trafficCondition || 'peak',
              startGalleryId,
              endGalleryId,
              defaultOrigin
            );
          }
        },
        (err) => {
          setIsLocatingGps(false);
          console.warn('Initial default GPS auto-detect:', err.message);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
      );
    }
  }, []);

  const handleRequestGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast(
        isEn ? 'Geolocation Not Supported' : 'عدم پشتیبانی از موقعیت‌یاب',
        isEn
          ? 'Your browser does not support automatic location access.'
          : 'مرورگر شما از قابلیت دریافت خودکار موقعیت مکانی پشتیبانی نمی‌کند.',
        'warning'
      );
      return;
    }
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocatingGps(false);
        const newOrigin: CustomOrigin = {
          type: 'gps',
          name: isEn ? 'Your Location (GPS)' : 'موقعیت فعلی شما (GPS)',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude
        };
        setOriginLocation(newOrigin);
        try {
          localStorage.setItem(STORAGE_KEYS.ORIGIN_LOCATION, JSON.stringify(newOrigin));
          localStorage.removeItem('artgasht_origin_disabled');
        } catch {}
        runRouteOptimization(
          routeResult?.mode || 'driving',
          routeResult?.isRoundTrip ?? false,
          routeResult?.trafficCondition || 'peak',
          startGalleryId,
          endGalleryId,
          newOrigin
        );
        showToast(
          isEn ? 'Location Registered' : 'موقعیت مکانی شما با موفقیت ثبت شد',
          isEn
            ? 'Your route origin is now set to your live GPS location.'
            : 'مبدأ کل مسیر به موقعیت زنده فعلی شما تغییر کرد و برنامه سفر بر این اساس به‌روزرسانی شد.',
          'success',
          3500
        );
      },
      (err) => {
        setIsLocatingGps(false);
        console.warn('Geolocation error:', err.message);
        showToast(
          isEn ? 'Location Access Unavailable' : 'عدم دسترسی به موقعیت مکانی',
          isEn
            ? 'Could not retrieve your GPS position. Enable location permission or select a district.'
            : 'امکان دریافت خودکار موقعیت مکانی وجود نداشت. لطفاً مجوز GPS را در مرورگر تأیید کرده یا محله خود را از منو انتخاب فرمایید.',
          'warning',
          5000
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleChangeOrigin = (origin: CustomOrigin | null) => {
    setOriginLocation(origin);
    try {
      if (origin) {
        localStorage.setItem(STORAGE_KEYS.ORIGIN_LOCATION, JSON.stringify(origin));
        localStorage.removeItem('artgasht_origin_disabled');
      } else {
        localStorage.removeItem(STORAGE_KEYS.ORIGIN_LOCATION);
        localStorage.setItem('artgasht_origin_disabled', 'true');
      }
    } catch {}
    runRouteOptimization(
      routeResult?.mode || travelMode || 'driving',
      routeResult?.isRoundTrip ?? false,
      routeResult?.trafficCondition || 'peak',
      startGalleryId,
      endGalleryId,
      origin
    );
  };

  const latestRequestIdRef = useRef<number>(0);
  const userInteractedRef = useRef<boolean>(false);
  useEffect(() => {
    const mark = () => {
      userInteractedRef.current = true;
      window.removeEventListener('pointerdown', mark, true);
      window.removeEventListener('keydown', mark, true);
    };
    window.addEventListener('pointerdown', mark, true);
    window.addEventListener('keydown', mark, true);
    return () => {
      window.removeEventListener('pointerdown', mark, true);
      window.removeEventListener('keydown', mark, true);
    };
  }, []);
  const skipNextRouteOptRef = useRef<boolean>(false);

  const runRouteOptimization = async (
    mode: 'driving' | 'walking' = routeResult?.mode || travelMode || 'driving',
    isRoundTrip: boolean = routeResult?.isRoundTrip ?? false,
    trafficCondition: TrafficCondition = routeResult?.trafficCondition || 'peak',
    startId: number | null = startGalleryId,
    endId: number | null = endGalleryId,
    origin: CustomOrigin | null = originLocation,
    overrideGalleries?: Gallery[]
  ): Promise<RouteOptimizationResult | null> => {
    const requested = overrideGalleries || selectedGalleries;
    const listToOptimize = splitForRoute(requested, routeAnywayRef.current, visitDate(visitRef.current)).route;
    const hasCustomStart = Boolean(origin && origin.lat !== 0);
    const minRequired = hasCustomStart ? 1 : 2;
    // Also drops any slower build still running for the previous list.
    const requestId = ++latestRequestIdRef.current;
    if (listToOptimize.length < minRequired) {
      setRouteResult(null);
      setIsOptimizing(false);
      return null;
    }

    setIsOptimizing(true);
    try {
      const customStart = hasCustomStart && origin
        ? { name: origin.name, lat: origin.lat, lng: origin.lng }
        : undefined;

      const savedDuration = (() => {
        try {
          // همان پیش‌فرض پنل مسیر (۱۵ دقیقه)؛ قبلاً اینجا ۳۵ بود و ساعت‌ها با پنل نمی‌خواند
          const s = localStorage.getItem('gallery_visit_duration_min');
          const v = s ? parseInt(s, 10) : NaN;
          return Number.isFinite(v) && v > 0 ? v : 15;
        } catch {
          return 15;
        }
      })();

      const result = await optimizeGalleryRoute(listToOptimize, {
        mode,
        isRoundTrip,
        trafficCondition: plannedTrafficRef.current ?? trafficCondition,
        customStart,
        startGalleryId: startId,
        endGalleryId: endId,
        startTime: startMinutes(visitRef.current),
        visitDate: visitDate(visitRef.current),
        dwellMinutes: savedDuration,
        locale
      });

      if (
        requestId !== latestRequestIdRef.current ||
        !isRouteForSelection(
          requested.map((g) => g.id),
          selectedIdsRef.current,
          new Set([...galleries, ...requested].map((g) => g.id))
        )
      ) {
        // Discard stale result from race condition
        return null;
      }

      setRouteResult(result);
      // Count only routes built after the user has interacted with the page; the automatic
      // rebuild of a previously saved selection on page load is not a new route.
      if (userInteractedRef.current) {
        track('route_optimized', { stops_count: listToOptimize.length, mode });
        noteRouteUser();
      }
      return result;
    } catch (err: any) {
      console.error('Route optimization error:', err);
      return null;
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setIsOptimizing(false);
      }
    }
  };

  // A route built from the bundled list must show the server's data once it arrives, also when
  // the route itself is answered after the list (that is why routeResult is a dependency).
  useEffect(() => {
    // Functional update: never write back an older route over a newer one.
    setRouteResult((current) => (current ? withFreshStops(current, galleries) : current));
  }, [galleries, routeResult]);

  // Sync state changes to localStorage
  useEffect(() => {
    try {
      saveTour(localStorage, selectedGalleryIds);
    } catch {}
  }, [selectedGalleryIds]);

  useEffect(() => {
    writeTourSource(localStorage, tourSource);
  }, [tourSource]);

  // «گشت من» follows the selection only while it is the visitor's own, not a ready or shared tour.
  useEffect(() => {
    if (tourSource !== 'mine') return;
    // Another tab may have replaced the saved selection since; this tab's older one is not copied.
    if (localStorage.getItem(STORAGE_KEYS.SELECTED_IDS) !== JSON.stringify(selectedGalleryIds)) return;
    const before = readMyTour(localStorage);
    // The route on screen may still belong to the selection before this one.
    const shown = routeResult?.orderedGalleries.map((g) => g.id) ?? [];
    const fits = shown.length === routeGalleries.length && shown.every((id) => selectedGalleryIds.includes(id));
    const mine: MyTour = {
      ids: selectedGalleryIds,
      start: startGalleryId,
      end: endGalleryId,
      anyway: routeAnywayIds,
      order: fits ? shown : sameStops(before.ids, selectedGalleryIds) ? before.order : [],
      mode: travelMode,
      round: fits && routeResult ? routeResult.isRoundTrip : before.round
    };
    setMyTour(mine);
    writeMyTour(localStorage, mine);
  }, [tourSource, selectedGalleryIds, startGalleryId, endGalleryId, routeAnywayIds, travelMode, routeResult]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.START_ID, JSON.stringify(startGalleryId));
    } catch {}
  }, [startGalleryId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.END_ID, JSON.stringify(endGalleryId));
    } catch {}
  }, [endGalleryId]);

  useEffect(() => {
    if (routeResult?.orderedGalleries && routeResult.orderedGalleries.length > 0) {
      try {
        const order = routeResult.orderedGalleries.map((g) => g.id);
        localStorage.setItem(STORAGE_KEYS.ORDERED_IDS, JSON.stringify(order));
      } catch {}
    } else if (selectedGalleryIds.length === 0) {
      try {
        localStorage.removeItem(STORAGE_KEYS.ORDERED_IDS);
      } catch {}
    }
  }, [routeResult, selectedGalleryIds]);

  // Restore saved itinerary order or calculate on mount
  useEffect(() => {
    try {
      const savedOrdered = localStorage.getItem(STORAGE_KEYS.ORDERED_IDS);
      if (savedOrdered) {
        const orderedIds: number[] = JSON.parse(savedOrdered);
        const isValid =
          orderedIds.length === routeGalleries.length &&
          orderedIds.every((id) => routeGalleries.some((g) => g.id === id));

        if (isValid && orderedIds.length >= 1) {
          const matchingGalleries = orderedIds
            .map((id) => galleries.find((g) => g.id === id))
            .filter((g): g is Gallery => !!g);

          if (matchingGalleries.length === orderedIds.length) {
            // A shared link or a tap replaces this array, even with the same galleries in it.
            const restoredSelection = selectedIdsRef.current;
            const restoredKey = routeKeyRef.current;
            calculateFixedRoute(matchingGalleries, {
              mode: travelMode,
              locale,
              customStart: originLocation && originLocation.lat !== 0 ? { name: originLocation.name, lat: originLocation.lat, lng: originLocation.lng } : undefined
            }).then((res) => {
              if (selectedIdsRef.current === restoredSelection && routeKeyRef.current === restoredKey) setRouteResult(res);
            }).catch(() => {
              if (selectedIdsRef.current !== restoredSelection) return;
              runRouteOptimization('driving', false, 'peak', startGalleryId, endGalleryId, originLocation);
            });
            return;
          }
        }
      }
    } catch (e) {
      console.warn('Restore order note:', e);
    }

    const hasCustomStart = Boolean(originLocation && originLocation.lat !== 0);
    const minRequired = hasCustomStart ? 1 : 2;
    if (selectedGalleries.length >= minRequired) {
      runRouteOptimization('driving', false, 'peak', startGalleryId, endGalleryId, originLocation);
    }
  }, []);

  const handleToggleGallery = (gallery: Gallery) => {
    const siblingIds = gallery.siblingSpaces?.map((s) => s.id) || [];
    const allVenueIds = [gallery.id, ...siblingIds];

    const others = selectedGalleryIds.filter((id) => !allVenueIds.includes(id));
    const countAfter = others.length < selectedGalleryIds.length ? others.length : others.length + 1;
    setTourSource((from) => sourceAfterEdit(from, myTour.ids.length, countAfter));

    setSelectedGalleryIds((prev) => {
      const isAnySelected = prev.some((id) => allVenueIds.includes(id));
      if (isAnySelected) {
        if (startGalleryId && allVenueIds.includes(startGalleryId)) setStartGalleryId(null);
        if (endGalleryId && allVenueIds.includes(endGalleryId)) setEndGalleryId(null);
        return prev.filter((id) => !allVenueIds.includes(id));
      } else {
        return [...prev, gallery.id];
      }
    });
  };

  useEffect(() => {
    if (skipNextRouteOptRef.current) {
      skipNextRouteOptRef.current = false;
      return;
    }
    const hasCustomStart = Boolean(originLocation && originLocation.lat !== 0);
    const minRequired = hasCustomStart ? 1 : 2;
    if (selectedGalleries.length >= minRequired) {
      runRouteOptimization(
        travelMode,
        routeResult?.isRoundTrip ?? false,
        routeResult?.trafficCondition || 'peak',
        startGalleryId,
        endGalleryId,
        originLocation
      );
    } else {
      setRouteResult(null);
    }
  }, [selectedGalleryIds, routeKey, originLocation, travelMode]);

  const putBackIfLeftOut = (id: number) => {
    if (setAsideGalleries.some((a) => a.gallery.id === id)) setRouteAnywayIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleSetStartGallery = (id: number) => {
    const venueGallery = galleries.find((g) => g.id === id);
    const siblingIds = venueGallery?.siblingSpaces?.map((s) => s.id) || [];
    const allVenueIds = [id, ...siblingIds];
    const matchingSelectedId = selectedGalleryIds.find((sid) => allVenueIds.includes(sid)) || id;

    setStartGalleryId(matchingSelectedId);
    putBackIfLeftOut(matchingSelectedId); // starting from a left-out gallery asks for it
    if (endGalleryId === matchingSelectedId) setEndGalleryId(null);
    runRouteOptimization(
      routeResult?.mode || 'driving',
      routeResult?.isRoundTrip ?? false,
      routeResult?.trafficCondition || 'peak',
      matchingSelectedId,
      endGalleryId === matchingSelectedId ? null : endGalleryId,
      originLocation
    );
  };

  const handleSetEndGallery = (id: number) => {
    setEndGalleryId(id);
    if (startGalleryId === id) setStartGalleryId(null);
    runRouteOptimization(
      routeResult?.mode || 'driving',
      routeResult?.isRoundTrip ?? false,
      routeResult?.trafficCondition || 'peak',
      startGalleryId === id ? null : startGalleryId,
      id,
      originLocation
    );
  };

  const handleReverseRoute = async () => {
    if (!routeResult || routeResult.orderedGalleries.length < 2) return;
    const reversed = [...routeResult.orderedGalleries].reverse();
    setIsOptimizing(true);
    try {
      const newResult = await calculateFixedRoute(reversed, {
        mode: routeResult.mode,
        isRoundTrip: routeResult.isRoundTrip,
        trafficCondition: routeResult.trafficCondition,
        customStart: routeResult.originPoint,
        locale
      });
      setRouteResult(newResult);
      setStartGalleryId(reversed[0].id);
      setEndGalleryId(reversed[reversed.length - 1].id);
    } catch (e) {
      console.warn('Reverse route note:', e);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleMoveStop = async (fromIdx: number, toIdx: number) => {
    if (!routeResult) return;
    const list = [...routeResult.orderedGalleries];
    if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);

    setIsOptimizing(true);
    try {
      const newResult = await calculateFixedRoute(list, {
        mode: routeResult.mode,
        isRoundTrip: routeResult.isRoundTrip,
        trafficCondition: routeResult.trafficCondition,
        customStart: routeResult.originPoint,
        locale
      });
      setRouteResult(newResult);
      setStartGalleryId(list[0].id);
      setEndGalleryId(list[list.length - 1].id);
    } catch (e) {
      console.warn('Move stop note:', e);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleResetAutoOrder = () => {
    setStartGalleryId(null);
    setEndGalleryId(null);
    runRouteOptimization(
      routeResult?.mode || 'driving',
      routeResult?.isRoundTrip ?? false,
      routeResult?.trafficCondition || 'peak',
      null,
      null,
      originLocation
    );
  };

  const handleClearAll = () => {
    // A cleared plan starts from today again (the day control is hidden until there is a route).
    plannedTrafficRef.current = null;
    dayBeforeTourRef.current = null;
    visitRef.current = NOW_CHOICE;
    setVisit(NOW_CHOICE);
    setTourSource((from) => sourceAfterEdit(from, myTour.ids.length, 0));
    setSelectedGalleryIds([]);
    setStartGalleryId(null);
    setEndGalleryId(null);
    setRouteResult(null);
    try {
      localStorage.setItem(STORAGE_KEYS.SELECTED_IDS, JSON.stringify([]));
      localStorage.removeItem(STORAGE_KEYS.ORDERED_IDS);
      localStorage.removeItem(STORAGE_KEYS.START_ID);
      localStorage.removeItem(STORAGE_KEYS.END_ID);
    } catch {}
    showToast(
      isEn ? 'Itinerary Cleared' : 'برنامه سفر پاک شد',
      isEn
        ? 'All galleries have been removed from your route.'
        : 'تمام نگارخانه‌ها از برنامه گشت شما خارج شدند.',
      'info',
      3000
    );
  };

  // Deep link: ?tour=<route>&mode=walk|drive opens the curated road map on that route
  // (used by QR codes, channel posts and ambassador links; utm_* stays in the URL for analytics).
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current || galleries.length === 0) return;
    let tourKey: string | null = null;
    let modeParam: string | null = null;
    let sharedIdsParam: string | null = null;
    let sharedAnyParam: string | null = null;
    let sharedVisit: VisitChoice | null = null;
    try {
      const params = new URLSearchParams(window.location.search);
      tourKey = params.get('tour');
      modeParam = params.get('mode');
      sharedIdsParam = params.get('g');
      sharedAnyParam = params.get('any');
      sharedVisit = visitFromQuery(params.get('day'), params.get('hour'));
    } catch {
      return;
    }
    // Once a deep link is applied, drop g/tour/mode from the address so a refresh keeps the
    // user's own changes instead of re-applying the link (user report, 17 Azar). utm_* stays.
    const stripDeepLinkParams = () => {
      try {
        const url = new URL(window.location.href);
        ['g', 'any', 'day', 'hour', 'tour', 'mode'].forEach((k) => url.searchParams.delete(k));
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      } catch {}
    };
    // Shared route: ?g=<id>,<id>,... (from «ارسال مسیر برای همراه»)
    if (!tourKey && sharedIdsParam) {
      deepLinkHandledRef.current = true;
      stripDeepLinkParams();
      const known = new Set(galleries.map((g) => g.id));
      const ids = Array.from(
        new Set(
          sharedIdsParam
            .split(/[,.\s]+/)
            .map((v) => parseInt(v, 10))
            .filter((n) => Number.isFinite(n) && known.has(n))
        )
      ).slice(0, 20);
      if (ids.length === 0) return;
      const sharedMode = modeParam === 'walk' || modeParam === 'walking' ? 'walking' : modeParam === 'drive' || modeParam === 'driving' ? 'driving' : null;
      if (sharedMode) setTravelMode(sharedMode);
      if (sharedVisit) {
        visitRef.current = sharedVisit;
        plannedTrafficRef.current = trafficFor(sharedVisit);
        setVisit(sharedVisit);
      }
      setTourSource('ready');
      setSelectedGalleryIds(ids);
      setRouteAnywayIds((sharedAnyParam || '').split(',').map(Number).filter((n) => ids.includes(n)));
      setStartGalleryId(ids[0]);
      setEndGalleryId(null);
      track('shared_route_opened', { stops_count: ids.length, mode: sharedMode || 'default' });
      // Show the route right away (on mobile the list tab hid it until «مسیریابی بهینه» was pressed).
      setMobileActiveTab('map');
      setTimeout(() => {
        document.getElementById('route-summary-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 900);
      const kept = myTourNote(ids);
      showToast(
        kept ? kept.trim() : isEn ? 'A friend shared this route' : 'مسیری که برایت فرستاده شده باز شد',
        (isEn
          ? `A tour with ${ids.length} galleries is open.`
          : `گشتی با ${toPersianDigits(ids.length)} گالری باز شد.`),
        'info',
        4000
      );
      return;
    }
    if (!tourKey) return;
    deepLinkHandledRef.current = true;
    stripDeepLinkParams();
    const safeKey = tourKey.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    if (!safeKey) return;
    const mode: 'driving' | 'walking' | null =
      modeParam === 'walk' || modeParam === 'walking'
        ? 'walking'
        : modeParam === 'drive' || modeParam === 'driving'
        ? 'driving'
        : null;
    if (mode) setTravelMode(mode);
    setActiveCuratedRouteId(safeKey);
    setIsCuratedModalOpen(true);
    track('deep_link_opened', { tour_key: safeKey, mode: mode || 'default' });
  }, [galleries.length]);

  // A ready tour of a coming opening night moves the visit to that day, and back again for the
  // next tour. Returns the line the toast adds when the day changed.
  const planForTour = (stops: Gallery[]): string => {
    const own = dayBeforeTourRef.current ?? visitRef.current;
    const next = dayWhenOpen(stops, own);
    dayBeforeTourRef.current = next === own ? null : own;
    plannedTrafficRef.current = trafficFor(next);
    if (next === visitRef.current) return '';
    const moved = effectiveDay(next) !== effectiveDay(visitRef.current);
    visitRef.current = next;
    setVisit(next);
    if (!moved) return '';
    const label = visitDayLabel(effectiveDay(next), isEn);
    return isEn ? ` Visit day: ${label}.` : ` روز بازدید: ${label}.`;
  };

  const myTourNote = (next: number[]): string => {
    const mine = readMyTour(localStorage);
    if (!mine.ids.length || sameStops(mine.ids, next)) return '';
    return isEn ? ' Your own tour is under «My tour».' : ' گشت خودت در «گشت من» ماند.';
  };

  const myTourStops = myTour.ids.map((id) => galleries.find((g) => g.id === id)).filter((g): g is Gallery => !!g);

  const restoreMyTour = () => {
    if (tourSource === 'mine' && sameStops(myTour.ids, selectedGalleryIds)) return;
    // A ready tour may have moved the visit day: go back to the visitor's own, never pick another.
    const ownDay = dayBeforeTourRef.current;
    if (ownDay) {
      dayBeforeTourRef.current = null;
      plannedTrafficRef.current = trafficFor(ownDay);
      visitRef.current = ownDay;
      setVisit(ownDay);
    }
    const ids = [...myTour.ids];
    const mode = myTour.mode ?? travelMode;
    const order = myTour.order
      .map((id) => myTourStops.find((g) => g.id === id))
      .filter((g): g is Gallery => !!g);
    const eligible = splitForRoute(myTourStops, new Set(myTour.anyway), visitDate(visitRef.current)).route;
    // Keep the saved order when it still covers exactly today's stops; otherwise order afresh.
    const keepOrder = order.length >= 2 && sameStops(order.map((g) => g.id), eligible.map((g) => g.id));
    skipNextRouteOptRef.current = keepOrder;
    setTourSource('mine');
    setTravelMode(mode);
    setSelectedGalleryIds(ids);
    setRouteAnywayIds(myTour.anyway);
    setStartGalleryId(myTour.start);
    setEndGalleryId(myTour.end);
    setActiveCuratedRouteId(null);
    if (keepOrder) {
      setRouteResult(null);
      calculateFixedRoute(order, {
        mode,
        isRoundTrip: myTour.round,
        locale,
        customStart: originLocation && originLocation.lat !== 0 ? { name: originLocation.name, lat: originLocation.lat, lng: originLocation.lng } : undefined
      }).then((res) => {
        if (selectedIdsRef.current === ids) setRouteResult(res);
      }).catch(() => {});
    }
    noteRouteUser();
    track('my_tour_restored', { stops_count: myTourStops.length });
    showToast(
      isEn ? 'Your tour is back' : 'گشت خودت برگشت',
      isEn ? `${myTourStops.length} galleries.` : `${toPersianDigits(myTourStops.length)} گالری.`,
      'success',
      3000
    );
  };

  const handleSelectCuratedTour = useCallback(
    (tour: PersianCuratedTour, overrideTravelMode?: 'driving' | 'walking') => {
      skipNextRouteOptRef.current = true;
      const modeToUse = overrideTravelMode || travelMode;
      if (overrideTravelMode && overrideTravelMode !== travelMode) {
        setTravelMode(overrideTravelMode);
      }
      setTourSource('ready');
      setSelectedGalleryIds([...tour.galleryIds]);
      setStartGalleryId(tour.galleryIds[0] || null);
      setEndGalleryId(tour.galleryIds[tour.galleryIds.length - 1] || null);
      const theme = getTourColorTheme(tour.id + ' ' + tour.titleFa + ' ' + tour.neighborhoodFa);
      setActiveCuratedRouteId(theme.routeId);
      track('curated_tour_clicked', { tour_id: tour.id, mode: modeToUse, stops_count: tour.galleryIds.length, source: 'list' });
      noteRouteUser();

      const matching = tour.galleryIds
        .map((id) => galleries.find((g) => g.id === id))
        .filter((g): g is Gallery => !!g);
      const dayNote = planForTour(matching);

      showToast(
        isEn ? `Curated Tour "${tour.title}" Selected` : `گشت آماده «${tour.titleFa}» انتخاب شد`,
        (isEn
          ? `${tour.galleryIds.length} galleries of this route are selected.`
          : `${toPersianDigits(tour.galleryIds.length)} گالری این مسیر انتخاب شد.`) + myTourNote(tour.galleryIds) + dayNote,
        'info',
        4000
      );

      if (matching.length >= 2) {
        runRouteOptimization(
          modeToUse,
          false,
          'peak',
          tour.galleryIds[0] || null,
          tour.galleryIds[tour.galleryIds.length - 1] || null,
          originLocation,
          matching
        );
      }
    },
    [travelMode, galleries, originLocation, isEn]
  );

  const handleTravelModeChange = useCallback(
    (newMode: 'driving' | 'walking') => {
      setTravelMode(newMode);

      // Check whether current selected galleries correspond to any curated tour
      const drivingTours = getCuratedToursByMode(galleries, curatedTourMode, 'driving', locale, visitDate(visitRef.current));
      const currentDrivingTour = drivingTours.find(
        (t) =>
          t.galleryIds.length > 0 &&
          t.galleryIds.length === selectedGalleryIds.length &&
          t.galleryIds.every((id) => selectedGalleryIds.includes(id))
      );

      if (newMode === 'walking') {
        const walkingTours = getCuratedToursByMode(galleries, curatedTourMode, 'walking', locale, visitDate(visitRef.current));

        if (currentDrivingTour) {
          // Find matching walkable tour or subset (e.g. Elahiyeh 3 instead of 4)
          const matchingWalkingTour = walkingTours.find(
            (t) =>
              t.id === currentDrivingTour.id ||
              (t.galleryIds.length > 0 && t.galleryIds.every((id) => currentDrivingTour.galleryIds.includes(id)))
          );

          if (matchingWalkingTour) {
            handleSelectCuratedTour(matchingWalkingTour, 'walking');
            return;
          }

          // If current tour is unwalkable (e.g. Niavaran across highway or Laleh),
          // auto-switch to the premier walkable tour (Karimkhan)
          if (walkingTours.length > 0) {
            handleSelectCuratedTour(walkingTours[0], 'walking');
            return;
          }
        } else {
          // If custom selection matches any walking tour exactly
          const matchingWalkingTour = walkingTours.find(
            (t) =>
              t.galleryIds.length > 0 &&
              t.galleryIds.length === selectedGalleryIds.length &&
              t.galleryIds.every((id) => selectedGalleryIds.includes(id))
          );
          if (matchingWalkingTour) {
            handleSelectCuratedTour(matchingWalkingTour, 'walking');
            return;
          }
        }
      } else {
        // Switching to driving mode
        // If current tour was a trimmed walking tour (e.g. Elahiyeh 3), restore full driving tour (Elahiyeh 4)
        const walkingTours = getCuratedToursByMode(galleries, curatedTourMode, 'walking', locale, visitDate(visitRef.current));
        const currentWalkingTour = walkingTours.find(
          (t) =>
            t.galleryIds.length > 0 &&
            t.galleryIds.length === selectedGalleryIds.length &&
            t.galleryIds.every((id) => selectedGalleryIds.includes(id))
        );

        if (currentWalkingTour) {
          const matchingDrivingTour = drivingTours.find(
            (t) =>
              t.id === currentWalkingTour.id ||
              currentWalkingTour.galleryIds.every((id) => t.galleryIds.includes(id))
          );
          if (matchingDrivingTour) {
            handleSelectCuratedTour(matchingDrivingTour, 'driving');
            return;
          }
        }
      }

      if (selectedGalleries.length >= 2) {
        runRouteOptimization(
          newMode,
          routeResult?.isRoundTrip ?? false,
          routeResult?.trafficCondition || 'peak',
          startGalleryId,
          endGalleryId,
          originLocation
        );
      }
    },
    [
      galleries,
      curatedTourMode,
      locale,
      selectedGalleryIds,
      selectedGalleries.length,
      routeResult,
      startGalleryId,
      endGalleryId,
      originLocation,
      handleSelectCuratedTour
    ]
  );

  const galleryOrderMap = useMemo(() => {
    const map = new Map<number, number>();
    if (routeResult) {
      routeResult.orderedGalleries.forEach((g, idx) => {
        map.set(g.id, idx + 1);
      });
    }
    return map;
  }, [routeResult]);

  const hasCustomOrigin = Boolean(originLocation && originLocation.lat !== 0);
  const minRequired = hasCustomOrigin ? 1 : 2;
  const canOptimize = routeGalleries.length >= minRequired;

  // The map sits above both lists: switching the tab alone leaves a visitor who is deep in the route looking at the same spot.
  const showMapTab = useCallback(() => {
    setMobileActiveTab('map');
    setTimeout(() => {
      document.getElementById('map-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, [setMobileActiveTab]);

  const showListTab = useCallback(() => {
    if (tabRef.current === 'catalog') return;
    setMobileActiveTab('catalog');
    const saved = listScrollRef.current;
    setTimeout(() => {
      if (saved === null) listToolbarRef.current?.scrollIntoView({ block: 'start' });
      else window.scrollTo({ top: saved });
    }, 60);
  }, [setMobileActiveTab]);

  const handleOptimizeClick = useCallback(async () => {
    if (!canOptimize || isOptimizing) return;

    setMobileActiveTab('map');
    const res = await runRouteOptimization();
    const count = res?.orderedGalleries.length || routeGalleries.length;

    showToast(
      isEn ? 'Optimal Route Calculated' : 'مسیریابی بهینه برای گشت شما انجام شد',
      isEn
        ? `Optimal path computed across ${count} ${count === 1 ? 'gallery' : 'galleries'} using traffic and shortest distance.`
        : `مسیر بهینه برای ${toPersianDigits(count)} نگارخانه بر اساس ترافیک و کمترین مسافت محاسبه شد.`
    );

    setTimeout(() => {
      const el = document.getElementById('route-summary-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
  }, [canOptimize, isOptimizing, runRouteOptimization, routeGalleries.length, showToast, setMobileActiveTab, isEn]);

  const handleGoToRouteSummary = useCallback(() => {
    if (selectedGalleries.length === 0) return;

    if (canOptimize && !routeResult) {
      handleOptimizeClick();
      return;
    }
    setMobileActiveTab('map');

    setTimeout(() => {
      const el = document.getElementById('route-summary-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  }, [canOptimize, routeResult, selectedGalleries.length, handleOptimizeClick, setMobileActiveTab]);

  return (
    <div dir={dir} className="min-h-screen bg-[#f3f5f8] dark:bg-[#12151e] text-stone-800 dark:text-stone-100 flex flex-col font-sans transition-colors duration-200 overflow-x-clip">
      {/* Top Bar (Claymorphic with Stickdazzle Palette, Fully Responsive) */}
      <Header
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        onTriggerInstall={() => setPwaInstallTrigger((prev) => prev + 1)}
        isStandalone={isStandalone}
      />

      {/* Operational Ribbon */}
      <div className="bg-[#e4ebf5] dark:bg-[#161a24] text-stone-700 dark:text-stone-300 py-2.5 sm:py-3 border-b border-[#E1E1E1] dark:border-stone-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 font-medium">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-3 h-3 rounded-full bg-[#F76B1C] inline-block shadow-sm shrink-0"></span>
            <span className="text-sm sm:text-base font-medium truncate">
              {isEn ? (
                <>
                  <strong>{totalWithPosters} Live Exhibitions</strong> across {galleries.length} Tehran galleries
                </>
              ) : (
                <>
                  <strong>{toPersianDigits(totalWithPosters)} نمایشگاه جاری</strong> از میان {toPersianDigits(galleries.length)} نگارخانه فعال در تهران
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Layout */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* Search lives at the very top (bug-hunt report, 10 Dey 1405): typing jumps to the list. */}
        <div className="clay-card p-2.5 sm:p-3 bg-white dark:bg-[#181d27] border border-[#E1E1E1] dark:border-stone-800">
        <div className="relative">
          <Search className="w-5 h-5 text-[#10335e] dark:text-[#A3C2E4] absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={
              isEn
                ? 'Search artist, show, or gallery...'
                : 'جستجوی هنرمند، نمایشگاه، گالری'
            }
            value={searchQuery}
            onChange={(e) => handleTopSearchChange(e.target.value)}
            className={`clay-input clay-track w-full ps-12 ${searchQuery ? 'pe-16' : 'pe-4'} py-3 bg-[#f6f8fb] dark:bg-[#141822] text-sm sm:text-base placeholder:text-stone-400 focus:outline-none text-[#1d2d4c] dark:text-white transition-all font-medium border border-[#E1E1E1]/50 rounded-2xl`}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute end-3 top-1/2 -translate-y-1/2 text-sm text-[#F76B1C] hover:text-[#de5508] font-bold whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Clear' : 'پاک کردن'}
            </button>
          )}
        </div>
        </div>

        {/* Editorial Claymorphic Banner */}
        <section className="clay-card p-3.5 sm:p-6 bg-white dark:bg-[#181d27] border border-[#E1E1E1] dark:border-stone-800">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-[#1d2d4c] dark:text-white leading-snug">
                {isEn ? 'Discover the Best Art Gallery Route in Tehran' : 'بهترین مسیر آرت‌گشت در تهران'}
              </h1>
              <p className="text-sm sm:text-md text-stone-600 dark:text-stone-300 mt-1.5 leading-relaxed">
                {isEn
                  ? 'Tap "Add to Tour" on any gallery below or pick a curated route—Art Gasht optimizes the stop order around gallery hours and Tehran traffic.'
                  : 'گالری‌ها را با «افزودن به گشت» انتخاب کن یا یکی از گشت‌های آماده‌ی زیر را بزن؛ آرت‌گشت ترتیب بهینه را با ساعت کار گالری‌ها و ترافیک تهران پیدا می‌کند.'}
              </p>
            </div>
            {/* گشت‌های آماده: قبلاً یک کارت جدا بالای همین کارت بود */}
            <button
              type="button"
              onClick={() => setIsCuratedModalOpen(true)}
              className="clay-button clay-orange text-white px-4 py-2.5 text-sm font-bold flex items-center justify-center gap-2 rounded-full shadow-sm hover:brightness-105 active:scale-95 transition-all shrink-0 cursor-pointer w-full sm:w-auto whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-white stroke-[2.2] shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Curated Routes on Map' : 'گشت‌های آماده روی نقشه'}</span>
            </button>
          </div>

          {/* Quick Tour Presets: filters on one row, tours on another (user report, 17 Azar) */}
          <div className="mt-3 pt-3 border-t border-[#E1E1E1] dark:border-stone-800 flex flex-col gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-stone-500 dark:text-stone-400 w-full sm:w-auto">
              {isEn ? 'Curated routes:' : 'تنظیم گشت‌های آماده:'}
            </span>
            {/* Mode Switcher Pill (Authentic Claymorphic Segmented Control) */}
            <div className="flex items-center p-1 rounded-full bg-[#eaedf4] dark:bg-[#121620] border border-[#d2d9e6] dark:border-[#262f40] shadow-inner text-xs sm:text-xs font-bold shrink-0 me-1">
              <button
                type="button"
                onClick={() => setCuratedTourMode('openings-only')}
                className={`px-3.5 py-1.5 rounded-full transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  curatedTourMode === 'openings-only'
                    ? 'bg-white dark:bg-gradient-to-b dark:from-[#252e40] dark:to-[#1a2130] text-[#3D5B99] dark:text-white shadow-sm dark:shadow-md border border-black/5 dark:border-white/10'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
                title={isEn ? 'The ready-made routes below include only galleries with an opening this week. The gallery list is not filtered.' : 'گشت‌های آمادهٔ پایین فقط گالری‌هایی را دارند که این هفته افتتاحیه دارند. فهرست گالری‌ها فیلتر نمی‌شود.'}
              >
                <Flame className={`w-3.5 h-3.5 shrink-0 ${curatedTourMode === 'openings-only' ? 'text-[#F76B1C]' : 'text-stone-400 dark:text-stone-500'}`} />
                <span>{isEn ? "This week's openings" : 'افتتاحیه‌های این هفته'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCuratedTourMode('all-active')}
                className={`px-3.5 py-1.5 rounded-full transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  curatedTourMode === 'all-active'
                    ? 'bg-white dark:bg-gradient-to-b dark:from-[#252e40] dark:to-[#1a2130] text-[#1856C7] dark:text-[#93c5fd] shadow-sm dark:shadow-md border border-black/5 dark:border-white/10'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
                title={isEn ? 'The ready-made routes below include every gallery with a show on now. The gallery list is not filtered.' : 'گشت‌های آمادهٔ پایین همهٔ گالری‌هایی را دارند که الان نمایشگاه دارند. فهرست گالری‌ها فیلتر نمی‌شود.'}
              >
                <Sparkles className={`w-3.5 h-3.5 shrink-0 ${curatedTourMode === 'all-active' ? 'text-[#1856C7] dark:text-[#93c5fd]' : 'text-stone-400 dark:text-stone-500'}`} />
                <span>{isEn ? 'All shows on now' : 'همهٔ نمایشگاه‌های باز'}</span>
              </button>
            </div>

            {/* Travel Mode Switcher Pill (با خودرو vs پیاده‌روی) */}
            <div className="flex items-center p-1 rounded-full bg-[#eaedf4] dark:bg-[#121620] border border-[#d2d9e6] dark:border-[#262f40] shadow-inner text-xs sm:text-xs font-bold shrink-0 me-1">
              <button
                type="button"
                onClick={() => handleTravelModeChange('driving')}
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  travelMode === 'driving'
                    ? 'bg-white dark:bg-gradient-to-b dark:from-[#252e40] dark:to-[#1a2130] text-[#3D5B99] dark:text-[#A3C2E4] shadow-sm dark:shadow-md border border-black/5 dark:border-white/10'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
                title={isEn ? 'Driving routes showing all Tehran district tours' : 'مسیریابی سواره و نمایش تمام گشت‌های محله‌ای'}
              >
                <Car className="w-3.5 h-3.5 shrink-0 text-[#3D5B99]" />
                <span>{isEn ? 'Drive' : 'با خودرو'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleTravelModeChange('walking')}
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  travelMode === 'walking'
                    ? 'bg-white dark:bg-gradient-to-b dark:from-[#252e40] dark:to-[#1a2130] text-[#F76B1C] dark:text-[#ff9d66] shadow-sm dark:shadow-md border border-black/5 dark:border-white/10'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
                title={isEn ? 'Strictly walkable tours with short hops and no highway crossings' : 'فقط گشت‌های کاملاً پیاده با فواصل کوتاه و بدون عبور از بزرگراه'}
              >
                <Footprints className="w-3.5 h-3.5 shrink-0 text-[#F76B1C]" />
                <span>{isEn ? 'Walk' : 'پیاده‌روی'}</span>
              </button>
            </div>

          </div>

          <div className="flex items-center gap-2 flex-wrap pt-2.5 border-t border-dashed border-[#d2d9e6] dark:border-stone-700">
            <span className="text-xs font-bold text-stone-500 dark:text-stone-400 w-full sm:w-auto">
              {isEn ? 'Curated tours (pick one):' : 'گشت‌های آماده (یکی را بزن):'}
            </span>

            {/* The visitor's own tour, first, in the same shape as the ready ones */}
            {myTourStops.length > 0 && (() => {
              const theme = TOUR_COLOR_THEMES['beheshti-motahari'];
              const isSelected = sameStops(myTour.ids, selectedGalleryIds);
              return (
                <button
                  type="button"
                  onClick={restoreMyTour}
                  aria-pressed={isSelected}
                  style={
                    isSelected
                      ? { backgroundColor: theme.activeBg, color: theme.activeText, borderColor: theme.activeBorder, boxShadow: `0 4px 14px -2px ${theme.activeGlow}` }
                      : isDarkMode
                      ? { backgroundColor: theme.bgDark, color: theme.textDark, borderColor: theme.borderDark }
                      : { backgroundColor: theme.bg, color: theme.text, borderColor: theme.border }
                  }
                  className="clay-button text-xs sm:text-sm px-3.5 py-1.5 font-bold transition-all hover:scale-105 active:scale-95 flex items-center gap-1.5 rounded-full border outline-none focus:outline-none cursor-pointer whitespace-nowrap"
                >
                  <UserRound className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'My tour' : 'گشت من'}</span>
                  <span className="text-xs font-bold font-sans" style={{ opacity: isSelected ? 0.9 : 0.7 }}>
                    <bdi>({isEn ? myTourStops.length : toPersianDigits(myTourStops.length)})</bdi>
                  </span>
                </button>
              );
            })()}

            {/* Tour buttons for current mode */}
            {currentCuratedTours.length > 0 ? (
              currentCuratedTours.map((tour) => {
                const theme = getTourColorTheme(tour.id + ' ' + tour.titleFa + ' ' + tour.neighborhoodFa);
                const isSelected =
                  tour.galleryIds.length > 0 &&
                  tour.galleryIds.length === selectedGalleryIds.length &&
                  tour.galleryIds.every((id) => selectedGalleryIds.includes(id));
                const shortLabel = getShortCuratedTourTitle(tour, isEn);

                return (
                  <button
                    key={tour.id}
                    type="button"
                    onClick={() => handleSelectCuratedTour(tour)}
                    style={
                      isSelected
                        ? {
                            backgroundColor: theme.activeBg,
                            color: theme.activeText,
                            borderColor: theme.activeBorder,
                            boxShadow: `0 4px 14px -2px ${theme.activeGlow}`
                          }
                        : isDarkMode
                        ? {
                            backgroundColor: theme.bgDark,
                            color: theme.textDark,
                            borderColor: theme.borderDark
                          }
                        : {
                            backgroundColor: theme.bg,
                            color: theme.text,
                            borderColor: theme.border
                          }
                    }
                    className="clay-button text-xs sm:text-sm px-3.5 py-1.5 font-bold transition-all hover:scale-105 active:scale-95 flex items-center gap-1.5 rounded-full border outline-none focus:outline-none cursor-pointer whitespace-nowrap"
                    title={
                      isEn
                        ? `${tour.title} (${tour.galleryIds.length} galleries · hops under ${tour.maxHopKm || 1.5} km)`
                        : `${tour.titleFa} (${toPersianDigits(tour.galleryIds.length)} گالری - فاصله ایستگاه‌ها زیر ${toPersianDigits(tour.maxHopKm || 1.5)} کم)`
                    }
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0 transition-transform"
                      style={{
                        backgroundColor: isSelected ? theme.activeDot : theme.dot
                      }}
                    />
                    <span>{shortLabel}</span>
                    <span
                      className="text-xs font-bold font-sans"
                      style={{ opacity: isSelected ? 0.9 : 0.7 }}
                    >
                      <bdi>({isEn ? tour.galleryIds.length : toPersianDigits(tour.galleryIds.length)})</bdi>
                    </span>
                  </button>
                );
              })
            ) : (
              <button
                type="button"
                onClick={() => setCuratedTourMode('all-active')}
                className="clay-button text-xs sm:text-sm px-3.5 py-1.5 font-bold transition-all hover:scale-105 active:scale-95 flex items-center gap-1.5 rounded-full border border-[#1856C7]/25 dark:border-[#93c5fd]/25 text-[#1856C7] dark:text-[#93c5fd] bg-blue-50/70 dark:bg-[#1a2232]/70 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Show All Active Exhibition Tours' : 'نمایش مسیرهای همه نمایشگاه‌های فعال'}</span>
              </button>
            )}
          </div>
          </div>
        </section>

        {/* Mobile Web App View Switcher (Visible on screens < lg, sticky) */}
        <div className="sticky-bars lg:hidden sticky top-20 sm:top-22 md:top-24 [@media(max-height:500px)]:top-0 z-30 bg-[#f3f5f8]/95 dark:bg-[#12151e]/95 backdrop-blur-md px-2.5 sm:px-3 py-2 border-y border-[#E1E1E1] dark:border-stone-800 flex items-stretch gap-2 rounded-2xl shadow-xs">
          <button
            type="button"
            onClick={showListTab}
            className={`flex-1 h-12 min-h-[48px] px-2 sm:px-3 text-xs sm:text-sm font-bold rounded-full flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
              mobileActiveTab === 'catalog'
                ? 'clay-darkblue text-white shadow-sm'
                : 'clay-base text-stone-600 dark:text-stone-300'
            }`}
          >
            <Palette className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">
              {isEn
                ? `Exhibitions (${filteredGalleries.length})`
                : <>فهرست نمایشگاه‌ها <bdi className="font-sans">({toPersianDigits(filteredGalleries.length)})</bdi></>}
            </span>
          </button>
          <button
            type="button"
            onClick={showMapTab}
            className={`flex-1 h-12 min-h-[48px] px-2 sm:px-3 text-xs sm:text-sm font-bold rounded-full flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
              mobileActiveTab === 'map'
                ? 'clay-orange text-white shadow-sm'
                : 'clay-base text-stone-600 dark:text-stone-300'
            }`}
          >
            <MapIcon className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">
              {isEn
                ? `Map & Route (${selectedGalleries.length})`
                : <>نقشه و مسیر <bdi className="font-sans">({toPersianDigits(selectedGalleries.length)})</bdi></>}
            </span>
          </button>
        </div>

        {/* FULL-WIDTH IMMERSIVE MAP (Desktop, Tablet & Mobile) */}
        <section
          id="map-section"
          className={`scroll-under-bars w-full ${mobileActiveTab === 'catalog' ? 'hidden lg:block' : 'block'}`}
        >
          <div className="h-[420px] sm:h-[480px] lg:h-[400px] w-full rounded-2xl overflow-hidden border border-[#E1E1E1] dark:border-stone-800 shadow-md">
            {(isMapActive && (isDesktop || mobileActiveTab === 'map')) ? (
              <Suspense
                fallback={
                  <div className="w-full h-full bg-[#f4f7fb] dark:bg-[#121620] animate-pulse flex flex-col items-center justify-center gap-2 text-stone-400">
                    <MapIcon className="w-7 h-7 text-[#10335e] dark:text-[#60a5fa] animate-bounce" />
                    <span className="text-xs font-bold text-[#10335e] dark:text-stone-300">
                      {isEn ? 'Loading interactive Tehran map...' : 'در حال بارگذاری نقشه تعاملی تهران...'}
                    </span>
                  </div>
                }
              >
                <InteractiveMap
                  galleries={galleries}
                  selectedGalleries={selectedGalleries}
                  routeResult={routeResult}
                  onToggleGallery={handleToggleGallery}
                  onSelectForDetails={(g) => setActiveModalGallery(g)}
                  onSetStartGallery={handleSetStartGallery}
                  activeGalleryId={highlightedGalleryId}
                  isDarkMode={isDarkMode}
                  onShowToast={showToast}
                />
              </Suspense>
            ) : (
              <div
                onClick={() => setIsMapActive(true)}
                className="w-full h-full bg-[#f4f7fb] dark:bg-[#121620] flex flex-col items-center justify-center gap-2 text-stone-400 cursor-pointer group p-4 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-white dark:bg-stone-800 shadow-sm flex items-center justify-center transition-transform group-hover:scale-110">
                  <MapIcon className="w-6 h-6 text-[#10335e] dark:text-[#60a5fa]" />
                </div>
                <span className="text-xs font-bold text-[#10335e] dark:text-stone-200">
                  {isEn ? 'Interactive Map of Tehran Galleries' : 'نقشه تعاملی گالری‌های تهران'}
                </span>
                <span className="text-2xs text-stone-400">
                  {isEn
                    ? isDesktop
                      ? 'Click or scroll to load the interactive map'
                      : 'Map activates on the Map & Route tab'
                    : isDesktop
                    ? 'جهت بارگذاری سریع نقشه کلیک کنید یا صفحه را پیمایش نمایید'
                    : 'نقشه در تب «نقشه و مسیر» فعال می‌شود'}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* 2-COLUMN SECTION BELOW MAP: Catalog & Route Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* START COLUMN: Gallery Directory, Search & Cards (7 cols on lg) */}
          <section className={`lg:col-span-7 flex flex-col space-y-4 sm:space-y-5 ${mobileActiveTab === 'map' ? 'hidden lg:flex' : 'flex'}`}>
            {/* Filter Toolbar (search is at the top of the page) */}
            <div ref={listToolbarRef} className="scroll-under-bars clay-card p-3.5 sm:p-4.5 bg-white dark:bg-[#181d27] border border-[#E1E1E1] dark:border-stone-800 space-y-3">
              {/* View filter tabs & Controls (Authentic Claymorphic Segmented Control) */}
              <div className="space-y-2.5 w-full">
                {/* 1. Sleek Claymorphic Segmented Control: 3 tabs on one line, no scroll, authentic Clay style */}
                <div className="clay-card clay-track p-1.5 flex items-center gap-1.5 bg-[#f0f3f8] dark:bg-stone-900 w-full border border-[#E1E1E1] dark:border-stone-800 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setGalleryFilterTab('this-week')}
                    className={`flex-1 py-2 sm:py-2.5 px-1.5 sm:px-2 rounded-full font-bold transition-all flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap text-xs sm:text-sm text-center ${
                      galleryFilterTab === 'this-week'
                        ? 'clay-button clay-base text-[#F76B1C] shadow-sm'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    <Flame className={`w-4 h-4 shrink-0 hidden sm:block ${galleryFilterTab === 'this-week' ? 'text-[#F76B1C]' : 'text-amber-500'}`} />
                    {isEn ? (
                      <span>{openingsAreThisWeek ? 'This Week' : 'Latest Openings'}</span>
                    ) : (
                      <>
                        <span className="hidden sm:inline">{openingsAreThisWeek ? 'افتتاحیه‌های این هفته' : 'آخرین افتتاحیه‌ها'}</span>
                        <span className="sm:hidden">{openingsAreThisWeek ? 'این هفته' : 'تازه‌ها'}</span>
                      </>
                    )}
                    <span className="text-xs sm:text-sm font-bold font-sans opacity-80">
                      <bdi>({isEn ? totalThisWeek : toPersianDigits(totalThisWeek)})</bdi>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGalleryFilterTab('all-active')}
                    className={`flex-1 py-2 sm:py-2.5 px-1.5 sm:px-2 rounded-full font-bold transition-all flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap text-xs sm:text-sm text-center ${
                      galleryFilterTab === 'all-active'
                        ? 'clay-button clay-base text-[#10335e] dark:text-[#A3C2E4] shadow-sm'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    <Palette className="w-4 h-4 shrink-0 hidden sm:block" />
                    {isEn ? (
                      <>
                        <span className="hidden sm:inline">Active Shows</span>
                        <span className="sm:hidden">Active</span>
                      </>
                    ) : (
                      <>
                        <span className="hidden sm:inline">نمایشگاه‌های جاری</span>
                        <span className="sm:hidden">جاری</span>
                      </>
                    )}
                    <span className="text-xs sm:text-sm font-bold font-sans opacity-80">
                      <bdi>({isEn ? totalWithPosters : toPersianDigits(totalWithPosters)})</bdi>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGalleryFilterTab('all')}
                    className={`flex-1 py-2 sm:py-2.5 px-1.5 sm:px-2 rounded-full font-bold transition-all flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap text-xs sm:text-sm text-center ${
                      galleryFilterTab === 'all'
                        ? 'clay-button clay-base text-[#10335e] dark:text-[#A3C2E4] shadow-sm'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    <Grid className="w-4 h-4 shrink-0 hidden sm:block" />
                    {isEn ? (
                      <>
                        <span className="hidden sm:inline">All Galleries</span>
                        <span className="sm:hidden">All</span>
                      </>
                    ) : (
                      <>
                        <span className="hidden sm:inline">همه نگارخانه‌ها</span>
                        <span className="sm:hidden">همه</span>
                      </>
                    )}
                    <span className="text-xs sm:text-sm font-bold font-sans opacity-80">
                      <bdi>({isEn ? galleries.length : toPersianDigits(galleries.length)})</bdi>
                    </span>
                  </button>
                </div>

                {/* Topic chips */}
                <TopicFilter value={topic} counts={topicCounts} total={topicSource.length} isEn={isEn} onChange={chooseTopic} closing={{ on: closingOnly, count: closingCount, onToggle: toggleClosing }} />

                {/* 2. Sort & Neighborhood Dropdowns Underneath (Taller, spacious, full-width grid) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                  {/* Sort selector */}
                  <ClayDropdown
                    value={sortBy}
                    onChange={(val) => setSortBy(val as 'latest' | 'name')}
                    options={
                      isEn
                        ? [
                            { value: 'latest', label: 'Sort: Latest Shows' },
                            { value: 'name', label: 'Sort: Gallery Name (A–Z)' }
                          ]
                        : [
                            { value: 'latest', label: 'ترتیب: جدیدترین رویدادها (پیش‌فرض)' },
                            { value: 'name', label: 'ترتیب: بر اساس نام نگارخانه' }
                          ]
                    }
                    prefix={<ArrowUpDown className="w-4 h-4" />}
                    className="w-full"
                  />

                  {/* Neighborhood Dropdown */}
                  <ClayDropdown
                    value={selectedNeighborhood}
                    onChange={(val) => setSelectedNeighborhood(val)}
                    options={[
                      {
                        value: 'All',
                        label: isEn ? 'District: All Tehran' : 'محدوده: تمام محله‌های تهران'
                      },
                      ...neighborhoods.map((neigh) => ({
                        value: neigh.value,
                        label: isEn ? `District: ${neigh.label}` : `محدوده: ${neigh.label}`
                      }))
                    ]}
                    prefix={<MapPin className="w-4 h-4" />}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            {/* Catalog Header Info */}
            <div className="flex items-center justify-between text-sm sm:text-base text-[#10335e] dark:text-[#A3C2E4] px-1 font-bold gap-2">
              <span className={topic === 'all' ? 'whitespace-nowrap' : 'min-w-0'} aria-live="polite">
                {isEn ? (
                  <>
                    {topic === 'all' ? 'Showing ' : `${topicLabel}: `}
                    <strong>{filteredGalleries.length}</strong> {filteredGalleries.length === 1 ? 'gallery' : 'galleries'}
                  </>
                ) : topic === 'all' ? (
                  <>
                    نمایش <strong>{toPersianDigits(filteredGalleries.length)}</strong> نگارخانه
                  </>
                ) : (
                  <>
                    <strong>{toPersianDigits(filteredGalleries.length)}</strong> نگارخانه {topic === 'other' ? 'در «سایر»' : `با موضوع ${topicLabel}`}
                  </>
                )}
              </span>
              {selectedGalleries.length > 0 ? (
                <button
                  type="button"
                  onClick={handleGoToRouteSummary}
                  className="clay-button clay-base text-xs sm:text-sm px-3 sm:px-3.5 py-1.5 font-bold text-[#1856C7] dark:text-[#60a5fa] hover:text-[#F76B1C] dark:hover:text-[#F76B1C] rounded-full border border-[#E1E1E1] dark:border-stone-700 flex items-center gap-1.5 sm:gap-2 transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-2xs group shrink-0 whitespace-nowrap"
                  title={isEn ? 'View itinerary stops and sequence' : 'مشاهده فهرست و توالی توقف‌ها در مسیر بهینه'}
                >
                  <span className="w-2 h-2 rounded-full bg-[#F76B1C] animate-pulse shrink-0" />
                  <span>
                    {isEn ? (
                      <>
                        <strong>{selectedGalleries.length}</strong> in tour
                      </>
                    ) : (
                      <>
                        <strong>{toPersianDigits(selectedGalleries.length)}</strong> گالری در برنامه بازدید شما
                      </>
                    )}
                  </span>
                  {isEn ? (
                    <ArrowRight className="w-3.5 h-3.5 text-[#F76B1C] shrink-0 transition-transform group-hover:translate-x-1" />
                  ) : (
                    <ArrowLeft className="w-3.5 h-3.5 text-[#F76B1C] shrink-0 transition-transform group-hover:-translate-x-1" />
                  )}
                </button>
              ) : topic !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setTopic('all')}
                  className="min-h-[44px] px-2 text-sm font-bold text-[#b8470a] dark:text-[#ff8a3d] underline-offset-4 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isEn ? 'Clear topic' : 'پاک کردن فیلتر'}
                </button>
              ) : (
                <span className="text-stone-400 dark:text-stone-500 text-xs sm:text-sm font-medium whitespace-nowrap">
                  {isEn ? (
                    <>
                      <strong>0</strong> selected in tour
                    </>
                  ) : (
                    <>
                      <strong>{toPersianDigits(0)}</strong> گالری در برنامه بازدید شما
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Gallery Cards Grid (with Square Posters and Compact Layouts) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {filteredGalleries.slice(0, visibleCardCount).map((gallery, idx) => (
                <GalleryCard
                  key={gallery.id}
                  gallery={gallery}
                  priority={idx === 0}
                  isSelected={selectedGalleryIds.includes(gallery.id)}
                  orderNumber={galleryOrderMap.get(gallery.id)}
                  colorTheme={STICKDAZZLE_THEMES[idx % STICKDAZZLE_THEMES.length]}
                  isOpeningThisWeek={isThisWeekOpening(gallery.activeExhibition?.openingDate, maxOpeningScore)}
                  maxOpeningScore={maxOpeningScore}
                  onToggle={handleToggleGallery}
                  onSelectDetails={(g) => {
                    setActiveModalGallery(g);
                    if (topic !== 'all' || closingOnly) setModalShowId(g.activeExhibition?.eventId ?? null);
                  }}
                />
              ))}
            </div>

            {unknownTopicCount > 0 && filteredGalleries.length > 0 && (
              <div className="rounded-2xl border border-[#d5e2f1] dark:border-stone-700 bg-[#f0f4fa] dark:bg-[#1b2230] p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm leading-7 text-stone-700 dark:text-stone-200">
                  {isEn
                    ? `${unknownTopicCount} more ${unknownTopicCount === 1 ? 'gallery has' : 'galleries have'} no known topic yet; there may be ${topicLabel.toLowerCase()} among them.`
                    : `موضوع ${toPersianDigits(unknownTopicCount)} نگارخانهٔ دیگر هنوز مشخص نیست؛ شاید بینشان ${topicLabel} هم باشد.`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    chooseTopic('other');
                    listToolbarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="clay-button clay-base min-h-[44px] px-4 rounded-full text-sm font-bold whitespace-nowrap cursor-pointer"
                >
                  {isEn ? 'See “Other”' : 'دیدن «سایر»'}
                </button>
              </div>
            )}

            {filteredGalleries.length === 0 && topic !== 'all' && (
              <div className="clay-card p-8 text-center bg-white dark:bg-[#181d27] space-y-3 border border-[#E1E1E1] dark:border-stone-800">
                <p className="text-base font-bold leading-8 text-stone-800 dark:text-stone-200">
                  {isEn
                    ? `No ${galleryFilterTab === 'this-week' ? 'openings this week' : 'shows'} under “${topicLabel}” here.`
                    : galleryFilterTab === 'this-week'
                    ? `این هفته افتتاحیه‌ای با موضوع «${topicLabel}» نداریم.`
                    : `با موضوع «${topicLabel}» نمایشگاهی پیدا نشد.`}
                </p>
                <button
                  type="button"
                  onClick={() => (galleryFilterTab === 'this-week' ? setGalleryFilterTab('all-active') : setTopic('all'))}
                  className="clay-button clay-base min-h-[44px] px-4 rounded-full text-sm font-bold cursor-pointer"
                >
                  {galleryFilterTab === 'this-week'
                    ? isEn ? 'Look in all shows on now' : 'دیدن در نمایشگاه‌های جاری'
                    : isEn ? 'Show all topics' : 'دیدن همهٔ موضوع‌ها'}
                </button>
              </div>
            )}

            {filteredGalleries.length === 0 && topic === 'all' && (
              <div className="clay-card p-8 text-center bg-white dark:bg-[#181d27] text-stone-500 space-y-3 border border-[#E1E1E1] dark:border-stone-800">
                <MapPin className="w-10 h-10 text-stone-300 dark:text-stone-600 mx-auto stroke-1" />
                <p className="text-base font-bold text-stone-800 dark:text-stone-200">
                  {isEn ? (
                    searchQuery.trim()
                      ? <>No exhibitions found for &ldquo;<bdi>{searchQuery.trim()}</bdi>&rdquo;</>
                      : 'No exhibitions match this filter'
                  ) : (
                    searchQuery.trim()
                      ? <>برای «<bdi>{searchQuery.trim()}</bdi>» نمایشگاهی پیدا نشد</>
                      : 'با این فیلتر نمایشگاهی پیدا نشد'
                  )}
                </p>
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  {isEn
                    ? searchQuery.trim()
                      ? 'Try another spelling for the artist or gallery, or clear the filters.'
                      : 'Change the district or schedule filter, or view all galleries.'
                    : searchQuery.trim()
                    ? 'املای دیگری از نام هنرمند یا گالری را امتحان کن، یا فیلترها را بردار.'
                    : 'فیلتر محله یا زمان را عوض کن، یا همه را ببین.'}
                </p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedNeighborhood('All');
                    setClosingOnly(false);
                    setGalleryFilterTab('all');
                  }}
                  className="clay-button clay-softblue px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 mt-2 text-[#10335e] whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Show All Galleries' : 'نمایش همه نگارخانه‌ها'}</span>
                </button>
              </div>
            )}
          </section>

          {/* END COLUMN: Route Summary Panel (5 cols on lg) */}
          <section
            id="route-summary-section"
            className={`scroll-under-bars lg:col-span-5 flex flex-col space-y-4 sm:space-y-5 ${
              mobileActiveTab === 'catalog' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Route Summary Panel */}
            <div className="flex-1 flex flex-col min-h-[500px]">
              <Suspense fallback={
                <div className="p-8 text-center text-stone-400 font-medium">
                  {isEn ? 'Loading route itinerary...' : 'در حال بارگذاری برنامه بازدید...'}
                </div>
              }>
                <RouteSummaryPanel
                  routeResult={routeResult}
                  selectedGalleries={selectedGalleries}
                  setAsideGalleries={setAsideGalleries}
                  visit={visit}
                  onVisitChange={(next, traffic) => {
                    plannedTrafficRef.current = traffic;
                    dayBeforeTourRef.current = null;
                    setVisit(next);
                    track('visit_time_changed', { day_offset: next.day, hour: next.hour ?? 'default' });
                  }}
                  onTrafficPick={(traffic) => {
                    plannedTrafficRef.current = traffic;
                  }}
                  onRouteAnyway={(id) => {
                    setRouteAnywayIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                    track('route_anyway_added', { gallery_id: id });
                  }}
                  isOptimizing={isOptimizing}
                  onRemoveGallery={(id) => {
                    // Removing a left-out gallery changes no stop, so a manual order stays.
                    if (routeResult && !isOptimizing && setAsideGalleries.some((a) => a.gallery.id === id)) skipNextRouteOptRef.current = true;
                    if (startGalleryId === id) setStartGalleryId(null);
                    if (endGalleryId === id) setEndGalleryId(null);
                    setTourSource((from) => sourceAfterEdit(from, myTour.ids.length, selectedGalleryIds.filter((gid) => gid !== id).length));
                    setSelectedGalleryIds((prev) => prev.filter((gid) => gid !== id));
                  }}
                  onClearAll={handleClearAll}
                  onRecalculate={(m, rt, tc, o) =>
                    runRouteOptimization(
                      m,
                      rt,
                      tc,
                      startGalleryId,
                      endGalleryId,
                      o !== undefined ? o : originLocation
                    )
                  }
                  onSelectGallery={(g) => {
                    setHighlightedGalleryId(g.id);
                    setActiveModalGallery(g);
                  }}
                  onSetStartGallery={handleSetStartGallery}
                  onSetEndGallery={handleSetEndGallery}
                  onMoveStop={handleMoveStop}
                  onReverseRoute={handleReverseRoute}
                  onResetAutoOrder={handleResetAutoOrder}
                  startGalleryId={startGalleryId}
                  endGalleryId={endGalleryId}
                  originLocation={originLocation}
                  onChangeOrigin={handleChangeOrigin}
                  onRequestGps={handleRequestGps}
                  isLocatingGps={isLocatingGps}
                  currentMode={travelMode}
                  onModeChange={handleTravelModeChange}
                  onShowToast={showToast}
                />
              </Suspense>
            </div>
          </section>
        </div>

        {/* Floating Route Optimization Bar (Bottom-center, thumb-friendly, replaces header button) */}
        <aside
          aria-label={isEn ? 'Quick route bar' : 'نوار مسیریابی سریع'}
          className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 max-w-lg w-[calc(100%-2rem)] sm:w-auto transition-all duration-300"
          style={{ bottom: 'max(1rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))' }}
        >
          <div className="clay-card clay-track bg-white/95 dark:bg-[#181d27]/95 backdrop-blur-md border border-[#E1E1E1] dark:border-stone-800 p-2 sm:p-2.5 shadow-2xl flex items-center justify-between gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={handleGoToRouteSummary}
              disabled={selectedGalleries.length === 0}
              className={`flex items-center gap-2 px-1 sm:px-2 min-w-0 text-start transition-all ${
                selectedGalleries.length > 0 ? 'cursor-pointer hover:opacity-80 active:scale-95' : 'cursor-default'
              }`}
              title={
                selectedGalleries.length > 0
                  ? (isEn ? 'View itinerary stops and sequence' : 'مشاهده فهرست و توالی توقف‌ها')
                  : undefined
              }
            >
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 transition-colors ${
                  canOptimize ? 'bg-[#F76B1C] animate-pulse' : 'bg-stone-300 dark:bg-stone-600'
                }`}
              />
              <span className="text-xs sm:text-sm font-bold text-[#1c2944] dark:text-stone-200 truncate whitespace-nowrap">
                {selectedGalleries.length === 0 ? (
                  isEn ? 'Tour is empty' : 'گشت هنوز خالی است'
                ) : isEn ? (
                  <>
                    <span className="sm:hidden">{routeGalleries.length} in route</span>
                    <span className="hidden sm:inline">
                      {routeGalleries.length} {routeGalleries.length === 1 ? 'gallery' : 'galleries'} in route
                    </span>
                  </>
                ) : (
                  `${toPersianDigits(routeGalleries.length)} گالری در مسیر`
                )}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedGalleries.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  title={isEn ? 'Clear selection' : 'پاک کردن انتخاب‌ها'}
                  aria-label={isEn ? 'Clear all selected galleries' : 'پاک کردن همه‌ی گالری‌های انتخاب‌شده'}
                  className="clay-button clay-base p-2 text-stone-500 hover:text-rose-500 rounded-full transition-all active:scale-95 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={handleOptimizeClick}
                disabled={!canOptimize || isOptimizing}
                className={`clay-button px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  canOptimize
                    ? 'clay-orange text-white shadow-md hover:brightness-105 active:scale-95'
                    : 'clay-base text-stone-400 dark:text-stone-600 cursor-not-allowed opacity-75'
                }`}
              >
                <Navigation
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2] shrink-0 ${
                    isOptimizing ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {isOptimizing ? (
                    isEn ? 'Optimizing…' : 'در حال مسیریابی…'
                  ) : canOptimize ? (
                    isEn ? (
                      <>
                        <span className="sm:hidden">Optimize ({routeGalleries.length})</span>
                        <span className="hidden sm:inline">Optimize Route ({routeGalleries.length})</span>
                      </>
                    ) : (
                      `مسیریابی بهینه (${toPersianDigits(routeGalleries.length)})`
                    )
                  ) : isEn ? (
                    `Min ${minRequired} ${minRequired === 1 ? 'gallery' : 'galleries'}`
                  ) : (
                    `حداقل ${toPersianDigits(minRequired)} گالری`
                  )}
                </span>
              </button>
            </div>
          </div>
        </aside>
      </main>

      {/* Footer (with version badge migrated from header) */}
      <footer className="bg-[#e4ebf5] dark:bg-[#10141c] text-stone-600 dark:text-stone-400 border-t border-[#E1E1E1] dark:border-stone-800 py-6 sm:py-8 px-4 sm:px-6 lg:px-8 mt-12 pb-28 sm:pb-28 text-xs font-medium">
        <div className="w-full max-w-lg sm:max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-start">
          <div className="w-full sm:w-auto flex items-center gap-2">
            <img
              src="./icons/brand-logo-icon.svg?v=1.212"
              alt={isEn ? 'Art Gasht' : 'آرت‌گشت'}
              width="32"
              height="32"
              decoding="async"
              className="w-8 h-8 object-contain shrink-0 block dark:hidden"
            />
            <img
              src="./icons/brand-logo-icon-dark.svg?v=1.212"
              alt={isEn ? 'Art Gasht' : 'آرت‌گشت'}
              width="32"
              height="32"
              decoding="async"
              className="w-8 h-8 object-contain shrink-0 hidden dark:block"
            />
            <div className="flex flex-col items-start text-start min-w-0 sm:flex-row sm:items-center sm:gap-2">
              <span className="font-bold text-[#1d2d4c] dark:text-white text-sm whitespace-nowrap">
                {isEn ? 'Art Gasht' : 'آرت‌گشت'}
              </span>
              <span className="hidden sm:inline text-stone-400">·</span>
              <span>{isEn ? 'Smart Gallery Route Planner' : 'مسیریاب هوشمند گالری‌های هنری'}</span>
            </div>
            <a
              href={instagramUrl('footer')}
              target="_blank"
              rel="noopener"
              onClick={() => { rememberPopup('followed'); track('instagram_clicked', { placement: 'footer' }); }}
              title={isEn ? 'Art Gasht on Instagram' : 'آرت‌گشت در اینستاگرام'}
              aria-label={isEn ? 'Art Gasht on Instagram (opens in a new tab)' : 'آرت‌گشت در اینستاگرام (در برگهٔ تازه باز می‌شود)'}
              className="w-11 h-11 inline-flex items-center justify-center ms-auto -me-1.5 sm:-ms-1 sm:me-0 shrink-0 rounded-full text-[#10335e] dark:text-white hover:bg-[#10335e]/10 dark:hover:bg-white/10 transition-colors"
            >
              <InstagramGlyph viewBox="2 2 20 20" className="w-8 h-8" />
            </a>
          </div>

          <div className="w-full sm:w-auto flex items-center justify-between sm:justify-center gap-2 sm:gap-3 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setIsPrivacyModalOpen(true)}
              className="text-stone-500 hover:text-[#10335e] dark:hover:text-[#93c5fd] transition-colors underline underline-offset-4 decoration-stone-300 dark:decoration-stone-600 cursor-pointer text-xs whitespace-nowrap"
            >
              {isEn ? 'Privacy Policy' : 'سیاست حریم خصوصی'}
            </button>
            <span className="text-stone-300 dark:text-stone-700">|</span>
            <button
              type="button"
              onClick={() => setIsReportOpen(true)}
              className="text-stone-500 hover:text-[#F76B1C] transition-colors underline underline-offset-4 decoration-stone-300 dark:decoration-stone-600 cursor-pointer text-xs whitespace-nowrap"
            >
              {isEn ? 'Report a problem' : 'گزارش مشکل'}
            </button>
            <span className="text-stone-300 dark:text-stone-700">|</span>
            <span className="px-2.5 py-1 text-2xs font-bold rounded-full bg-[#F76B1C]/15 text-[#F76B1C] border border-[#F76B1C]/30 leading-snug font-ubuntu shadow-xs whitespace-nowrap">
              {isEn ? APP_VERSION.replace('بتا', 'Beta') : APP_VERSION}
            </span>
          </div>
        </div>
      </footer>

      {/* Modals (Lazy Loaded on Demand) */}
      <Suspense fallback={null}>
        {isCuratedModalOpen && (
          <CuratedRouteRoadModal
            on={visitDate(visit)}
            isOpen={isCuratedModalOpen}
            onClose={() => setIsCuratedModalOpen(false)}
            onSelectRoute={(ids, mode) => {
              skipNextRouteOptRef.current = true;
              const effectiveMode = mode || travelMode;
              if (mode && mode !== travelMode) {
                setTravelMode(mode);
              }
              setTourSource('ready');
              setSelectedGalleryIds([...ids]);
              setStartGalleryId(ids[0] || null);
              setEndGalleryId(ids[ids.length - 1] || null);
              track('curated_tour_clicked', { mode: effectiveMode, stops_count: ids.length, source: 'road_map' });
              noteRouteUser();
              const matching = ids.map((id) => galleries.find((g) => g.id === id)).filter((g): g is Gallery => !!g);
              const dayNote = planForTour(matching);
              // Phones show only the title, and this path leaves the list where «گشت من» is.
              const kept = myTourNote(ids);
              if (kept || dayNote) showToast(
                kept ? kept.trim() : isEn ? 'Curated Tour Selected' : 'گشت آماده انتخاب شد',
                dayNote.trim(),
                'info',
                4000
              );
              if (matching.length >= 2) {
                runRouteOptimization(
                  effectiveMode,
                  false,
                  'peak',
                  ids[0] || null,
                  ids[ids.length - 1] || null,
                  originLocation,
                  matching
                );
              }
              setMobileActiveTab('map');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSelectGalleryDetails={(g) => setActiveModalGallery(g)}
            allGalleries={galleries}
            initialRouteId={activeCuratedRouteId}
            travelMode={travelMode}
          />
        )}

        {activeModalGallery && (
          <GalleryDetailModal
            gallery={activeModalGallery}
            showEventId={modalShowId}
            isSelected={
              activeModalGallery
                ? selectedGalleryIds.some(
                    (id) =>
                      id === activeModalGallery.id ||
                      (activeModalGallery.siblingSpaces?.some((s) => s.id === id) ?? false)
                  )
                : false
            }
            selectedGalleryIds={selectedGalleryIds}
            isStartGallery={
              activeModalGallery
                ? startGalleryId === activeModalGallery.id ||
                  (activeModalGallery.siblingSpaces?.some((s) => s.id === startGalleryId) ?? false)
                : false
            }
            onClose={() => setActiveModalGallery(null)}
            onToggle={handleToggleGallery}
            onSetStart={handleSetStartGallery}
            maxOpeningScore={maxOpeningScore}
          />
        )}

        {isAdminOpen && serverConfig.adminEnabled !== false && (
          <AdminModal
            isOpen={isAdminOpen}
            onClose={() => {
              setIsAdminOpen(false);
              if (window.location.hash === '#/admin' || window.location.hash === '#admin') {
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }
            }}
            galleries={allGalleries}
            onGalleriesUpdated={setAllGalleries}
            isDarkMode={isDarkMode}
            adminEnabled={serverConfig.adminEnabled}
            serverRole={serverConfig.serverRole}
            isStandalone={serverConfig.isStandalone}
          />
        )}

        {isReportOpen && (
          <ReportProblemModal
            isOpen={isReportOpen}
            onClose={() => setIsReportOpen(false)}
            context={`stops:${selectedGalleryIds.length}`}
          />
        )}

        {isPrivacyModalOpen && (
          <PrivacyPolicyModal
            isOpen={isPrivacyModalOpen}
            onClose={() => {
              setIsPrivacyModalOpen(false);
              if (
                window.location.pathname === '/privacy' ||
                window.location.pathname === '/en/privacy' ||
                window.location.hash.includes('privacy')
              ) {
                const targetUrl =
                  window.location.pathname === '/en/privacy'
                    ? '/en'
                    : window.location.pathname === '/privacy'
                    ? '/'
                    : window.location.pathname + window.location.search;
                window.history.replaceState(null, '', targetUrl);
              }
            }}
          />
        )}
      </Suspense>

      {/* PWA Installation Prompt (Android / iOS / Desktop) */}
      <Suspense fallback={null}>
        <PwaInstallPrompt externalTrigger={pwaInstallTrigger} onOverlayChange={setIsPwaPromptOpen} />
      </Suspense>

      {/* «Follow us on Instagram», only when nothing else asks for attention */}
      {!INSTAGRAM_POPUP_PAUSED && (
        <Suspense fallback={null}>
          <InstagramFollowPopup
            blocked={Boolean(
              isCuratedModalOpen || activeModalGallery || isAdminOpen || isReportOpen || isPrivacyModalOpen ||
              isPwaPromptOpen || toastData || (!isDesktop && mobileActiveTab === 'map')
            )}
          />
        </Suspense>
      )}

      {/* Unified Standard Floating Toast Notification */}
      {toastData && (
        <ToastNotification
          toast={toastData}
          onClose={closeToast}
        />
      )}

    </div>
  );
}
