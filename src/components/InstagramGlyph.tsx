import React from 'react';

/** Flat one-colour Instagram mark; takes the text colour. Decorative: the link carries the name. */
export const InstagramGlyph: React.FC<{ className?: string; viewBox?: string }> = ({ className, viewBox = '0 0 24 24' }) => (
  <svg viewBox={viewBox} fill="currentColor" fillRule="evenodd" clipRule="evenodd" className={className} aria-hidden="true" focusable="false">
    <path d="M7.4 2h9.2A5.4 5.4 0 0 1 22 7.4v9.2a5.4 5.4 0 0 1-5.4 5.4H7.4A5.4 5.4 0 0 1 2 16.6V7.4A5.4 5.4 0 0 1 7.4 2ZM12 6.9a5.1 5.1 0 1 0 0 10.2 5.1 5.1 0 0 0 0-10.2Zm0 1.9a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4Zm5.4-3.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" />
  </svg>
);
