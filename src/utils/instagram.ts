/**
 * Art Gasht's own Instagram page, the only place its address is written.
 *
 * Instagram does not report UTM tags back to us, so the number of visitors we send is counted by
 * the `instagram_clicked` event in our analytics; the tags only label the link itself.
 */
export const INSTAGRAM_HANDLE = 'artgasht_com';

/** The page is suspended (26 Dec 2026), so visitors are not asked to follow it. To switch it back: set false here and update the pause test in scripts/test-instagram-popup.ts. */
export const INSTAGRAM_POPUP_PAUSED = true;

export type InstagramPlacement = 'footer' | 'scroll_popup';

export function instagramUrl(placement: InstagramPlacement): string {
  const query = new URLSearchParams({ utm_source: 'artgasht.com', utm_medium: 'website', utm_campaign: 'follow', utm_content: placement });
  return `https://www.instagram.com/${INSTAGRAM_HANDLE}/?${query}`;
}
