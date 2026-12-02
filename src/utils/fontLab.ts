// Temporary tool: add ?fontlab to the English page to try fonts for exhibition titles.
// Each font has a × to drop it from the list; removed fonts stay removed on reload (until Reset).
// Does nothing without the query parameter.
type Opt = { id: string; label: string; font: string; weight: string; ls: string; zoom?: string };

const OPTIONS: Opt[] = [
  { id: 'current', label: 'Current · Philosopher', font: "'Philosopher'", weight: '700', ls: '-0.01em' },
  { id: 'rebelion', label: 'Rebelion', font: "'LabRebelion'", weight: '400', ls: '0' },
  { id: 'pallistha', label: 'Pallistha', font: "'LabPallistha'", weight: '400', ls: '0', zoom: '1.35' },
  { id: 'baumans', label: 'Baumans', font: "'LabBaumans'", weight: '400', ls: '0' },
  { id: 'sansation', label: 'Sansation Bold', font: "'LabSansation'", weight: '700', ls: '0' },
  { id: 'beacon', label: 'Beacon', font: "'LabBeacon'", weight: '400', ls: '0' },
  { id: 'madeleina', label: 'Madeleina Sans', font: "'LabMadeleina'", weight: '400', ls: '0' },
  { id: 'gabriella', label: 'Gabriella', font: "'LabGabriella'", weight: '400', ls: '0' },
  { id: 'zcool', label: 'ZCOOL XiaoWei', font: "'LabZCOOL'", weight: '400', ls: '0' },
  { id: 'barcelona', label: 'Barcelona', font: "'LabBarcelona'", weight: '400', ls: '0' },
  { id: 'clash', label: 'Clash Display', font: "'LabClash'", weight: '700', ls: '-0.01em' },
  { id: 'kalam', label: 'Kalam', font: "'LabKalam'", weight: '700', ls: '0' },
  { id: 'devil', label: 'Devil Lairs', font: "'LabDevilLairs'", weight: '400', ls: '0' },
  { id: 'kufam', label: 'Kufam', font: "'LabKufam'", weight: '500', ls: '0' },
  { id: 'quando', label: 'Quando', font: "'LabQuando'", weight: '400', ls: '0' },
  { id: 'kumbh', label: 'Kumbh Sans', font: "'LabKumbh'", weight: '500', ls: '-0.01em' },
  { id: 'rascall', label: 'Rascall', font: "'LabRascall'", weight: '400', ls: '0' },
  { id: 'kulldesak', label: 'Kulldesak', font: "'LabKulldesak'", weight: '400', ls: '0' },
  { id: 'bryshty', label: 'Bryshty', font: "'LabBryshty'", weight: '400', ls: '0' },
  { id: 'jabawoky', label: 'Jabawoky', font: "'LabJabawoky'", weight: '400', ls: '0' },
];

const KEY = 'fontlab_removed';

function loadRemoved(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function saveRemoved(v: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
}

export function initFontLab(): void {
  if (typeof window === 'undefined') return;
  if (!new URLSearchParams(window.location.search).has('fontlab')) return;

  const root = document.documentElement;
  let removed = loadRemoved();
  let activeId = 'current';

  const bar = document.createElement('div');
  bar.setAttribute('role', 'tablist');
  bar.dir = 'ltr';
  bar.style.cssText =
    'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;display:flex;flex-wrap:nowrap;gap:6px;overflow-x:auto;max-width:calc(100vw - 16px);padding:6px;border-radius:999px;background:rgba(255,255,255,.94);backdrop-filter:blur(8px);box-shadow:0 6px 24px rgba(0,0,0,.25);font:600 12px system-ui,sans-serif';

  function apply(o: Opt) {
    activeId = o.id;
    root.style.setProperty('--en-title-font', o.font);
    root.style.setProperty('--en-title-weight', o.weight);
    root.style.setProperty('--en-title-ls', o.ls);
    root.style.setProperty('--en-title-zoom', o.zoom || '1');
  }

  function render() {
    bar.textContent = '';
    const list = OPTIONS.filter((o) => !removed.includes(o.id));
    if (!list.some((o) => o.id === activeId) && list.length) apply(list[0]);

    for (const o of list) {
      const on = o.id === activeId;
      const chip = document.createElement('span');
      chip.style.cssText = `flex:none;display:inline-flex;align-items:center;border-radius:999px;background:${on ? '#3d5b99' : '#e3eaf8'};color:${on ? '#fff' : '#1d2433'}`;

      const pickBtn = document.createElement('button');
      pickBtn.type = 'button';
      pickBtn.setAttribute('role', 'tab');
      pickBtn.setAttribute('aria-selected', String(on));
      pickBtn.textContent = o.label;
      pickBtn.style.cssText = 'border:0;background:none;color:inherit;font:inherit;padding:7px 4px 7px 12px;cursor:pointer;white-space:nowrap';
      pickBtn.onclick = () => {
        apply(o);
        render();
      };

      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.setAttribute('aria-label', `Remove ${o.label}`);
      del.style.cssText = 'border:0;background:none;color:inherit;font:700 16px/1 system-ui,sans-serif;padding:5px 10px 7px 4px;cursor:pointer;opacity:.75';
      del.onclick = () => {
        removed = [...removed, o.id];
        saveRemoved(removed);
        if (activeId === o.id) {
          const rest = OPTIONS.filter((x) => !removed.includes(x.id));
          if (rest.length) apply(rest[0]);
        }
        render();
      };

      chip.append(pickBtn, del);
      bar.appendChild(chip);
      if (on) requestAnimationFrame(() => chip.scrollIntoView({ inline: 'center', block: 'nearest' }));
    }

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = removed.length ? `Reset (${removed.length} removed)` : `${list.length} fonts`;
    reset.disabled = !removed.length;
    reset.style.cssText = 'flex:none;border:0;border-radius:999px;padding:7px 12px;font:inherit;white-space:nowrap;background:#fff3e8;color:#c2570c;cursor:pointer';
    reset.onclick = () => {
      removed = [];
      saveRemoved(removed);
      render();
    };
    bar.appendChild(reset);
  }

  apply(OPTIONS[0]);
  render();
  document.body.appendChild(bar);
}
