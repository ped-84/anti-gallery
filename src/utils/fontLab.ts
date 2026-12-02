// Temporary tool: add ?fontlab to the English page to try other fonts for exhibition titles.
// Does nothing without the query parameter.
const OPTIONS = [
  { label: 'Current · Philosopher', font: "'Philosopher'", weight: '700', ls: '-0.01em' },
  { label: '1 · Syne', font: "'LabSyne'", weight: '800', ls: '-0.02em' },
  { label: '2 · Bricolage Grotesque', font: "'LabBricolage'", weight: '800', ls: '-0.02em' },
  { label: '3 · Gloock', font: "'LabGloock'", weight: '400', ls: '0' },
  { label: '4 · Kaushan Script', font: "'LabKaushan'", weight: '400', ls: '0' },
];

export function initFontLab(): void {
  if (typeof window === 'undefined') return;
  if (!new URLSearchParams(window.location.search).has('fontlab')) return;

  const root = document.documentElement;
  const bar = document.createElement('div');
  bar.setAttribute('role', 'tablist');
  bar.dir = 'ltr';
  bar.style.cssText =
    'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;display:flex;flex-wrap:nowrap;gap:6px;overflow-x:auto;max-width:calc(100vw - 16px);padding:6px;border-radius:999px;background:rgba(255,255,255,.92);backdrop-filter:blur(8px);box-shadow:0 6px 24px rgba(0,0,0,.25);font:600 12px system-ui,sans-serif';

  const buttons = OPTIONS.map((o, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = o.label;
    b.setAttribute('role', 'tab');
    b.style.cssText = 'border:0;border-radius:999px;padding:7px 12px;cursor:pointer;font:inherit;white-space:nowrap;flex:none;background:#e3eaf8;color:#1d2433';
    b.onclick = () => pick(i);
    bar.appendChild(b);
    return b;
  });

  function pick(i: number) {
    const o = OPTIONS[i];
    root.style.setProperty('--en-title-font', o.font);
    root.style.setProperty('--en-title-weight', o.weight);
    root.style.setProperty('--en-title-ls', o.ls);
    buttons.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.style.background = i === j ? '#3d5b99' : '#e3eaf8';
      b.style.color = i === j ? '#fff' : '#1d2433';
    });
  }

  pick(0);
  document.body.appendChild(bar);
}
