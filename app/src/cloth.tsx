/**
 * Every member is a piece of printed cloth, and a fund is all of them side by
 * side. The patterns are drawn for Kumudzi and only tell members apart.
 */
import { memo, type CSSProperties, type ReactNode } from 'react';

/** Ground, print and accent. Gold is missing on purpose: it always means money. */
const DYES = [
  ['#24386f', '#f6ecd9', '#e8613a'],
  ['#b32a30', '#fbead9', '#22304f'],
  ['#1d6a4b', '#f3efdf', '#f08b57'],
  ['#f2e4cb', '#27407c', '#c43a31'],
  ['#6b2c5e', '#f7e1e4', '#f0906c'],
  ['#d8602c', '#fff2e1', '#4b2030'],
  ['#0f7480', '#eef5ea', '#f3795a'],
  ['#26282f', '#f5e9d8', '#e0573a'],
] as const;

/** Each print fills a 48 by 48 piece. `b` is the print colour and `c` the accent. */
const PRINTS: ReactNode[] = [
  // Ripples
  <g fill="none" stroke="var(--b)" strokeWidth="2.5">
    {[4, 9, 14, 19].map((r) => (
      <circle key={r} cx="24" cy="24" r={r} stroke={r === 9 ? 'var(--c)' : undefined} />
    ))}
    {[0, 48].flatMap((x) => [0, 48].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="9" fill="var(--c)" />))}
  </g>,
  // Leaves
  <g fill="var(--b)">
    {[0, 24].flatMap((x) =>
      [0, 24].map((y) => (
        <g key={`${x}${y}`} transform={`translate(${x} ${y}) rotate(${(x + y) % 48 ? 90 : 0} 12 12)`}>
          <path d="M3 21C3 9 9 3 21 3c0 12-6 18-18 18Z" />
          <path d="M5 19 17 7" stroke="var(--c)" strokeWidth="2" />
        </g>
      )),
    )}
  </g>,
  // Hills
  <g fill="none" strokeWidth="5">
    {[-4, 8, 20, 32, 44].map((y, i) => (
      <path key={y} d={`M-2 ${y + 12} 12 ${y} 24 ${y + 12} 36 ${y} 50 ${y + 12}`} stroke={i % 2 ? 'var(--c)' : 'var(--b)'} />
    ))}
  </g>,
  // Diamonds
  <g>
    <path d="M24 2 46 24 24 46 2 24Z" fill="var(--b)" />
    <path d="M24 11 37 24 24 37 11 24Z" fill="var(--c)" />
    <path d="M24 18 30 24 24 30 18 24Z" fill="var(--b)" />
    <path d="M0 0h9L0 9ZM48 0v9l-9-9ZM0 48v-9l9 9ZM48 48h-9l9-9Z" fill="var(--c)" />
  </g>,
  // Petals
  <g fill="var(--b)">
    {[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => (
      <ellipse key={turn} cx="24" cy="10" rx="4.6" ry="9" transform={`rotate(${turn} 24 24)`} />
    ))}
    <circle cx="24" cy="24" r="5.5" fill="var(--c)" />
  </g>,
  // Seeds
  <g fill="var(--b)">
    {[6, 18, 30, 42].flatMap((x, i) =>
      [6, 18, 30, 42].map((y, j) => (
        <ellipse key={`${x}${y}`} cx={x} cy={y} rx="2.6" ry="5" transform={`rotate(${(i + j) % 2 ? 45 : -45} ${x} ${y})`} fill={(i + 2 * j) % 5 ? undefined : 'var(--c)'} />
      )),
    )}
  </g>,
  // Steps
  <g>
    <path d="M0 48V36h12V24h12V12h12V0h12v48Z" fill="var(--b)" />
    <path d="M12 48V40h12V28h12V16h12v32Z" fill="var(--c)" />
    <circle cx="11" cy="11" r="5.5" fill="var(--b)" />
  </g>,
  // Eyes
  <g>
    {[12, 36].map((y) => (
      <g key={y}>
        <path d={`M2 ${y}C10 ${y - 13} 38 ${y - 13} 46 ${y}C38 ${y + 13} 10 ${y + 13} 2 ${y}Z`} fill="var(--b)" />
        <circle cx="24" cy={y} r="6.5" fill="var(--c)" />
        <circle cx="24" cy={y} r="2.4" fill="var(--b)" />
      </g>
    ))}
  </g>,
];

/** Mounted once. Every piece on the page refers to these. */
export const ClothPrints = () => (
  <svg width="0" height="0" className="prints" aria-hidden="true">
    {PRINTS.map((print, i) => (
      <symbol key={i} id={`print-${i}`} viewBox="0 0 48 48">
        <rect width="48" height="48" fill="var(--a)" />
        {print}
      </symbol>
    ))}
  </svg>
);

/** The first 64 members of a fund all look different. */
function dress(place: number) {
  const print = place % PRINTS.length;
  const [a, b, c] = DYES[(place + 3 * Math.floor(place / PRINTS.length)) % DYES.length]!;
  return { print, dye: { '--a': a, '--b': b, '--c': c } as CSSProperties };
}

/** `place` is the member's position in the fund, which never changes. */
export const Cloth = memo(function Cloth({ place, className = '' }: { place: number; className?: string }) {
  const { print, dye } = dress(place);
  return (
    <svg className={`cloth ${className}`} style={dye} viewBox="0 0 48 48" aria-hidden="true">
      <use href={`#print-${print}`} />
    </svg>
  );
});

/** A big fund, seen from far away. `filled` has a 1 for each family with money in it. The others are faded. */
export const Patchwork = memo(function Patchwork({ filled }: { filled: string }) {
  const columns = Math.ceil(Math.sqrt(filled.length * 2));
  const rows = Math.ceil(filled.length / columns);
  return (
    <svg className="patchwork" viewBox={`0 0 ${columns * 10} ${rows * 10}`} aria-hidden="true">
      {[...filled].map((full, place) => {
        const { print, dye } = dress(place);
        return (
          <use
            key={place}
            href={`#print-${print}`}
            style={dye}
            x={(place % columns) * 10}
            y={Math.floor(place / columns) * 10}
            width="9.5"
            height="9.5"
            opacity={full === '1' ? 1 : 0.2}
          />
        );
      })}
    </svg>
  );
});
