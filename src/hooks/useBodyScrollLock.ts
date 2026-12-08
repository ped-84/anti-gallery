import { useEffect } from 'react';

// Stops the page behind an open modal from scrolling (user report, 17 Azar: on mobile the page
// scrolled behind the gallery modal and the dark overlay slid, showing page elements).
let lockCount = 0;

export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    const body = document.body;
    if (lockCount === 0) {
      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
      body.style.overscrollBehavior = 'none';
    }
    lockCount += 1;
    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        html.style.overflow = '';
        body.style.overflow = '';
        body.style.overscrollBehavior = '';
      }
    };
  }, [active]);
}
