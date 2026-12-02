import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

export type Locale = 'fa' | 'en';

interface LocaleContextValue {
  locale: Locale;
  isEn: boolean;
  dir: 'rtl' | 'ltr';
  switchLocale: (next: Locale) => void;
  getLocaleHref: (target: Locale) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function detectLocaleFromLocation(): Locale {
  if (typeof window === 'undefined') return 'fa';
  const pathname = window.location.pathname || '/';
  const search = window.location.search || '';
  if (pathname === '/en' || pathname.startsWith('/en/')) {
    return 'en';
  }
  try {
    const params = new URLSearchParams(search);
    if (params.get('lang') === 'en') return 'en';
  } catch {}
  return 'fa';
}

export function buildLocaleUrl(target: Locale): string {
  if (typeof window === 'undefined') return target === 'en' ? '/en' : '/';
  const { pathname, search, hash } = window.location;

  // Subpath hosting (e.g. GitHub Pages /anti-gallery/) uses ?lang=en fallback
  if (pathname.startsWith('/anti-gallery')) {
    const params = new URLSearchParams(search);
    if (target === 'en') {
      params.set('lang', 'en');
    } else {
      params.delete('lang');
    }
    const qs = params.toString();
    return `${pathname}${qs ? `?${qs}` : ''}${hash || ''}`;
  }

  let nextPath = pathname || '/';
  if (target === 'en') {
    if (nextPath === '/' || nextPath === '/index.html') {
      nextPath = '/en';
    } else if (nextPath !== '/en' && !nextPath.startsWith('/en/')) {
      nextPath = `/en${nextPath.startsWith('/') ? '' : '/'}${nextPath}`;
    } else if (nextPath === '/en/') {
      nextPath = '/en';
    }
  } else {
    if (nextPath === '/en' || nextPath === '/en/') {
      nextPath = '/';
    } else if (nextPath.startsWith('/en/')) {
      nextPath = nextPath.slice(3) || '/';
    }
  }

  // Strip ?lang= if transitioning cleanly via path
  let cleanSearch = search;
  try {
    const params = new URLSearchParams(search);
    if (params.has('lang')) {
      params.delete('lang');
      const qs = params.toString();
      cleanSearch = qs ? `?${qs}` : '';
    }
  } catch {}

  return `${nextPath}${cleanSearch}${hash || ''}`;
}

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocale] = useState<Locale>(() => detectLocaleFromLocation());

  useEffect(() => {
    const onPopState = () => {
      setLocale(detectLocaleFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const isEn = locale === 'en';
    const docEl = document.documentElement;
    docEl.lang = isEn ? 'en' : 'fa';
    docEl.dir = isEn ? 'ltr' : 'rtl';
    if (document.body) {
      document.body.dir = isEn ? 'ltr' : 'rtl';
    }

    document.title = isEn
      ? 'Art Gasht | Smart Art Gallery Route Planner'
      : 'آرت‌گشت | مسیریاب هوشمند گالری‌های هنری';

    const desc = isEn
      ? 'Plan and optimize the best Tehran art gallery route with opening hours, live map, and traffic estimates.'
      : 'برنامه‌ریزی و بهینه‌سازی بهترین مسیر بازدید از گالری‌های هنری با نقشه دقیق و تخمین ترافیک تهران';

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', document.title);

    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);
  }, [locale]);

  const switchLocale = useCallback((next: Locale) => {
    const targetUrl = buildLocaleUrl(next);
    if (typeof window !== 'undefined') {
      const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (currentFull !== targetUrl) {
        window.history.pushState(null, '', targetUrl);
      }
    }
    setLocale(next);
  }, []);

  const getLocaleHref = useCallback((target: Locale) => {
    return buildLocaleUrl(target);
  }, [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      isEn: locale === 'en',
      dir: locale === 'en' ? 'ltr' : 'rtl',
      switchLocale,
      getLocaleHref
    }),
    [locale, switchLocale, getLocaleHref]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    const locale = detectLocaleFromLocation();
    return {
      locale,
      isEn: locale === 'en',
      dir: locale === 'en' ? 'ltr' : 'rtl',
      switchLocale: (next: Locale) => {
        if (typeof window !== 'undefined') {
          window.location.assign(buildLocaleUrl(next));
        }
      },
      getLocaleHref: (target: Locale) => buildLocaleUrl(target)
    };
  }
  return ctx;
}
