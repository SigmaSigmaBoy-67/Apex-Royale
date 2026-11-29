import React from 'react';
import { BuildPieceType, MaterialType, WeaponKind } from '../game/types';

export const TitleLogoSvg: React.FC = () => (
  <svg
    viewBox="0 0 540 116"
    className="w-full max-w-[440px] h-auto select-none"
    role="img"
    aria-label="Apex Royale Battle Royale"
  >
    <defs>
      <filter id="br-shadow" x="-5%" y="-5%" width="115%" height="125%">
        <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#090c12" floodOpacity="0.72" />
      </filter>
    </defs>
    {/* Fortnite-inspired skewed emblem crest */}
    <polygon
      points="12,18 66,18 66,64 39,84 12,64"
      fill="#0f172a"
      stroke="#facc15"
      strokeWidth="3"
      filter="url(#br-shadow)"
    />
    <polygon points="39,26 55,58 39,70 23,58" fill="#38bdf8" />
    {/* Crisp italic display title */}
    <g filter="url(#br-shadow)">
      <text
        x="86"
        y="70"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="800"
        fontStyle="italic"
        fontSize="70"
        letterSpacing="3"
        fill="#ffffff"
      >
        APEX ROYALE
      </text>
    </g>
    {/* Horizontal accent rule & 900m subtitle */}
    <rect x="88" y="83" width="335" height="2" fill="#facc15" />
    <text
      x="88"
      y="102"
      fontFamily="'Barlow Condensed', sans-serif"
      fontWeight="700"
      fontStyle="italic"
      fontSize="15"
      letterSpacing="4"
      fill="#7dd3fc"
    >
      BATTLE ROYALE · 900M ISLAND
    </text>
  </svg>
);

export const WeaponSvgIcon: React.FC<{ kind: WeaponKind; className?: string }> = ({ kind, className = 'w-8 h-8' }) => {
  switch (kind) {
    case 'pickaxe':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <path d="M8 25L20 13" stroke="#e2e8f0" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M14 7C19 6 24 9 26 15L22 16C20 12 17 11 13 11L14 7Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.6" />
        </svg>
      );
    case 'ar':
      return (
        <svg viewBox="0 0 36 24" className={className} fill="none">
          <path d="M4 11H11L13 8H24V11H33V13H24L22 15H17L16 20H13L14 14H9L6 17H4V11Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.4" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 36 24" className={className} fill="none">
          <path d="M3 13L9 11H21V9H33V12H25V14H15L10 17H4L3 13Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.4" />
          <rect x="20" y="13" width="8" height="2.6" rx="1" fill="#f97316" />
        </svg>
      );
    case 'smg':
      return (
        <svg viewBox="0 0 36 24" className={className} fill="none">
          <path d="M6 10H24V12H31V14H24V15H20L21 21H17L16 15H11L9 19H6V10Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.4" />
        </svg>
      );
    case 'sniper':
      return (
        <svg viewBox="0 0 36 24" className={className} fill="none">
          <path d="M2 13L9 11H22V12H34V13.8H22L19 15H13L11 18H8L9 15H2V13Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.3" />
          <rect x="13" y="6.5" width="10" height="3" rx="1" fill="#f59e0b" stroke="#0f172a" strokeWidth="1" />
        </svg>
      );
    case 'mini_shield':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="9" y="4" width="6" height="3" rx="1" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.2" />
          <path d="M7 9C7 7.8 8.2 7 9.5 7H14.5C15.8 7 17 7.8 17 9V18C17 19.6 15.6 21 14 21H10C8.4 21 7 19.6 7 18V9Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.5" />
          <path d="M9 12H15" stroke="#e0f2fe" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'big_pot':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="9" y="3" width="6" height="4" rx="1" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="12" cy="14" r="7" fill="#0284c7" stroke="#0f172a" strokeWidth="1.6" />
          <circle cx="10" cy="12" r="2" fill="#7dd3fc" />
        </svg>
      );
    case 'chug_splash':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="6" y="5" width="12" height="15" rx="2" fill="#06b6d4" stroke="#0f172a" strokeWidth="1.5" />
          <path d="M9 11H15M12 8V14" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'medkit':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="4" y="7" width="16" height="12" rx="2" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" />
          <path d="M9 7V5H15V7" stroke="#cbd5e1" strokeWidth="1.8" />
          <path d="M12 10V16M9 13H15" stroke="#ef4444" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'shockwave':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <circle cx="12" cy="12" r="7" fill="#a855f7" stroke="#0f172a" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="3" fill="#e9d5ff" />
          <path d="M12 2V4M12 20V22M2 12H4M20 12H22" stroke="#c084fc" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
};

export const BuildPieceIcon: React.FC<{ type: BuildPieceType; className?: string }> = ({
  type,
  className = 'w-6 h-6',
}) => {
  switch (type) {
    case 'wall':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="4" y="4" width="16" height="16" rx="1.5" stroke="currentColor" strokeWidth="2" />
          <path d="M4 10H20M4 15H20M10 4V10M15 10V15M10 15V20" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case 'floor':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="3,15 12,10 21,15 12,20" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case 'ramp':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="4,19 20,5 20,19" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case 'cone':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="12,4 21,19 3,19" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 4V19" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'trap':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="4" y="13" width="16" height="6" rx="1" stroke="currentColor" strokeWidth="2" />
          <path d="M12 12V4M8 8L12 4L16 8" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
};

export const MaterialIcon: React.FC<{ mat: MaterialType; className?: string }> = ({ mat, className = 'w-4 h-4' }) => {
  if (mat === 'wood') {
    return (
      <svg viewBox="0 0 20 20" className={className} fill="none">
        <rect x="2" y="4" width="16" height="4" rx="1" fill="#d99b5e" stroke="#451a03" strokeWidth="1.2" />
        <rect x="2" y="10" width="16" height="4" rx="1" fill="#b6814c" stroke="#451a03" strokeWidth="1.2" />
      </svg>
    );
  }
  if (mat === 'brick') {
    return (
      <svg viewBox="0 0 20 20" className={className} fill="none">
        <rect x="2" y="4" width="7" height="5" fill="#d4735e" stroke="#450a0a" strokeWidth="1.2" />
        <rect x="11" y="4" width="7" height="5" fill="#d4735e" stroke="#450a0a" strokeWidth="1.2" />
        <rect x="6" y="11" width="8" height="5" fill="#b05a46" stroke="#450a0a" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none">
      <polygon points="3,5 17,5 15,15 5,15" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.4" />
      <circle cx="7" cy="10" r="1.2" fill="#e2e8f0" />
      <circle cx="13" cy="10" r="1.2" fill="#e2e8f0" />
    </svg>
  );
};
