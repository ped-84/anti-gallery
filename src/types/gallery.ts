export interface Exhibition {
  eventId?: number;
  galleryId?: number;
  galleryName?: string;
  title: string;
  titleEn?: string;
  artist?: string;
  artistEn?: string;
  type?: string;
  typeEn?: string;
  medium?: string;
  mediumEn?: string;
  /** Who decided `medium`: admin > text (title/type) > statement (show page) > vision (poster) > unknown */
  mediumSource?: 'admin' | 'text' | 'statement' | 'vision' | 'unknown';
  openingDate?: string;
  closingDate?: string;
  fullDateRange?: string;
  openingHours?: string;
  poster?: string;
  posterSmall?: string;
  info?: string;
  url?: string;
  isNews?: boolean;
}

export interface Gallery {
  id: number;
  name: string;
  nameFa?: string;
  nameEn?: string;
  city: string;
  cityFa?: string;
  lat: number;
  lng: number;
  address: string;
  addressFa?: string;
  addressEn?: string;
  phone?: string;
  hours?: string;
  hoursFa?: string;
  hoursEn?: string;
  website?: string;
  instagram?: string;
  email?: string;
  /** «روزهای تعطیل» همان‌طور که منبع نوشته (مثلاً «شنبه‌ها و یکشنبه‌ها»، «جمعه‌ها به جز گشایش‌ها») */
  closedDaysFa?: string;
  image?: string;
  logoImage?: string;
  posterImage?: string;
  posterSmall?: string;
  sourceUrl: string;
  neighborhood?: string;
  neighborhoodFa?: string;
  exhibitions?: Exhibition[];
  activeExhibition?: Exhibition | null;
  isInTrafficZone?: boolean;
  siblingSpaces?: Gallery[];
}

export interface RouteLeg {
  fromName: string;
  toName: string;
  distanceKm: number;
  durationMin: number;
  durationWithTrafficMin: number;
  summary?: string;
  steps?: {
    instruction: string;
    distanceM: number;
    durationS: number;
  }[];
}

export interface CustomOrigin {
  type: 'gps' | 'hub' | 'none';
  name: string;
  lat: number;
  lng: number;
}

export interface TimeWindow {
  openMin: number;
  closeMin: number;
}

export interface ScheduledStop {
  nodeIndex: number;
  id: string | number;
  name?: string;
  arrivalTimeMin: number;
  arrivalTimeFormatted: string;
  waitMinutes: number;
  visitStartMin: number;
  visitStartFormatted: string;
  departureTimeMin: number;
  departureTimeFormatted: string;
  effectiveDwellMinutes: number;
  isCompressedVisit: boolean;
  travelMinutesFromPrev: number;
  closingTimeMin: number;
  closingTimeFormatted: string;
  slackMinutesBeforeClose: number;
}

export interface DroppedStop {
  nodeIndex: number;
  id: string | number;
  name?: string;
  reason: 'ALREADY_CLOSED_AT_START' | 'CLOSED_BEFORE_ARRIVAL' | 'TIME_BUDGET_EXCEEDED';
  closingTimeFormatted: string;
  earliestPossibleArrivalFormatted: string;
  shortfallMinutes: number;
}

export interface TspTwSolution {
  isFullyFeasible: boolean;
  orderedIndices: number[];
  scheduledStops: ScheduledStop[];
  droppedStops: DroppedStop[];
  totalTravelMinutes: number;
  totalWaitMinutes: number;
  totalVisitMinutes: number;
  routeStartFormatted: string;
  routeEndFormatted: string;
  /** چند دقیقه دیرتر از «الان» حرکت کنیم تا پشت در بسته‌ی گالری منتظر نمانیم (۰ = همین حالا) */
  departureDelayMinutes?: number;
  suggestedEarlierStartMinutes: number | null;
  computeTimeMs: number;
}

export interface RouteOptimizationResult {
  orderedGalleries: Gallery[];
  totalDistanceKm: number;
  totalDurationMin: number;
  totalDurationWithTrafficMin: number;
  trafficMultiplier: number;
  trafficCondition: 'normal' | 'peak' | 'weekend';
  trafficZoneWarningsCount: number;
  legs: RouteLeg[];
  geometryCoords: [number, number][]; // [lat, lng] array
  isRoundTrip: boolean;
  mode: 'driving' | 'walking';
  originPoint?: { name: string; lat: number; lng: number };
  algorithmUsed: 'osrm-trip' | 'tsp-matrix' | 'osrm-route' | 'fixed-matrix' | 'tsp-tw-osrm' | 'tsp-tw-offline';
  tspTwSolution?: TspTwSolution;
}

export interface CuratedTour {
  id: string;
  title: string;
  subtitle: string;
  city: string;
  neighborhood: string;
  galleryIds: number[];
  description: string;
  estimatedHours: number;
}
