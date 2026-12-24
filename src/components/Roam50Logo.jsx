import React from 'react';

/**
 * Roam50 brand mark & wordmark lockups (IDEO-reviewed v2: "North Star Over the Open Pass").
 *
 * Variants:
 *  - "mark": Emblem icon only
 *  - "horizontal": Emblem + Fraunces Roam50 wordmark side-by-side
 *  - "stacked": Emblem centered above Roam50 wordmark
 *
 * Tones:
 *  - "default": Deep Pine (#1B4332) tile with Sand star, Alabaster twin peaks & Terracotta road
 *  - "inverse": Warm Alabaster (#FAF8F5) passport stamp tile for deep Pine hero surfaces
 *  - "stamp": Unified monochrome dashed seal with negative-space road cutout for subtle watermarks
 */
export function Roam50Mark({ size = 36, tone = 'default', simplified = false, className = '' }) {
  const showFrame = !simplified && size >= 44;

  if (tone === 'stamp') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect x="3" y="3" width="58" height="58" rx="15" stroke="currentColor" strokeWidth="2.2" strokeDasharray="5 3" />
        <path
          d="M32 10.5L34.1 15.4L39 17.5L34.1 19.6L32 24.5L29.9 19.6L25 17.5L29.9 15.4Z"
          fill="currentColor"
        />
        {/* Twin peaks with the tapering expedition road carved cleanly in negative space */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10.5 48.5L22.5 27.5L32.5 39L43 30L53.5 48.5Q54.2 50 53.2 51.2Q52.3 52 50.5 52H13.5Q11.7 52 10.8 51.2Q9.8 50 10.5 48.5ZM32.5 39C30.8 41.8 25 45.2 21.5 52H33.5C34.2 47 34.8 42.8 32.5 39Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  const isInverse = tone === 'inverse';
  const bgFill = isInverse ? '#FAF8F5' : '#1B4332';
  const starColor = isInverse ? '#C85A32' : '#D4A373';
  const peakColor = isInverse ? '#1B4332' : '#FAF8F5';
  const roadColor = isInverse ? '#D4A373' : '#C85A32';
  const frameStroke = isInverse ? '#1B4332' : '#D4A373';
  const frameOpacity = isInverse ? '0.18' : '0.38';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* 1. Heritage Rounded Passport Tile */}
      <rect x="2" y="2" width="60" height="60" rx="15" fill={bgFill} />

      {/* Optional Heirloom Hairline Frame (hero sizes >= 44px only) */}
      {showFrame && (
        <rect
          x="6"
          y="6"
          width="52"
          height="52"
          rx="11.5"
          stroke={frameStroke}
          strokeOpacity={frameOpacity}
          strokeWidth="1.2"
        />
      )}

      {/* 2. Bold 4-Point Compass North Star (50-State Atlas) */}
      <path
        d="M32 10.5L34.1 15.4L39 17.5L34.1 19.6L32 24.5L29.9 19.6L25 17.5L29.9 15.4Z"
        fill={starColor}
      />

      {/* 3. Monumental Twin-Peak Range (63 National Parks) */}
      <path
        d="M10.5 48.5L22.5 27.5L32.5 39L43 30L53.5 48.5Q54.2 50 53.2 51.2Q52.3 52 50.5 52H13.5Q11.7 52 10.8 51.2Q9.8 50 10.5 48.5Z"
        fill={peakColor}
      />

      {/* 4. Tapering Expedition Highway / Trail (Cities & Open Road) */}
      <path
        d="M32.5 39C30.8 41.8 25 45.2 21.5 52H33.5C34.2 47 34.8 42.8 32.5 39Z"
        fill={roadColor}
      />
    </svg>
  );
}

export default function Roam50Logo({
  variant = 'horizontal',
  tone = 'default',
  size = 'md',
  showTagline = false,
  tagline = 'Field Guide',
  as = 'div',
  className = '',
}) {
  const sizes = {
    sm: { mark: 32, text: 'text-lg', gap: 'gap-2', tag: 'text-[10px]' },
    md: { mark: 36, text: 'text-xl', gap: 'gap-2.5', tag: 'text-[11px]' },
    lg: { mark: 52, text: 'text-4xl', gap: 'gap-3.5', tag: 'text-xs' },
  };
  const cfg = sizes[size] || sizes.md;

  if (variant === 'mark') {
    return <Roam50Mark size={cfg.mark} tone={tone} className={className} />;
  }

  const roamColor = tone === 'inverse' ? 'text-[#FAF8F5]' : 'text-[#1B4332]';
  const fiftyColor = tone === 'inverse' ? 'text-[#D4A373]' : 'text-[#C85A32]';
  const tagColor = tone === 'inverse' ? 'text-[#D4A373]' : 'text-[#1B4332]/70';
  const WordmarkTag = as;

  if (variant === 'stacked') {
    return (
      <div className={`inline-flex flex-col items-center text-center ${cfg.gap} ${className}`}>
        <Roam50Mark size={cfg.mark} tone={tone} />
        <div>
          <WordmarkTag className={`font-serif font-bold tracking-[-0.02em] leading-none ${cfg.text}`}>
            <span className={roamColor}>Roam</span>
            <span className={`${fiftyColor} ml-[0.02em] tabular-nums`}>50</span>
          </WordmarkTag>
          {showTagline && (
            <div className={`uppercase tracking-widest font-semibold mt-1.5 ${cfg.tag} ${tagColor}`}>
              {tagline}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center ${cfg.gap} ${className}`}>
      <Roam50Mark size={cfg.mark} tone={tone} className="shrink-0" />
      <div className="leading-tight text-left">
        {showTagline && (
          <div className={`uppercase tracking-widest font-semibold mb-1 ${cfg.tag} ${tagColor}`}>
            {tagline}
          </div>
        )}
        <WordmarkTag className={`font-serif font-bold tracking-[-0.02em] leading-none ${cfg.text}`}>
          <span className={roamColor}>Roam</span>
          <span className={`${fiftyColor} ml-[0.02em] tabular-nums`}>50</span>
        </WordmarkTag>
      </div>
    </div>
  );
}
