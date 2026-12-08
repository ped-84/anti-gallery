import React, { useState } from 'react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { X, Flag, Check } from 'lucide-react';
import { useLocale } from '../i18n/LocaleContext';
import { track } from '../utils/analytics';
import { APP_VERSION } from './Header';

interface ReportProblemModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Short context, e.g. number of galleries in the route. No personal data. */
  context?: string;
}

const KINDS: { id: string; fa: string; en: string }[] = [
  { id: 'gallery_info', fa: 'اطلاعات گالری یا نمایشگاه اشتباه است', en: 'Wrong gallery or show info' },
  { id: 'hours', fa: 'ساعت کار یا تاریخ اشتباه است', en: 'Wrong hours or dates' },
  { id: 'route', fa: 'مسیر یا ترتیب گشت مشکل دارد', en: 'Route or order looks wrong' },
  { id: 'broken', fa: 'چیزی کار نمی‌کند یا کند است', en: 'Something is broken or slow' },
  { id: 'idea', fa: 'پیشنهاد دارم', en: 'I have a suggestion' },
  { id: 'other', fa: 'چیز دیگر', en: 'Something else' }
];

export const ReportProblemModal: React.FC<ReportProblemModalProps> = ({ isOpen, onClose, context }) => {
  const { isEn, dir } = useLocale();
  const [kind, setKind] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [contact, setContact] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const submit = async () => {
    if (!kind || state === 'sending') return;
    setState('sending');
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          text: text.trim().slice(0, 1500),
          contact: contact.trim().slice(0, 40),
          page: window.location.pathname,
          version: APP_VERSION,
          lang: isEn ? 'en' : 'fa',
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          context: (context || '').slice(0, 120)
        })
      });
      if (!res.ok) throw new Error(String(res.status));
      track('problem_reported', { kind });
      setState('sent');
    } catch {
      setState('error');
    }
  };

  const close = () => {
    onClose();
    // Reset for the next time it opens.
    setTimeout(() => {
      setKind(null);
      setText('');
      setContact('');
      setState('idle');
    }, 200);
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={close}
    >
      <div
        className="w-full max-w-md clay-card bg-white dark:bg-[#181d27] border border-[#E1E1E1] dark:border-stone-800 shadow-2xl rounded-3xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        dir={dir}
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Report a problem' : 'گزارش مشکل'}
      >
        <div className="flex items-center justify-between p-4 border-b border-[#E1E1E1] dark:border-stone-800 bg-[#f8fafc] dark:bg-[#131722]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#F76B1C] text-white flex items-center justify-center shrink-0">
              <Flag className="w-4 h-4 stroke-[2.4]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1d2d4c] dark:text-white leading-tight">
                {isEn ? 'Report a problem' : 'گزارش مشکل'}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                {isEn ? 'Takes 10 seconds. Contact is optional.' : '۱۰ ثانیه وقت می‌گیرد. آیدی تلگرام اختیاری است.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-500 dark:text-stone-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title={isEn ? 'Close' : 'بستن'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {state === 'sent' ? (
          <div className="p-6 flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center">
              <Check className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-sm font-bold text-stone-800 dark:text-stone-100">
              {isEn ? 'Thank you! We got it.' : 'ممنون! گزارشت رسید.'}
            </p>
            <button
              type="button"
              onClick={close}
              className="clay-button px-6 py-2.5 text-sm font-bold rounded-full bg-[#3D5B99] text-white cursor-pointer"
            >
              {isEn ? 'Close' : 'بستن'}
            </button>
          </div>
        ) : (
          <div className="p-4 flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {KINDS.map((k) => {
                const active = kind === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setKind(k.id)}
                    aria-pressed={active}
                    className={`px-3 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#3D5B99] text-white border-[#3D5B99]'
                        : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-[#3D5B99]'
                    }`}
                  >
                    {isEn ? k.en : k.fa}
                  </button>
                );
              })}
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1500}
              rows={4}
              placeholder={isEn ? 'Optional: what happened? Which gallery?' : 'اختیاری: چه شد؟ کدام گالری؟'}
              className="w-full rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131722] text-sm text-stone-800 dark:text-stone-100 p-3 outline-none focus:border-[#3D5B99] resize-none"
            />
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Telegram ID (optional, for the bug-hunt prize)' : 'آیدی تلگرام (اختیاری، برای جایزهٔ چالش باگ)'}
              </span>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                maxLength={40}
                dir="ltr"
                inputMode="text"
                autoComplete="off"
                placeholder="@username"
                className="w-full rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131722] text-sm text-stone-800 dark:text-stone-100 px-3 py-2.5 outline-none focus:border-[#3D5B99] font-ubuntu"
              />
            </label>
            {state === 'error' && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {isEn ? 'Could not send. Please try again.' : 'ارسال نشد. دوباره امتحان کن.'}
              </p>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={!kind || state === 'sending'}
              className="clay-button w-full py-3 rounded-full text-sm font-black text-white bg-[#F76B1C] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {state === 'sending' ? (isEn ? 'Sending…' : 'در حال ارسال…') : isEn ? 'Send report' : 'ارسال گزارش'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
