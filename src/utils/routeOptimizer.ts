import { todayHoursText } from './galleryHours';
import {
  Gallery,
  RouteLeg,
  RouteOptimizationResult,
  TimeWindow,
  ScheduledStop,
  DroppedStop,
  TspTwSolution
} from '../types/gallery';
import {
  isInTehranTrafficZone,
  TRAFFIC_MODELS,
  TrafficCondition,
  getGalleryDisplayName
} from './persianUtils';
import { getGalleryDisplayNameEn, formatGalleryAddressEn, normalizeOriginNameForLocale } from './englishUtils';
import { Locale } from '../i18n/LocaleContext';

export interface GalleryNode {
  id: string | number;
  name?: string;
  lat: number;
  lng: number;
  /**
   * رشته ساعت کاری (پشتیبانی از فارسی و انگلیسی و چند بازه زمانی)
   * مثال: "16:00 الی 20:00" یا "10:00-13:30, 15:00-19:00"
   */
  openingHoursText?: string;
  /** در صورت پارس شدن قبلی، می‌توان مستقیماً آرایه پنجره‌ها را پاس داد */
  timeWindows?: TimeWindow[];
  /** زمان توقف استاندارد در گالری (پیش‌فرض: 40 دقیقه) */
  dwellMinutes?: number;
  /** حداقل زمان بازدید مفید در حالت فشرده (پیش‌فرض: 20 دقیقه) */
  minDwellMinutes?: number;
  /** ضریب اهمیت گالری (پیش‌فرض: 1.0) */
  priority?: number;
  /** آیا نیاز به رزرو قبلی دارد؟ */
  requiresAppointment?: boolean;
}

export interface TspTwOptions {
  /** ساعت شروع گشت کاربر ("16:30" یا دقیقه از نیمه‌شب مثلاً 990) */
  startTime: string | number;
  /** حالت حرکت برای تخمین زمان در حالت آفلاین */
  travelMode?: 'walking' | 'driving' | 'transit';
  /** ماتریس زمان سفر پایه (به دقیقه) در صورت دریافت از OSRM Table API */
  osrmDurationMatrixMin?: number[][];
  /** آیا گره اول (ایندکس 0) موقعیت فعلی کاربر یا نقطه شروع ثابت است؟ */
  fixStart?: boolean;
  /**
   * چند گره اول (به همان ترتیب ایندکس) باید ابتدای مسیر بیایند.
   * مثلاً ۲ یعنی «موقعیت کاربر» و بعد «گالری شروع انتخابی کاربر». پیش‌فرض: fixStart ? 1 : 0
   */
  fixedPrefixLength?: number;
  /** ایندکس گره پایان ثابت (پیش‌فرض: -1 یعنی آزاد) */
  fixEndNode?: number;
  /** آیا مسیر باید به نقطه اول بازگردد؟ */
  isRoundTrip?: boolean;
  /** فعال‌سازی مدل ترافیک ساعتی شهر */
  applyTrafficModel?: boolean;
  /** سقف زمان محاسبه در مرورگر بر حسب میلی‌ثانیه (پیش‌فرض: 35ms) */
  maxComputeTimeMs?: number;
}

// ============================================================================
// ۱. توابع کمکی تبدیل زمان، پارسر ساعت کاری و فاصله هاروسین
// ============================================================================

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

export function parseTimeToMinutes(timeStr: string | number): number {
  if (typeof timeStr === 'number') return Math.round(timeStr);
  const clean = normalizeDigits(timeStr).trim();
  const match = clean.match(/(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 960; // پیش‌فرض 16:00
  const hours = parseInt(match[1], 10);
  const mins = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + mins;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * پارسر هوشمند رشته‌های ساعات کاری فارسی و انگلیسی (تک‌بازه و چندبازه مثل تعطیلی ناهار میلان)
 * مثال: "16:00 الی 20:00" | "10:00 - 13:30, 15:00 - 19:00" | "11 تا 19"
 */
export function parseOpeningHours(raw?: string): TimeWindow[] {
  if (!raw || !raw.trim()) {
    return [{ openMin: 9 * 60, closeMin: 21 * 60 }]; // پیش‌فرض 09:00 تا 21:00
  }
  const normalized = normalizeDigits(raw).replace(/(\d{1,2}:\d{2}):\d{2}/g, '$1');
  const regex = /(?<![\d:])(\d{1,2}(?::\d{2})?)\s*(?:الی|تا|-|–|—|to)\s*(\d{1,2}(?::\d{2})?)/gi;
  const windows: TimeWindow[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalized)) !== null) {
    const openMin = parseTimeToMinutes(match[1]);
    let closeMin = parseTimeToMinutes(match[2]);
    if (closeMin <= openMin) closeMin += 24 * 60; // مدیریت عبور از نیمه‌شب
    windows.push({ openMin, closeMin });
  }

  if (windows.length === 0) {
    return [{ openMin: 9 * 60, closeMin: 21 * 60 }];
  }
  return windows.sort((a, b) => a.openMin - b.openMin);
}

/**
 * Calculates haversine distance between two coordinates in kilometers.
 */
export function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * ضریب ترافیک وابسته به ساعت حرکت (Time-Dependent Traffic Multiplier)
 */
export function getTrafficMultiplier(
  timeOfDayMin: number,
  mode: 'walking' | 'driving' | 'transit' = 'driving',
  enabled: boolean = true
): number {
  if (!enabled || mode === 'walking') return 1.0;
  const factor = mode === 'transit' ? 0.45 : 1.0;

  // اوج صبحگاهی (07:30 تا 09:30)
  if (timeOfDayMin >= 450 && timeOfDayMin <= 570) return 1 + 0.35 * factor;
  // اوج عصرگاهی و ساعت افتتاحیه گالری‌ها (16:30 تا 19:30)
  if (timeOfDayMin >= 990 && timeOfDayMin <= 1170) return 1 + 0.45 * factor;
  // ترافیک نیمه‌سنگین میانه روز و شب (12:00 تا 16:30 و 19:30 تا 21:00)
  if (timeOfDayMin >= 720 && timeOfDayMin <= 1260) return 1 + 0.20 * factor;
  // ساعات خلوت (Off-Peak)
  return 1.0;
}

/**
 * ساخت ماتریس زمان سفر پایه (به دقیقه) با لحاظ ضریب پیچ‌وخم معابر شهری (Tortuosity = 1.3)
 */
export function buildBaseTravelMinutesMatrix(
  nodes: { lat: number; lng: number }[],
  mode: 'walking' | 'driving' | 'transit' = 'walking',
  osrmDurationMatrixMin?: number[][]
): number[][] {
  const n = nodes.length;
  if (osrmDurationMatrixMin && osrmDurationMatrixMin.length === n) {
    return osrmDurationMatrixMin;
  }

  const TORTUOSITY = 1.3; // نسبت مسیر واقعی خیابانی به خط مستقیم هوایی
  const speedKmh = mode === 'walking' ? 4.5 : mode === 'transit' ? 16.0 : 22.0;
  const parkingOrStationBufferMin = mode === 'driving' ? 4 : mode === 'transit' ? 3 : 0;

  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j) {
        const directKm = haversineDistance(nodes[i].lat, nodes[i].lng, nodes[j].lat, nodes[j].lng);
        const effectiveKm = directKm * TORTUOSITY;
        const rawMins = (effectiveKm / speedKmh) * 60;
        matrix[i][j] = Math.max(2, Math.round(rawMins + (directKm > 0.4 ? parkingOrStationBufferMin : 0)));
      }
    }
  }
  return matrix;
}

/** سرعت پیاده‌روی شهری (کیلومتر بر ساعت)؛ با ماتریس آفلاین یکی است. */
const WALK_KMH = 4.5;

/**
 * مسافت پیاده بین دو نقطه از روی مسافت خیابانی خودرو:
 * مسیر خودرو بالادستِ مسیر پیاده است (یک‌طرفه‌ها)، پس با خط مستقیم × ۱٫۳۵ سقف می‌خورد.
 */
function walkingKm(roadKm: number, a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const straight = haversineDistance(a.lat, a.lng, b.lat, b.lng);
  if (!(roadKm > 0)) return straight * 1.3;
  return Math.max(straight * 1.05, Math.min(roadKm, straight * 1.35));
}

function walkingMinutes(roadKm: number, a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  return Math.max(1, Math.round((walkingKm(roadKm, a, b) / WALK_KMH) * 60));
}

// ============================================================================
// ۲. هسته اصلی حل‌کننده TSP-TW / OPTW (مقید به پنجره‌های زمانی چندگانه)
// ============================================================================

interface InternalNode {
  index: number;
  id: string | number;
  name?: string;
  windows: TimeWindow[];
  latestCloseMin: number;
  dwell: number;
  minDwell: number;
  priority: number;
}

interface StepEval {
  feasible: boolean;
  arrivalMin: number;
  visitStartMin: number;
  departureMin: number;
  waitMin: number;
  effectiveDwell: number;
  shortageMin: number;
  closingMin: number;
  travelMin: number;
  stepCost: number;
}

export function solveTspWithTimeWindows(
  galleries: GalleryNode[],
  options: TspTwOptions
): TspTwSolution {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = galleries.length;
  const startMin = parseTimeToMinutes(options.startTime);
  const mode = options.travelMode ?? 'walking';
  const fixStart = options.fixStart ?? false;
  const fixEndNode = options.fixEndNode ?? -1;
  // گره‌های ابتدای مسیر که ترتیبشان ثابت است (موقعیت کاربر و/یا گالری شروع)
  let prefixLen = Math.min(n, Math.max(options.fixedPrefixLength ?? (fixStart ? 1 : 0), 0));
  const isRoundTrip = options.isRoundTrip ?? false;
  const applyTraffic = options.applyTrafficModel ?? true;
  const maxComputeTimeMs = options.maxComputeTimeMs ?? 35;

  if (n === 0) {
    return {
      isFullyFeasible: true,
      orderedIndices: [],
      scheduledStops: [],
      droppedStops: [],
      totalTravelMinutes: 0,
      totalWaitMinutes: 0,
      totalVisitMinutes: 0,
      routeStartFormatted: formatMinutesToTime(startMin),
      routeEndFormatted: formatMinutesToTime(startMin),
      suggestedEarlierStartMinutes: null,
      computeTimeMs: 0
    };
  }

  // نرمال‌سازی گره‌ها و پنجره‌های زمانی
  const nodes: InternalNode[] = galleries.map((g, idx) => {
    const windows =
      g.timeWindows && g.timeWindows.length > 0
        ? [...g.timeWindows].sort((a, b) => a.openMin - b.openMin)
        : parseOpeningHours(g.openingHoursText);
    const dwell = g.dwellMinutes ?? 40;
    const minDwell = Math.min(dwell, g.minDwellMinutes ?? Math.max(15, Math.floor(dwell * 0.5)));
    return {
      index: idx,
      id: g.id,
      name: g.name,
      windows,
      latestCloseMin: windows[windows.length - 1].closeMin,
      dwell,
      minDwell,
      priority: g.priority ?? 1.0
    };
  });

  const baseTravel = buildBaseTravelMinutesMatrix(galleries, mode, options.osrmDurationMatrixMin);

  // تابع محاسبه زمان سفر وابسته به زمان حرکت
  const getTravelMin = (fromIdx: number, toIdx: number, departTimeMin: number): number => {
    if (fromIdx === -1 || fromIdx === toIdx) return 0;
    const mult = getTrafficMultiplier(departTimeMin, mode, applyTraffic);
    return Math.round(baseTravel[fromIdx][toIdx] * mult);
  };

  // تابع ارزیابی انتقال حالت از گره u به گره v در زمان currTime
  const evaluateTransition = (currTime: number, u: number, v: number): StepEval => {
    const tr = u === -1 ? 0 : getTravelMin(u, v, currTime);
    const arr = currTime + tr;
    const node = nodes[v];

    for (let k = 0; k < node.windows.length; k++) {
      const win = node.windows[k];
      const vStart = Math.max(arr, win.openMin);
      const availableTime = win.closeMin - vStart;

      if (availableTime >= node.minDwell) {
        const effDwell = Math.min(node.dwell, availableTime);
        const shortage = node.dwell - effDwell;
        const wait = vStart - arr;
        const dep = vStart + effDwell;
        const slack = win.closeMin - dep;

        // تابع هزینه گام: زمان سفر + جریمه انتظار + جریمه فشرده‌سازی بازدید - پاداش حاشیه امنیت
        const waitPenalty = wait <= 45 ? 0.55 * wait : 0.55 * 45 + 1.8 * (wait - 45);
        const stepCost = tr * 1.0 + waitPenalty + shortage * 3.0 - Math.min(60, slack) * 0.02;

        return {
          feasible: true,
          arrivalMin: arr,
          visitStartMin: vStart,
          departureMin: dep,
          waitMin: wait,
          effectiveDwell: effDwell,
          shortageMin: shortage,
          closingMin: win.closeMin,
          travelMin: tr,
          stepCost
        };
      }
    }

    return {
      feasible: false,
      arrivalMin: arr,
      visitStartMin: arr,
      departureMin: arr,
      waitMin: 0,
      effectiveDwell: 0,
      shortageMin: node.dwell,
      closingMin: node.latestCloseMin,
      travelMin: tr,
      stepCost: Infinity
    };
  };

  // ارزیابی کامل یک دنباله از گره‌ها
  const evaluateSequence = (seq: number[], departMin: number = startMin): {
    feasible: boolean;
    steps: StepEval[];
    totalPriority: number;
    totalCost: number;
    endTime: number;
  } => {
    let curr = departMin;
    let totalCost = 0;
    let totalPriority = 0;
    const steps: StepEval[] = [];

    for (let i = 0; i < seq.length; i++) {
      const u = i === 0 ? -1 : seq[i - 1];
      const v = seq[i];
      const ev = evaluateTransition(curr, u, v);
      if (!ev.feasible) {
        return { feasible: false, steps, totalPriority, totalCost: Infinity, endTime: curr };
      }
      steps.push(ev);
      curr = ev.departureMin;
      totalCost += ev.stepCost;
      totalPriority += nodes[v].priority;
    }

    if (isRoundTrip && seq.length > 1) {
      totalCost += getTravelMin(seq[seq.length - 1], seq[0], curr);
    }

    return { feasible: true, steps, totalPriority, totalCost, endTime: curr };
  };

  // اگر یکی از گره‌های پیشوند در جای خودش شدنی نیست (مثلاً گالری شروع الان بسته است)،
  // پیشوند همان‌جا کوتاه می‌شود تا بقیه‌ی مسیر از دست نرود.
  for (let i = 0; i < prefixLen; i++) {
    if (!evaluateSequence(Array.from({ length: i + 1 }, (_, k) => k)).feasible) {
      prefixLen = i;
      break;
    }
  }

  // ==========================================================================
  // فاز ۱: جستجوی دقیق Branch-and-Bound با Bitmask Memoization و EDF Ordering
  // ==========================================================================
  let bestSeq: number[] = [];
  let bestSteps: StepEval[] = [];
  let bestPriority = -1;
  let bestCost = Infinity;

  // مرتب‌سازی کاندیداها بر اساس زودترین ساعت بسته شدن (Earliest Deadline First)
  const edfOrder = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => nodes[a].latestCloseMin - nodes[b].latestCloseMin
  );

  const memoTime = new Map<number, number>();
  const memoCost = new Map<number, number>();
  let iterations = 0;
  let timedOut = false;

  const dfs = (
    mask: number,
    lastNode: number,
    currTime: number,
    currCost: number,
    currPriority: number,
    path: number[],
    stepsSoFar: StepEval[]
  ) => {
    iterations++;
    if ((iterations & 127) === 0) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      if (elapsed > maxComputeTimeMs) {
        timedOut = true;
        return;
      }
    }

    // گره پایان ثابت یا باید آخرین گره باشد یا (اگر به آن نمی‌رسیم) اصلاً در مسیر نباشد
    const endNodeValid =
      fixEndNode === -1 || lastNode === fixEndNode || (mask & (1 << fixEndNode)) === 0;
    if (path.length > 0 && endNodeValid) {
      const roundTripExtra =
        isRoundTrip && path.length > 1 ? getTravelMin(lastNode, path[0], currTime) : 0;
      const totalC = currCost + roundTripExtra;

      if (
        currPriority > bestPriority + 1e-6 ||
        (Math.abs(currPriority - bestPriority) <= 1e-6 && totalC < bestCost - 1e-4)
      ) {
        bestPriority = currPriority;
        bestCost = totalC;
        bestSeq = path.slice();
        bestSteps = stepsSoFar.slice();
      }
    }

    if (path.length === n) return;
    // بعد از گره پایان ثابت، ادامه دادن مسیر بی‌معنی است
    if (fixEndNode !== -1 && lastNode === fixEndNode) return;

    // هرس تسلط حالت (State Dominance Pruning) برای N <= 20
    if (lastNode !== -1 && n <= 20) {
      const stateKey = mask * 32 + lastNode;
      const prevTime = memoTime.get(stateKey);
      const prevCost = memoCost.get(stateKey);
      if (
        prevTime !== undefined &&
        prevCost !== undefined &&
        currTime >= prevTime &&
        currCost >= prevCost - 1e-3
      ) {
        return;
      }
      if (prevTime === undefined || currTime < prevTime) {
        memoTime.set(stateKey, currTime);
        memoCost.set(stateKey, currCost);
      }
    }

    const candidates: { v: number; ev: StepEval }[] = [];
    for (let i = 0; i < n; i++) {
      const v = edfOrder[i];
      if ((mask & (1 << v)) !== 0) continue;
      // پیشوند ثابت: تا وقتی کامل نشده، فقط گره بعدی همان پیشوند مجاز است
      if (path.length < prefixLen && v !== path.length) continue;
      if (path.length >= prefixLen && v < prefixLen) continue;

      const ev = evaluateTransition(currTime, lastNode, v);
      if (ev.feasible) {
        candidates.push({ v, ev });
      }
    }

    candidates.sort((a, b) => {
      const urgencyDiff = nodes[a.v].latestCloseMin - nodes[b.v].latestCloseMin;
      if (Math.abs(urgencyDiff) > 45) return urgencyDiff;
      return a.ev.stepCost - b.ev.stepCost;
    });

    for (const cand of candidates) {
      path.push(cand.v);
      stepsSoFar.push(cand.ev);
      dfs(
        mask | (1 << cand.v),
        cand.v,
        cand.ev.departureMin,
        currCost + cand.ev.stepCost,
        currPriority + nodes[cand.v].priority,
        path,
        stepsSoFar
      );
      path.pop();
      stepsSoFar.pop();
      if (timedOut) return;
    }
  };

  if (n <= 12) {
    dfs(0, -1, startMin, 0, 0, [], []);
  }

  // ==========================================================================
  // فاز ۲: هیوریستیک درج زمانی سولومون (Solomon I1) + بهبود محلی Or-Opt
  // ==========================================================================
  if (n > 12 || timedOut) {
    const unvisited = new Set<number>(Array.from({ length: n }, (_, i) => i));
    const route: number[] = [];

    // پیشوند ثابت را به ترتیب می‌گذاریم (تا جایی که از نظر زمانی شدنی است)
    for (let i = 0; i < prefixLen; i++) {
      if (!evaluateSequence([...route, i]).feasible) break;
      route.push(i);
      unvisited.delete(i);
    }
    const placedPrefix = route.length;
    // گره پایان ثابت جدا نگه داشته می‌شود و در آخر اضافه می‌شود
    const holdEnd = fixEndNode >= placedPrefix && unvisited.has(fixEndNode);
    if (holdEnd) unvisited.delete(fixEndNode);

    let inserted = true;
    while (inserted && unvisited.size > 0) {
      inserted = false;
      let bestCandidate = -1;
      let bestInsertPos = -1;
      let bestInsertEval: ReturnType<typeof evaluateSequence> | null = null;
      let bestInsertionScore = Infinity;

      for (const cand of unvisited) {
        for (let pos = placedPrefix; pos <= route.length; pos++) {
          const trial = [...route.slice(0, pos), cand, ...route.slice(pos)];
          const ev = evaluateSequence(trial);
          if (ev.feasible) {
            const urgencyBonus = (1440 - nodes[cand].latestCloseMin) * 0.15;
            const score = ev.totalCost - urgencyBonus - nodes[cand].priority * 50;
            if (score < bestInsertionScore) {
              bestInsertionScore = score;
              bestCandidate = cand;
              bestInsertPos = pos;
              bestInsertEval = ev;
            }
          }
        }
      }

      if (bestCandidate !== -1 && bestInsertEval) {
        route.splice(bestInsertPos, 0, bestCandidate);
        unvisited.delete(bestCandidate);
        inserted = true;
      }
    }

    // گره پایان ثابت در انتها (اگر شدنی باشد)
    let endPlaced = false;
    if (holdEnd && evaluateSequence([...route, fixEndNode]).feasible) {
      route.push(fixEndNode);
      endPlaced = true;
    }

    // بهبود محلی با Or-Opt
    let improved = true;
    let locIter = 0;
    let currEval = evaluateSequence(route);

    while (improved && locIter < 30 && route.length > 2) {
      improved = false;
      locIter++;
      const startIndex = placedPrefix;
      const stopIndex = endPlaced ? route.length - 1 : route.length;

      for (let i = startIndex; i < stopIndex; i++) {
        for (let j = startIndex; j < stopIndex; j++) {
          if (i === j) continue;
          const trial = route.slice();
          const [moved] = trial.splice(i, 1);
          trial.splice(j, 0, moved);
          const ev = evaluateSequence(trial);
          if (ev.feasible && ev.totalCost < currEval.totalCost - 0.01) {
            route.splice(0, route.length, ...trial);
            currEval = ev;
            improved = true;
          }
        }
      }
    }

    if (
      currEval.feasible &&
      (currEval.totalPriority > bestPriority ||
        (currEval.totalPriority === bestPriority && currEval.totalCost < bestCost))
    ) {
      bestPriority = currEval.totalPriority;
      bestCost = currEval.totalCost;
      bestSeq = route;
      bestSteps = currEval.steps;
    }
  }

  // ==========================================================================
  // فاز ۳: ساخت خروجی نهایی، تشخیص ایستگاه‌های حذف‌شده و پیشنهاد شروع زودتر
  // ==========================================================================
  // ---- حرکت دیرتر به‌جای انتظار پشت در بسته ----
  // اگر کاربر الان (مثلاً ۱۱:۳۰) راه بیفتد و گالری‌ها ۱۶:۰۰ باز شوند، برنامه چند ساعت «انتظار» نشان می‌داد.
  // با همان ترتیب، شروع را تا جایی عقب می‌اندازیم که انتظار کم شود و هیچ توقفی دیر نشود
  // (فرمول کلاسیک forward slack: D ≤ مجموع انتظارِ تا توقف k + حاشیه‌ی تا تعطیلی k، برای هر k).
  let departureDelayMinutes = 0;
  if (bestSeq.length > 0) {
    const waitBefore = bestSteps.reduce((a, st) => a + st.waitMin, 0);
    if (waitBefore > 0) {
      let cumWait = 0;
      let maxDelay = Infinity;
      for (const st of bestSteps) {
        cumWait += st.waitMin;
        maxDelay = Math.min(maxDelay, cumWait + Math.max(0, st.closingMin - st.departureMin));
      }
      // گرد به ۵ دقیقه‌ی پایین‌تر تا ساعت حرکت خوانا باشد
      let delay = Math.floor(Math.min(waitBefore, maxDelay) / 5) * 5;
      // در حالت خودرو ضریب ترافیک با ساعت حرکت عوض می‌شود؛ اگر شدنی نبود کمی کمترش می‌کنیم
      while (delay > 0) {
        const ev = evaluateSequence(bestSeq, startMin + delay);
        const newWait = ev.steps.reduce((a, st) => a + st.waitMin, 0);
        if (ev.feasible && newWait < waitBefore) {
          bestSteps = ev.steps;
          departureDelayMinutes = delay;
          break;
        }
        delay -= 10;
      }
    }
  }
  const departureMin = startMin + departureDelayMinutes;

  const scheduledSet = new Set<number>(bestSeq);
  const scheduledStops: ScheduledStop[] = bestSeq.map((nodeIdx, i) => {
    const st = bestSteps[i];
    const g = nodes[nodeIdx];
    return {
      nodeIndex: nodeIdx,
      id: g.id,
      name: g.name,
      arrivalTimeMin: st.arrivalMin,
      arrivalTimeFormatted: formatMinutesToTime(st.arrivalMin),
      waitMinutes: st.waitMin,
      visitStartMin: st.visitStartMin,
      visitStartFormatted: formatMinutesToTime(st.visitStartMin),
      departureTimeMin: st.departureMin,
      departureTimeFormatted: formatMinutesToTime(st.departureMin),
      effectiveDwellMinutes: st.effectiveDwell,
      isCompressedVisit: st.shortageMin > 0,
      travelMinutesFromPrev: st.travelMin,
      closingTimeMin: st.closingMin,
      closingTimeFormatted: formatMinutesToTime(st.closingMin),
      slackMinutesBeforeClose: st.closingMin - st.departureMin
    };
  });

  const lastDepartureMin =
    scheduledStops.length > 0
      ? scheduledStops[scheduledStops.length - 1].departureTimeMin
      : departureMin;
  const lastVisitedIdx = bestSeq.length > 0 ? bestSeq[bestSeq.length - 1] : -1;

  const droppedStops: DroppedStop[] = [];
  let maxShortfall = 0;

  for (let i = 0; i < n; i++) {
    if (!scheduledSet.has(i)) {
      const g = nodes[i];
      const trFromLast = lastVisitedIdx === -1 ? 0 : getTravelMin(lastVisitedIdx, i, lastDepartureMin);
      const earliestArr = lastDepartureMin + trFromLast;
      const shortfall = Math.max(0, earliestArr + g.minDwell - g.latestCloseMin);
      if (shortfall > maxShortfall) maxShortfall = shortfall;

      const reason =
        startMin + g.minDwell > g.latestCloseMin
          ? 'ALREADY_CLOSED_AT_START'
          : earliestArr + g.minDwell > g.latestCloseMin
          ? 'CLOSED_BEFORE_ARRIVAL'
          : 'TIME_BUDGET_EXCEEDED';

      droppedStops.push({
        nodeIndex: i,
        id: g.id,
        name: g.name,
        reason,
        closingTimeFormatted: formatMinutesToTime(g.latestCloseMin),
        earliestPossibleArrivalFormatted: formatMinutesToTime(earliestArr),
        shortfallMinutes: shortfall
      });
    }
  }

  let suggestedEarlierStartMinutes: number | null = null;
  if (droppedStops.length > 0 && maxShortfall > 0 && maxShortfall <= 180) {
    suggestedEarlierStartMinutes = Math.ceil((maxShortfall + 10) / 15) * 15;
  }

  const totalTravelMinutes = scheduledStops.reduce((acc, s) => acc + s.travelMinutesFromPrev, 0);
  const totalWaitMinutes = scheduledStops.reduce((acc, s) => acc + s.waitMinutes, 0);
  const totalVisitMinutes = scheduledStops.reduce((acc, s) => acc + s.effectiveDwellMinutes, 0);
  const computeTimeMs =
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    isFullyFeasible: droppedStops.length === 0,
    orderedIndices: bestSeq,
    scheduledStops,
    droppedStops,
    totalTravelMinutes,
    totalWaitMinutes,
    totalVisitMinutes,
    routeStartFormatted: formatMinutesToTime(departureMin),
    routeEndFormatted: formatMinutesToTime(lastDepartureMin),
    departureDelayMinutes,
    suggestedEarlierStartMinutes,
    computeTimeMs: Number(computeTimeMs.toFixed(2))
  };
}

// ============================================================================
// ۳. حفظ سازگاری با امضای قبلی (Backward-Compatible Wrapper)
// ============================================================================
export function solveTspOrder(
  points: { lat: number; lng: number; openingHoursText?: string; dwellMinutes?: number }[],
  isRoundTrip: boolean = false,
  fixStart: boolean = false,
  fixEndNode: number = -1,
  startTime: string | number = '16:00'
): number[] {
  const galleries: GalleryNode[] = points.map((p, idx) => ({
    id: idx,
    lat: p.lat,
    lng: p.lng,
    openingHoursText: p.openingHoursText,
    dwellMinutes: p.dwellMinutes ?? 40
  }));

  const sol = solveTspWithTimeWindows(galleries, {
    startTime,
    isRoundTrip,
    fixStart,
    fixEndNode,
    travelMode: 'walking'
  });

  if (sol.orderedIndices.length < points.length) {
    const missing = sol.droppedStops.map((d) => d.nodeIndex);
    return [...sol.orderedIndices, ...missing];
  }
  return sol.orderedIndices;
}

export interface RouteOptimizerOptions {
  mode?: 'driving' | 'walking';
  isRoundTrip?: boolean;
  trafficCondition?: TrafficCondition;
  customStart?: { name: string; lat: number; lng: number };
  startGalleryId?: number | null;
  endGalleryId?: number | null;
  startTime?: string | number;
  /** The day the visit is planned for; gallery hours are read for it. */
  visitDate?: Date;
  dwellMinutes?: number;
  locale?: Locale;
}

/**
 * Optimizes the route among selected art galleries, factoring in Multi-Window TSP-TW and traffic models.
 * Supports choosing a specific start gallery, end gallery, or finding the global optimal time-aware sequence.
 */
export async function optimizeGalleryRoute(
  galleries: Gallery[],
  options: RouteOptimizerOptions = {}
): Promise<RouteOptimizationResult> {
  const mode = options.mode || 'driving';
  const isRoundTrip = options.isRoundTrip ?? false;
  const trafficCondition = options.trafficCondition || 'peak';
  const startTime = options.startTime ?? '16:00';
  const dwellMinutes = options.dwellMinutes ?? 40;
  const locale: Locale = options.locale ?? 'fa';
  const isEn = locale === 'en';

  if (galleries.length === 0) {
    throw new Error(
      isEn ? 'Please select at least one gallery for routing.' : 'لطفاً حداقل یک گالری را برای مسیریابی انتخاب کنید.'
    );
  }

  // Count how many stops are inside Tehran's Central Traffic Zone
  let trafficZoneWarningsCount = 0;
  galleries.forEach((g) => {
    if (isInTehranTrafficZone(g.address, g.lat, g.lng)) {
      trafficZoneWarningsCount++;
    }
  });

  // Re-order input galleries array if a startGalleryId or endGalleryId is explicitly chosen
  let workingGalleries = [...galleries];

  // 1. Position startGallery at the beginning
  let startGalleryFound = false;
  if (options.startGalleryId) {
    const sIdx = workingGalleries.findIndex((g) => g.id === options.startGalleryId);
    if (sIdx >= 0) {
      startGalleryFound = true;
      if (sIdx > 0) {
        const [startG] = workingGalleries.splice(sIdx, 1);
        workingGalleries.unshift(startG);
      }
    }
  }

  // 2. Position endGallery at the end
  if (options.endGalleryId && options.endGalleryId !== options.startGalleryId) {
    const eIdx = workingGalleries.findIndex((g) => g.id === options.endGalleryId);
    if (eIdx !== -1 && eIdx !== workingGalleries.length - 1) {
      const [endG] = workingGalleries.splice(eIdx, 1);
      workingGalleries.push(endG);
    }
  }

  const allPoints: { name: string; lat: number; lng: number; isCustom?: boolean; gallery?: Gallery }[] = [];
  if (options.customStart) {
    allPoints.push({
      name: normalizeOriginNameForLocale(options.customStart, isEn),
      lat: options.customStart.lat,
      lng: options.customStart.lng,
      isCustom: true
    });
  }
  workingGalleries.forEach((g) => {
    allPoints.push({
      name: isEn ? getGalleryDisplayNameEn(g) : getGalleryDisplayName(g),
      lat: g.lat,
      lng: g.lng,
      gallery: g
    });
  });

  const hasFixedStart = Boolean(options.customStart || startGalleryFound);
  // موقعیت کاربر (اگر هست) و بعد گالری شروع انتخابی کاربر، هر دو ثابت در ابتدای مسیر
  const fixedPrefixLength = (options.customStart ? 1 : 0) + (startGalleryFound ? 1 : 0);
  const hasFixedEnd = Boolean(
    options.endGalleryId &&
      !isRoundTrip &&
      options.endGalleryId !== options.startGalleryId &&
      workingGalleries.some((g) => g.id === options.endGalleryId)
  );
  const fixEndNode = hasFixedEnd ? allPoints.length - 1 : -1;

  // Build GalleryNode array for TSP-TW
  const galleryNodes: GalleryNode[] = allPoints.map((p, idx) => {
    const isCustom = Boolean(p.isCustom);
    return {
      id: p.gallery?.id ?? `origin-${idx}`,
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      openingHoursText: isCustom
        ? '00:00 الی 23:59'
        : (p.gallery && todayHoursText(p.gallery.id, options.visitDate)) || p.gallery?.hoursFa || p.gallery?.hours || p.gallery?.activeExhibition?.openingHours,
      dwellMinutes: isCustom ? 0 : dwellMinutes,
      minDwellMinutes: isCustom ? 0 : Math.max(15, Math.floor(dwellMinutes * 0.5)),
      priority: 1.0
    };
  });

  let osrmDurationMatrixMin: number[][] | undefined = undefined;

  // Try OSRM Table API first (with fast 1.5s timeout for network resilience)
  try {
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (!isOffline) {
      const coordsStr = allPoints.map((p) => `${p.lng},${p.lat}`).join(';');
      const osrmMode = mode === 'walking' ? 'walking' : 'driving';
      const tableUrl = `https://router.project-osrm.org/table/v1/${osrmMode}/${coordsStr}?annotations=duration,distance`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(tableUrl, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.code === 'Ok' && Array.isArray(data.durations)) {
          const fallback = buildBaseTravelMinutesMatrix(allPoints, mode);
          osrmDurationMatrixMin = data.durations.map((row: (number | null)[], i: number) =>
            row.map((sec: number | null, j: number) => {
              if (i === j) return 0;
              // سرور عمومی OSRM فقط پروفایل خودرو دارد؛ برای پیاده زمان را از مسافت می‌سازیم
              if (mode === 'walking') {
                const meters = data.distances?.[i]?.[j];
                if (typeof meters !== 'number') return fallback[i][j];
                return walkingMinutes(meters / 1000, allPoints[i], allPoints[j]);
              }
              // جفت نقطه‌ی بدون مسیر (null) نباید «۱ دقیقه» حساب شود
              return typeof sec === 'number' ? Math.max(1, Math.round(sec / 60)) : fallback[i][j];
            })
          );
        }
      }
    }
  } catch (err) {
    console.warn('OSRM Table API note (falling back to offline matrix):', err);
  }

  // Solve Multi-Window TSP-TW
  const tspTwSolution = solveTspWithTimeWindows(galleryNodes, {
    startTime,
    travelMode: mode,
    osrmDurationMatrixMin,
    fixStart: hasFixedStart,
    fixedPrefixLength,
    fixEndNode,
    isRoundTrip,
    applyTrafficModel: mode === 'driving',
    maxComputeTimeMs: 40
  });

  // Extract ordered galleries from feasible scheduled stops
  const scheduledIndices = tspTwSolution.orderedIndices;
  let orderedGalleries: Gallery[] = [];
  if (scheduledIndices.length > 0) {
    orderedGalleries = scheduledIndices
      .map((idx) => allPoints[idx].gallery)
      .filter((g): g is Gallery => !!g);
  }

  // If any galleries were dropped by TSP-TW, append them at the end so map pins remain complete
  if (tspTwSolution.droppedStops.length > 0) {
    const droppedIndices = tspTwSolution.droppedStops.map((d) => d.nodeIndex);
    const droppedGalleries = droppedIndices
      .map((idx) => allPoints[idx].gallery)
      .filter((g): g is Gallery => !!g);
    orderedGalleries = [...orderedGalleries, ...droppedGalleries];
  }

  if (orderedGalleries.length === 0) {
    orderedGalleries = workingGalleries;
  }

  // Halls in the same building (e.g. Shirin and Shirin II) are always visited back to back.
  orderedGalleries = groupColocatedStops(orderedGalleries, hasFixedEnd ? options.endGalleryId ?? undefined : undefined);

  // Calculate realistic road geometry and turn-by-turn legs
  const fixedRoute = await calculateFixedRoute(orderedGalleries, {
    mode,
    isRoundTrip,
    trafficCondition,
    customStart: options.customStart,
    locale
  });

  return {
    ...fixedRoute,
    trafficZoneWarningsCount,
    algorithmUsed: osrmDurationMatrixMin ? 'tsp-tw-osrm' : 'tsp-tw-offline',
    tspTwSolution
  };
}

/** Galleries closer than this share a building/courtyard: walking between them takes no time. */
const COLOCATED_M = 40;

/**
 * Moves every stop that shares a building with an earlier stop to directly after it, keeping the
 * solver's order otherwise. Travel matrices can make a same-address pair look non-adjacent
 * (one-way streets, OSRM snapping the two points to different roads), which splits the visit.
 */
export function groupColocatedStops(ordered: Gallery[], fixedEndId?: number): Gallery[] {
  const result: Gallery[] = [];
  const used = new Set<number>();
  for (let i = 0; i < ordered.length; i++) {
    const g = ordered[i];
    if (used.has(i)) continue;
    used.add(i);
    result.push(g);
    for (let j = i + 1; j < ordered.length; j++) {
      const h = ordered[j];
      if (used.has(j) || h.id === fixedEndId) continue;
      if (haversineDistance(g.lat, g.lng, h.lat, h.lng) * 1000 <= COLOCATED_M) {
        used.add(j);
        result.push(h);
      }
    }
  }
  return result;
}

/**
 * Calculates exact route metrics and geometry for a manual sequence of galleries
 * (e.g. after manual up/down swap or reversing the route).
 */
export async function calculateFixedRoute(
  orderedGalleries: Gallery[],
  options: {
    mode?: 'driving' | 'walking';
    isRoundTrip?: boolean;
    trafficCondition?: TrafficCondition;
    customStart?: { name: string; lat: number; lng: number };
    locale?: Locale;
  } = {}
): Promise<RouteOptimizationResult> {
  const mode = options.mode || 'driving';
  const isRoundTrip = options.isRoundTrip ?? false;
  const trafficCondition = options.trafficCondition || 'peak';
  const locale: Locale = options.locale ?? 'fa';
  const isEn = locale === 'en';
  const trafficMultiplier = mode === 'walking' ? 1.0 : TRAFFIC_MODELS[trafficCondition].multiplier;

  if (orderedGalleries.length === 0) {
    throw new Error(isEn ? 'No galleries selected for routing.' : 'گالری‌ای برای مسیریابی انتخاب نشده است.');
  }

  let trafficZoneWarningsCount = 0;
  orderedGalleries.forEach((g) => {
    if (isInTehranTrafficZone(g.address, g.lat, g.lng)) {
      trafficZoneWarningsCount++;
    }
  });

  const normalizedCustomStart = options.customStart
    ? {
        ...options.customStart,
        name: normalizeOriginNameForLocale(options.customStart, isEn)
      }
    : undefined;

  const allPoints: { name: string; lat: number; lng: number; gallery?: Gallery }[] = [];
  if (normalizedCustomStart) {
    allPoints.push({
      name: normalizedCustomStart.name,
      lat: normalizedCustomStart.lat,
      lng: normalizedCustomStart.lng
    });
  }
  orderedGalleries.forEach((g) => {
    allPoints.push({
      name: isEn ? getGalleryDisplayNameEn(g) : getGalleryDisplayName(g),
      lat: g.lat,
      lng: g.lng,
      gallery: g
    });
  });

  // Try OSRM Route API for exact road routing along the user's fixed sequence
  try {
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (isOffline) {
      throw new Error('Offline mode: skipping foreign OSRM routing');
    }

    const coords = allPoints.map((p) => `${p.lng},${p.lat}`);
    if (isRoundTrip && allPoints.length > 1) {
      coords.push(`${allPoints[0].lng},${allPoints[0].lat}`);
    }
    const coordsStr = coords.join(';');
    const osrmMode = mode === 'walking' ? 'walking' : 'driving';
    const routeUrl = `https://router.project-osrm.org/route/v1/${osrmMode}/${coordsStr}?overview=full&geometries=geojson&steps=false`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(routeUrl, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const geometryCoords: [number, number][] = (route.geometry?.coordinates || []).map(
          (c: [number, number]) => [c[1], c[0]]
        );

        const legs: RouteLeg[] = (route.legs || []).map((leg: any, idx: number) => {
          const from = allPoints[idx]?.name || (isEn ? `Stop ${idx + 1}` : `توقف ${idx + 1}`);
          const nextIdx = (idx + 1) % allPoints.length;
          const to = isRoundTrip && idx === allPoints.length - 1
            ? allPoints[0]?.name || (isEn ? 'Start' : 'نقطه آغاز')
            : allPoints[nextIdx]?.name || (isEn ? `Stop ${idx + 2}` : `توقف ${idx + 2}`);

          const a = allPoints[idx];
          const b = isRoundTrip && idx === allPoints.length - 1 ? allPoints[0] : allPoints[nextIdx];
          const roadKm = (leg.distance || 0) / 1000;
          // پیاده: مسافت خیابانی سقف دارد (پیاده محدود به یک‌طرفه‌ها نیست) و زمان از مسافت ساخته می‌شود
          const legKm = mode === 'walking' && a && b ? walkingKm(roadKm, a, b) : roadKm;
          const baseDurMin =
            mode === 'walking' && a && b
              ? walkingMinutes(roadKm, a, b)
              : Math.max(1, Math.round((leg.duration || 0) / 60));
          const durWithTrafficMin = Math.max(1, Math.round(baseDurMin * trafficMultiplier));

          return {
            fromName: from,
            toName: to,
            distanceKm: parseFloat(legKm.toFixed(2)),
            durationMin: baseDurMin,
            durationWithTrafficMin: durWithTrafficMin,
            summary: leg.summary || '',
            steps: []
          };
        });

        const totalDistKm =
          mode === 'walking'
            ? parseFloat(legs.reduce((acc, l) => acc + l.distanceKm, 0).toFixed(2))
            : parseFloat(((route.distance || 0) / 1000).toFixed(2));
        const totalDurationMin =
          mode === 'walking'
            ? Math.max(1, legs.reduce((acc, l) => acc + l.durationMin, 0))
            : Math.max(1, Math.round((route.duration || 0) / 60));
        const totalDurationWithTrafficMin = Math.max(1, Math.round(totalDurationMin * trafficMultiplier));

        return {
          orderedGalleries,
          totalDistanceKm: totalDistKm,
          totalDurationMin,
          totalDurationWithTrafficMin,
          trafficMultiplier,
          trafficCondition,
          trafficZoneWarningsCount,
          legs,
          geometryCoords,
          isRoundTrip,
          mode,
          originPoint: normalizedCustomStart,
          algorithmUsed: 'osrm-route'
        };
      }
    }
  } catch (err) {
    console.warn('OSRM route request note:', err);
  }

  // Fallback: Haversine distance matrix calculations
  const avgSpeedKmH = mode === 'walking' ? 4.5 : 24;
  const legs: RouteLeg[] = [];
  let totalDistanceKm = 0;
  const geometryCoords: [number, number][] = [];

  for (let i = 0; i < allPoints.length - 1; i++) {
    const p1 = allPoints[i];
    const p2 = allPoints[i + 1];
    const dist = haversineDistance(p1.lat, p1.lng, p2.lat, p2.lng) * 1.35;
    const durMin = Math.max(2, Math.round((dist / avgSpeedKmH) * 60));
    const durWithTraffic = Math.max(2, Math.round(durMin * trafficMultiplier));
    totalDistanceKm += dist;

    legs.push({
      fromName: p1.name,
      toName: p2.name,
      distanceKm: parseFloat(dist.toFixed(2)),
      durationMin: durMin,
      durationWithTrafficMin: durWithTraffic,
      summary: isEn ? 'City streets' : 'خیابان‌های شهری'
    });

    geometryCoords.push([p1.lat, p1.lng]);
    geometryCoords.push([(p1.lat + p2.lat) / 2, (p1.lng + p2.lng) / 2]);
  }

  const lastP = allPoints[allPoints.length - 1];
  geometryCoords.push([lastP.lat, lastP.lng]);

  if (isRoundTrip && allPoints.length > 1) {
    const pFirst = allPoints[0];
    const dist = haversineDistance(lastP.lat, lastP.lng, pFirst.lat, pFirst.lng) * 1.35;
    const durMin = Math.max(2, Math.round((dist / avgSpeedKmH) * 60));
    const durWithTraffic = Math.max(2, Math.round(durMin * trafficMultiplier));
    totalDistanceKm += dist;

    legs.push({
      fromName: lastP.name,
      toName: pFirst.name,
      distanceKm: parseFloat(dist.toFixed(2)),
      durationMin: durMin,
      durationWithTrafficMin: durWithTraffic,
      summary: isEn ? 'Return to start' : 'بازگشت به نقطه آغاز'
    });
    geometryCoords.push([pFirst.lat, pFirst.lng]);
  }

  const totalBaseDur = Math.round((totalDistanceKm / avgSpeedKmH) * 60);

  return {
    orderedGalleries,
    totalDistanceKm: parseFloat(totalDistanceKm.toFixed(2)),
    totalDurationMin: totalBaseDur,
    totalDurationWithTrafficMin: Math.round(totalBaseDur * trafficMultiplier),
    trafficMultiplier,
    trafficCondition,
    trafficZoneWarningsCount,
    legs,
    geometryCoords,
    isRoundTrip,
    mode,
    originPoint: normalizedCustomStart,
    algorithmUsed: 'fixed-matrix'
  };
}

/**
 * Deep links for Google Maps, Neshan, Balad, Waze
 */
export function buildGoogleMapsUrl(
  orderedGalleries: Gallery[],
  origin?: { lat: number; lng: number },
  mode: 'driving' | 'walking' = 'driving',
  isRoundTrip: boolean = false
): string {
  if (!orderedGalleries || orderedGalleries.length === 0) return '';
  const travelParam = mode === 'walking' ? '&travelmode=walking' : '&travelmode=driving';

  // Round-trip loop: return to origin (if set) or back to the first gallery
  if (isRoundTrip) {
    if (origin && origin.lat && origin.lng) {
      const dest = `${origin.lat},${origin.lng}`;
      const waypoints = orderedGalleries.map((g) => `${g.lat},${g.lng}`).join('|');
      return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${encodeURIComponent(dest)}${waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''}${travelParam}`;
    }
    if (orderedGalleries.length >= 2) {
      const first = `${orderedGalleries[0].lat},${orderedGalleries[0].lng}`;
      const waypoints = orderedGalleries.map((g) => `${g.lat},${g.lng}`).join('|');
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(first)}&waypoints=${encodeURIComponent(waypoints)}${travelParam}`;
    }
  }

  // 1. Single gallery destination: navigate directly from current user GPS position
  if (orderedGalleries.length === 1) {
    const g = orderedGalleries[0];
    if (origin && origin.lat && origin.lng && (origin.lat !== g.lat || origin.lng !== g.lng)) {
      return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${g.lat},${g.lng}${travelParam}`;
    }
    // Omitting origin forces Google Maps to use device's live current GPS location
    return `https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lng}${travelParam}`;
  }

  // 2. Multi-stop tour itinerary:
  const destinationPoint = `${orderedGalleries[orderedGalleries.length - 1].lat},${orderedGalleries[orderedGalleries.length - 1].lng}`;

  // If an explicit origin point is provided (e.g. GPS or chosen hub), include it
  if (origin && origin.lat && origin.lng) {
    const waypoints = orderedGalleries
      .slice(0, -1)
      .map((g) => `${g.lat},${g.lng}`)
      .join('|');

    let url = `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${encodeURIComponent(destinationPoint)}${travelParam}`;
    if (waypoints) {
      url += `&waypoints=${encodeURIComponent(waypoints)}`;
    }
    return url;
  }

  // When no fixed origin is specified: NEVER route from Gallery 1 to Gallery 2!
  // Omitting origin forces Google Maps to route from the user's real-world current GPS location
  // to Gallery 1, then Gallery 2, etc. (All galleries up to the last are waypoints, last is destination)
  const waypoints = orderedGalleries
    .slice(0, -1)
    .map((g) => `${g.lat},${g.lng}`)
    .join('|');

  let url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinationPoint)}${travelParam}`;
  if (waypoints) {
    url += `&waypoints=${encodeURIComponent(waypoints)}`;
  }
  return url;
}

/**
 * Google Maps opens at most 3 waypoints (4 stops) from a link in a phone browser, 9 elsewhere,
 * and silently drops the rest. A longer route is handed over in parts, in order.
 * https://developers.google.com/maps/documentation/urls/quick-reference
 */
export const GOOGLE_STOPS_PER_LINK = { phone: 4, desktop: 10 };

export function isPhoneBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || Boolean(window.matchMedia?.('(pointer: coarse)').matches);
}

/** `first`/`last` are 1-based stop numbers; a part that only returns to the start has first > last. */
export function splitGoogleMapsRoute(
  orderedGalleries: Gallery[],
  origin: { lat: number; lng: number } | undefined,
  mode: 'driving' | 'walking',
  isRoundTrip: boolean,
  perLink: number
): { url: string; first: number; last: number }[] {
  const n = orderedGalleries?.length || 0;
  if (!n) return [];
  const home = origin && origin.lat && origin.lng ? (origin as Gallery) : n > 1 ? orderedGalleries[0] : null;
  const back = isRoundTrip ? home : null;
  const points = back ? [...orderedGalleries, back] : orderedGalleries;
  if (points.length <= perLink) {
    return [{ url: buildGoogleMapsUrl(orderedGalleries, origin, mode, isRoundTrip), first: 1, last: n }];
  }
  const parts: { url: string; first: number; last: number }[] = [];
  for (let i = 0; i < points.length; i += perLink) {
    // Later parts start from wherever the visitor is, which is the last stop of the part before.
    parts.push({
      url: buildGoogleMapsUrl(points.slice(i, i + perLink), i === 0 ? origin : undefined, mode),
      first: i + 1,
      last: Math.min(n, i + perLink)
    });
  }
  return parts;
}

export function buildNeshanUrl(
  gallery: Gallery,
  origin?: { lat: number; lng: number },
  mode: 'driving' | 'walking' = 'driving'
): string {
  if (!gallery) return '';
  const typeParam = mode === 'walking' ? 'foot' : 'drive';
  if (origin && origin.lat && origin.lng && (origin.lat !== gallery.lat || origin.lng !== gallery.lng)) {
    return `https://neshan.org/maps?origin=${origin.lat},${origin.lng}&destination=${gallery.lat},${gallery.lng}&type=${typeParam}`;
  }
  // Launch Neshan directions directly to destination from current live location
  return `https://neshan.org/maps?destination=${gallery.lat},${gallery.lng}&type=${typeParam}`;
}

export function buildBaladUrl(
  gallery: Gallery,
  origin?: { lat: number; lng: number }
): string {
  if (!gallery) return '';
  if (origin && origin.lat && origin.lng && (origin.lat !== gallery.lat || origin.lng !== gallery.lng)) {
    return `https://balad.ir/directions/driving?destination=${gallery.lat}%2C${gallery.lng}&origin=${origin.lat}%2C${origin.lng}`;
  }
  return `https://balad.ir/directions/driving?destination=${gallery.lat}%2C${gallery.lng}`;
}

export function buildWazeUrl(gallery: Gallery): string {
  if (!gallery) return '';
  return `https://www.waze.com/ul?ll=${gallery.lat}%2C${gallery.lng}&navigate=yes&zoom=17`;
}

export function exportToGpx(
  title: string,
  orderedGalleries: Gallery[],
  coords: [number, number][],
  origin?: { name: string; lat: number; lng: number },
  locale: Locale = 'fa'
): string {
  const isEn = locale === 'en';
  const originXml = origin
    ? `  <wpt lat="${origin.lat}" lon="${origin.lng}">
    <name>${isEn ? 'Start' : 'مبدأ حرکت'}: ${escapeXml(origin.name)}</name>
    <desc>${isEn ? 'Art Gallery Tour Starting Point' : 'نقطه شروع تور گالری‌های هنری'}</desc>
  </wpt>\n`
    : '';

  const waypointsXml = orderedGalleries
    .map(
      (g, idx) => `  <wpt lat="${g.lat}" lon="${g.lng}">
    <name>${isEn ? `Stop ${idx + 1}` : `توقف ${idx + 1}`}: ${escapeXml(isEn ? getGalleryDisplayNameEn(g) : getGalleryDisplayName(g))}</name>
    <desc>${escapeXml(isEn ? formatGalleryAddressEn(g) : (g.addressFa || g.address))}</desc>
  </wpt>`
    )
    .join('\n');

  const trackPointsXml = coords
    .map((pt) => `      <trkpt lat="${pt[0]}" lon="${pt[1]}"></trkpt>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Art Gallery Route Optimizer" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(title)}</name>
    <desc>${isEn ? 'Optimized Tehran Art Gasht Route' : 'مسیر بهینه آرت‌گشت تهران'}</desc>
    <time>${new Date().toISOString()}</time>
  </metadata>
${originXml}${waypointsXml}
  <trk>
    <name>${escapeXml(title)} Track</name>
    <trkseg>
${trackPointsXml}
    </trkseg>
  </trk>
</gpx>`;
}

function escapeXml(unsafe: string): string {
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '\'':
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return c;
    }
  });
}
