/**
 * Art Gasht's own Instagram page, the only place its address is written.
 *
 * Instagram does not report UTM tags back to us, so the number of visitors we send is counted by
 * the `instagram_clicked` event in our analytics; the tags only label the link itself.
 */
export const INSTAGRAM_HANDLE = 'artgasht_com';

/** true hides the follow popup (used while the page was suspended, 26 Dec 2026); keep the test in step. */
export const INSTAGRAM_POPUP_PAUSED = false;

export type InstagramPlacement = 'footer' | 'scroll_popup';

export function instagramUrl(placement: InstagramPlacement): string {
  const query = new URLSearchParams({ utm_source: 'artgasht.com', utm_medium: 'website', utm_campaign: 'follow', utm_content: placement });
  return `https://www.instagram.com/${INSTAGRAM_HANDLE}/?${query}`;
}
