import React, { useEffect, useRef } from 'react';
import { TOPICS, Topic, TopicChoice } from '../utils/topicFilter';
import { toPersianDigits } from '../utils/persianUtils';

interface TopicFilterProps {
  value: TopicChoice;
  counts: Record<Topic, number>;
  total: number;
  isEn: boolean;
  onChange: (value: TopicChoice) => void;
  /** «رو به پایان»: its own on/off chip, shown while something is in its last days. */
  closing: { on: boolean; count: number; onToggle: () => void };
}

/** One row of topic chips: a swipe row on phones, wrapping lines on wider screens. */
export const TopicFilter: React.FC<TopicFilterProps> = ({ value, counts, total, isEn, onChange, closing }) => {
  const rowRef = useRef<HTMLDivElement>(null);

  // Keep the chosen chip in view inside the row, without moving the page (works in RTL too).
  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chip) return;
    const r = row.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    if (c.left < r.left || c.right > r.right) row.scrollBy({ left: c.left + c.width / 2 - (r.left + r.width / 2) });
  }, [value, isEn]);

  const chips: { id: TopicChoice | 'closing'; label: string; count: number }[] = [
    { id: 'all', label: isEn ? 'All topics' : 'همهٔ موضوع‌ها', count: total },
    ...(closing.count > 0 || closing.on
      ? [{ id: 'closing' as const, label: isEn ? 'Ending soon' : 'رو به پایان', count: closing.count }]
      : []),
    // empty topics are hidden; the chosen one stays so it can be seen and changed
    ...TOPICS.filter((t) => counts[t.id] > 0 || value === t.id).map((t) => ({
      id: t.id,
      label: isEn ? t.en : t.fa,
      count: counts[t.id]
    }))
  ];

  return (
    <div
      ref={rowRef}
      role="group"
      aria-label={isEn ? 'Filter by topic' : 'فیلتر بر اساس موضوع'}
      className="flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible py-1 px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {chips.map((chip) => {
        const on = chip.id === 'closing' ? closing.on : value === chip.id;
        return (
          <button
            key={chip.id}
            type="button"
            aria-pressed={on}
            onClick={() => (chip.id === 'closing' ? closing.onToggle() : onChange(chip.id))}
            className={`min-h-[44px] px-4 rounded-full text-sm font-bold leading-6 whitespace-nowrap shrink-0 flex items-center gap-1.5 border cursor-pointer transition-colors ${
              on
                ? 'clay-darkblue border-transparent'
                : 'bg-white dark:bg-[#181d27] border-[#E1E1E1] dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-[#A3C2E4]'
            }`}
          >
            <span>{chip.label}</span>
            <bdi className="font-sans opacity-80">{isEn ? chip.count : toPersianDigits(chip.count)}</bdi>
          </button>
        );
      })}
    </div>
  );
};
