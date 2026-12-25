import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { InstagramGlyph } from './InstagramGlyph';
import { useLocale } from '../i18n/LocaleContext';
import { track } from '../utils/analytics';
import { instagramUrl } from '../utils/instagram';
import { POPUP_MIN_SECONDS, popupAllowed, readPopupMemory, rememberPopup, scrolledEnough } from '../utils/instagramPopup';

/**
 * «ایستگاه آخر»: one line runs past the Azadi and Milad towers and ends as the Instagram mark.
 * A card in the corner, not a modal: the page stays usable and focus is not taken.
 * `blocked` hides it while a dialog, a toast or the install prompt is on screen.
 */
export const InstagramFollowPopup: React.FC<{ blocked: boolean }> = ({ blocked }) => {
  const { isEn, dir } = useLocale();
  const [due, setDue] = useState(false);
  const [done, setDone] = useState(false);
  const shownRef = useRef(false);
  const preview = useRef(false);
  const visible = due && !done && !blocked;

  useEffect(() => {
    // ?popup=instagram shows the card at once, to look at it on a real phone.
    if (new URLSearchParams(window.location.search).get('popup') === 'instagram') {
      preview.current = true;
      setDue(true);
      return;
    }
    if (!popupAllowed(readPopupMemory(), Date.now())) return;
    let longEnough = false;
    const check = () => {
      if (!longEnough || !scrolledEnough(window.scrollY, window.innerHeight, document.documentElement.scrollHeight)) return;
      setDue(true);
      window.removeEventListener('scroll', check);
    };
    const timer = window.setTimeout(() => {
      longEnough = true;
      check();
    }, POPUP_MIN_SECONDS * 1000);
    window.addEventListener('scroll', check, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', check);
    };
  }, []);

  const close = () => {
    rememberPopup(Date.now());
    setDone(true);
    track('instagram_popup_closed');
  };

  useEffect(() => {
    if (!visible) return;
    if (!shownRef.current) {
      shownRef.current = true;
      track('instagram_popup_shown');
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  // The footer link counts as followed too, even while the card is waiting.
  if (!visible || (!preview.current && readPopupMemory() === 'followed')) return null;

  return (
    <aside
      dir={dir}
      role="dialog"
      aria-labelledby="ig-popup-title"
      className="fixed z-[45] inset-x-3 mx-auto max-w-[358px] bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] xl:inset-x-auto xl:left-6 xl:mx-0 xl:w-[358px] xl:bottom-6 overflow-hidden rounded-[28px] bg-white dark:bg-[#181d27] text-[#10335e] dark:text-gray-100 ring-1 ring-[#10335e]/10 dark:ring-white/10 shadow-[0_18px_40px_-8px_rgba(16,51,94,0.38)] animate-in fade-in slide-in-from-bottom-5 duration-300"
    >
      <svg viewBox="0 0 358 194" className="block w-full h-auto" aria-hidden="true">
        <path
          className="ig-popup-line"
          pathLength={1000}
          strokeDasharray={1000}
          d="M358 176H344C328 160 319 138 317 112V104H289V112C287 138 278 160 262 176H285C286 156 293 144 303 140C313 144 320 156 321 176H238L234 92C243 90 247 82 244 73H233L231.5 34L230 73H219C216 82 220 90 229 92L225 176C216 176 210 164 202 164C194 164 190 176 180 176H76A36 36 0 0 1 40 140V84A36 36 0 0 1 76 48H132A36 36 0 0 1 168 84V140A36 36 0 0 1 132 176C116 176 104 160 104 142A30 30 0 1 1 134 112A30 30 0 0 1 104 142"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle className="ig-popup-dot" cx="143" cy="73" r="7.5" fill="#F76B1C" />
      </svg>
      <button
        type="button"
        onClick={close}
        aria-label={isEn ? 'Close' : 'بستن'}
        className="absolute top-2 left-2 w-11 h-11 rounded-full flex items-center justify-center cursor-pointer hover:bg-[#10335e]/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-current"
      >
        <X className="w-5 h-5 stroke-[2.2]" aria-hidden="true" />
      </button>
      <div className="flex flex-col gap-3 px-5 pt-3 pb-5">
        <div className="flex flex-col gap-1">
          <h2 id="ig-popup-title" className="text-lg leading-[30px] font-bold">
            {isEn ? 'Last stop: Instagram' : 'ایستگاه آخر: اینستاگرام'}
          </h2>
          <p className="text-sm leading-6 font-medium text-[#4e5770] dark:text-[#a7b0c4]">
            {isEn ? 'See the ready Friday tours there too' : 'گشت‌های آمادهٔ هر جمعه را آنجا هم ببینید'}
          </p>
        </div>
        <a
          href={instagramUrl('scroll_popup')}
          target="_blank"
          rel="noopener"
          onClick={() => {
            rememberPopup('followed');
            setDone(true);
            track('instagram_clicked', { placement: 'scroll_popup' });
          }}
          className="min-h-12 px-5 py-3 rounded-full bg-[#3D5B99] text-white text-[15px] leading-6 font-bold flex items-center justify-center gap-2 hover:brightness-110 active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[#3D5B99] dark:focus-visible:outline-[#A3C2E4]"
        >
          <InstagramGlyph className="w-5 h-5" />
          <span>{isEn ? 'Follow Art Gasht' : 'دنبال کردن آرت‌گشت'}</span>
        </a>
      </div>
    </aside>
  );
};
