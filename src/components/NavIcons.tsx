import React from 'react';
import { useLocale } from '../i18n/LocaleContext';

const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;

// Google Maps Icon (Official Pin)
export const GoogleMapsIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <img
    src={`${BASE}assets/google-maps-logo.png`}
    alt="Google Maps"
    className={`${className} object-contain`}
  />
);

// Waze Icon (Official Cyan car)
export const WazeIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <img
    src={`${BASE}assets/waze-logo.png`}
    alt="Waze"
    className={`${className} object-contain`}
  />
);

// Neshan Icon (Official Compass logo with green/teal center)
export const NeshanIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => {
  const { isEn } = useLocale();
  return (
    <img
      src={`${BASE}assets/neshan-logo.png`}
      alt={isEn ? 'Neshan' : 'نشان'}
      className={`${className} object-contain`}
    />
  );
};

// Balad Icon (Official Purple logo with yellow pin)
export const BaladIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => {
  const { isEn } = useLocale();
  return (
    <img
      src={`${BASE}assets/balad-logo.png`}
      alt={isEn ? 'Balad' : 'بلد'}
      className={`${className} object-contain rounded-md`}
    />
  );
};
