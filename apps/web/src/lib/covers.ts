import type { PageCover } from '@jotion/shared';

/** Eingebaute Cover als CSS-Verläufe (keine externen Bilder). */
export const GRADIENTS: Record<string, string> = {
  sunrise: 'linear-gradient(135deg, #f6d365 0%, #fda085 100%)',
  ocean: 'linear-gradient(135deg, #89f7fe 0%, #66a6ff 100%)',
  forest: 'linear-gradient(135deg, #b7e4a9 0%, #4f9a6b 100%)',
  dusk: 'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
  sand: 'linear-gradient(135deg, #f3e7c9 0%, #d8b98a 100%)',
  slate: 'linear-gradient(135deg, #8e9eab 0%, #3d4a5a 100%)',
  aurora:
    'radial-gradient(at 20% 30%, #6ee7b7 0, transparent 55%), radial-gradient(at 80% 20%, #818cf8 0, transparent 50%), radial-gradient(at 60% 90%, #22d3ee 0, transparent 55%), #1e1b4b',
  peach: 'linear-gradient(120deg, #ffecd2 0%, #fcb69f 100%)',
  mint: 'linear-gradient(120deg, #d4fc79 0%, #96e6a1 100%)',
  lavender: 'linear-gradient(120deg, #e0c3fc 0%, #8ec5fc 100%)',
  sunset: 'linear-gradient(180deg, #ff9a8b 0%, #ff6a88 55%, #ff99ac 100%)',
  midnight: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)',
  berry: 'linear-gradient(135deg, #8e2de2 0%, #e94e77 100%)',
  lime: 'linear-gradient(135deg, #f9f586 0%, #96fbc4 100%)',
  sky: 'linear-gradient(180deg, #a1c4fd 0%, #c2e9fb 100%)',
  coral: 'linear-gradient(135deg, #ff9966 0%, #ff5e62 100%)',
  ember: 'linear-gradient(135deg, #f12711 0%, #f5af19 100%)',
  glacier: 'linear-gradient(135deg, #e6e9f0 0%, #eef1f5 40%, #b8d8f0 100%)',
};

/** Einfarbige Cover, in Notion-Tönen */
export const COLORS: Record<string, string> = {
  red: '#e16f64',
  orange: '#f1a053',
  yellow: '#f4d35e',
  green: '#6fae8c',
  teal: '#4fb3b0',
  blue: '#5e9fe0',
  purple: '#9a7fd1',
  pink: '#e58fb6',
  brown: '#a27763',
  gray: '#9b9a97',
  cream: '#f5efe1',
  black: '#2f3437',
};

/** Muster als CSS-Hintergründe (Farbe, Bild, Größe) */
export const PATTERNS: Record<string, React.CSSProperties> = {
  dots: {
    backgroundColor: '#f7f3ea',
    backgroundImage: 'radial-gradient(#d8c9a6 1.6px, transparent 1.6px)',
    backgroundSize: '18px 18px',
  },
  grid: {
    backgroundColor: '#f4f8fb',
    backgroundImage:
      'linear-gradient(#cfe0ee 1px, transparent 1px), linear-gradient(90deg, #cfe0ee 1px, transparent 1px)',
    backgroundSize: '24px 24px',
  },
  stripes: {
    backgroundColor: '#fde8d7',
    backgroundImage:
      'repeating-linear-gradient(45deg, #f8c9a3 0, #f8c9a3 12px, transparent 12px, transparent 28px)',
  },
  waves: {
    backgroundColor: '#e3f1f7',
    backgroundImage:
      'radial-gradient(circle at 50% 100%, transparent 14px, #a9d3e6 15px, #a9d3e6 18px, transparent 19px)',
    backgroundSize: '40px 20px',
  },
  checks: {
    backgroundColor: '#fbeaea',
    backgroundImage:
      'linear-gradient(45deg, #f3c6c6 25%, transparent 25%, transparent 75%, #f3c6c6 75%), linear-gradient(45deg, #f3c6c6 25%, transparent 25%, transparent 75%, #f3c6c6 75%)',
    backgroundSize: '28px 28px',
    backgroundPosition: '0 0, 14px 14px',
  },
  confetti: {
    backgroundColor: '#fffaf0',
    backgroundImage:
      'radial-gradient(#f59e0b 2px, transparent 2.5px), radial-gradient(#ec4899 2px, transparent 2.5px), radial-gradient(#3b82f6 2px, transparent 2.5px), radial-gradient(#10b981 2px, transparent 2.5px)',
    backgroundSize: '60px 60px, 70px 70px, 50px 50px, 80px 80px',
    backgroundPosition: '0 0, 20px 35px, 40px 10px, 10px 50px',
  },
  blueprint: {
    backgroundColor: '#1f4e8c',
    backgroundImage:
      'linear-gradient(rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
    backgroundSize: '60px 60px, 60px 60px, 12px 12px, 12px 12px',
  },
  linen: {
    backgroundColor: '#efe8dc',
    backgroundImage:
      'repeating-linear-gradient(0deg, rgba(120,100,70,0.07) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(120,100,70,0.07) 0 1px, transparent 1px 3px)',
  },
  zigzag: {
    backgroundColor: '#eef6e9',
    backgroundImage:
      'linear-gradient(135deg, #c4e2b3 25%, transparent 25%), linear-gradient(225deg, #c4e2b3 25%, transparent 25%)',
    backgroundSize: '32px 32px',
    backgroundPosition: '0 0, 16px 0',
  },
};

export function coverStyle(cover: PageCover): React.CSSProperties {
  if (cover.type === 'gradient') return { background: GRADIENTS[cover.value] };
  if (cover.type === 'color') return { background: COLORS[cover.value] };
  if (cover.type === 'pattern') return PATTERNS[cover.value] ?? {};
  return {
    backgroundImage: `url(/api/files/${cover.fileId})`,
    backgroundSize: 'cover',
    backgroundPosition: `center ${cover.positionY ?? 50}%`,
  };
}
