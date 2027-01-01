import React from 'react';
import { Download } from 'lucide-react';
import { ClayThemeToggle } from './ClayThemeToggle';
import { useLocale } from '../i18n/LocaleContext';

interface HeaderProps {
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onTriggerInstall?: () => void;
  isStandalone?: boolean;
}

export const APP_VERSION = 'بتا V 1.259';

export const Header: React.FC<HeaderProps> = ({
  isDarkMode,
  onToggleDarkMode,
  onTriggerInstall,
  isStandalone = false
}) => {
  const { locale, isEn, switchLocale, getLocaleHref } = useLocale();
  const nextLocale = isEn ? 'fa' : 'en';

  return (
    <header
      className="sticky top-0 [@media(max-height:500px)]:static z-40 bg-[#f4f6fa]/95 dark:bg-[#131722]/95 backdrop-blur-md border-b border-[#E1E1E1] dark:border-stone-800 transition-colors duration-200"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-20 sm:h-22 md:h-24 flex items-center justify-between gap-2 sm:gap-4">
        {/* Zone 1: Brand Wordmark Logo (Prominent, Sole Main Logo, Start-Aligned Subtitle) */}
        <div className="flex items-center min-w-0">
          <a
            href={isEn ? '/en' : '/'}
            className="flex flex-col justify-center text-start text-inherit no-underline group min-w-0"
          >
            {/* English Brand Wordmark (Primary Logo, Enlarged) */}
            <div className="flex items-center group-hover:opacity-95 transition-opacity">
              <img
                src="./icons/brand-wordmark-light.svg?v=1.259"
                alt="art gasht"
                width="160"
                height="48"
                decoding="async"
                className="h-8 sm:h-10 md:h-12 w-auto object-contain block dark:hidden"
              />
              <img
                src="./icons/brand-wordmark-dark.svg?v=1.259"
                alt="art gasht"
                width="160"
                height="48"
                decoding="async"
                className="h-8 sm:h-10 md:h-12 w-auto object-contain hidden dark:block"
              />
            </div>
            {/* Slogan with comfortable breathing room below wordmark (strictly single-line) */}
            <p className={`${isEn ? 'text-[11px] sm:text-sm tracking-[-0.01em] sm:tracking-normal' : 'text-2xs sm:text-sm'} font-semibold text-[#3D5B99] dark:text-[#A3C2E4] text-start mt-1.5 sm:mt-2 leading-tight whitespace-nowrap truncate`}>
              {isEn ? 'Smart Gallery Route Planner' : 'مسیریاب هوشمند گالری‌های هنری'}
            </p>
          </a>
        </div>

        {/* Zone 2: Actions Group (PWA Install + Language Pill + Day/Night Toggle) */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* PWA Install Button (Hidden if already in standalone app mode) */}
          {!isStandalone && onTriggerInstall && (
            <button
              onClick={onTriggerInstall}
              title={isEn ? 'Install App (PWA)' : 'نصب اپلیکیشن روی گوشی یا رایانه (PWA)'}
              aria-label={isEn ? 'Install App' : 'نصب اپ'}
              className="clay-button clay-base w-9 h-9 sm:w-auto sm:px-3 sm:py-2 flex items-center justify-center gap-1.5 text-xs font-bold text-[#3D5B99] dark:text-[#A3C2E4] hover:scale-105 active:scale-95 transition-all shrink-0 cursor-pointer rounded-full whitespace-nowrap"
            >
              <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 stroke-[2.2]" />
              <span className="hidden sm:inline">{isEn ? 'Install' : 'نصب اپ'}</span>
            </button>
          )}

          {/* Compact Language Switch Pill (FA / EN) */}
          <a
            href={getLocaleHref(nextLocale)}
            onClick={(e) => {
              e.preventDefault();
              switchLocale(nextLocale);
            }}
            hrefLang={nextLocale}
            title={isEn ? 'مشاهده نسخه فارسی' : 'Switch to English (/en)'}
            aria-label={isEn ? 'Switch language to Persian' : 'Switch language to English'}
            className="clay-button clay-base font-ubuntu h-9 px-2.5 sm:px-3 flex items-center justify-center gap-1 text-2xs sm:text-xs font-bold rounded-full shrink-0 cursor-pointer hover:scale-105 active:scale-95 transition-all no-underline whitespace-nowrap"
          >
            <span className={locale === 'fa' ? 'text-[#F76B1C]' : 'text-stone-400 dark:text-stone-500'}>
              FA
            </span>
            <span className="text-stone-300 dark:text-stone-600">/</span>
            <span className={locale === 'en' ? 'text-[#F76B1C]' : 'text-stone-400 dark:text-stone-500'}>
              EN
            </span>
          </a>

          {/* Animated Claymorphic Day/Night Theme Switch */}
          <ClayThemeToggle isDarkMode={isDarkMode} onToggle={onToggleDarkMode} />
        </div>
      </div>
    </header>
  );
};
