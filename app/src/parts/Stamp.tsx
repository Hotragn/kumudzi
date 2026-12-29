import { useId } from 'react';

const TEETH = 8;

/** A stamp engraved with a homestead. Used stamps carry a postmark. */
export function Stamp({ value, postmark, tilt = 0 }: { value: string; postmark?: string; tilt?: number }) {
  const id = useId();
  const label = postmark ? `Stamp used, ${postmark}` : `Unused stamp, ${value}`;
  return (
    <svg className={postmark ? 'stamp used' : 'stamp'} viewBox="0 0 80 96" role="img" aria-label={label}>
      <mask id={id}>
        <rect width="80" height="96" fill="#fff" />
        {Array.from({ length: TEETH + 1 }, (_, i) => (
          <g key={i}>
            <circle cx={i * 10} cy="0" r="2.9" />
            <circle cx={i * 10} cy="96" r="2.9" />
          </g>
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <g key={i}>
            <circle cx="0" cy={3 + i * 10} r="2.9" />
            <circle cx="80" cy={3 + i * 10} r="2.9" />
          </g>
        ))}
      </mask>
      <g mask={`url(#${id})`}>
        <rect width="80" height="96" className="stamp-paper" />
        <rect x="7" y="7" width="66" height="82" className="stamp-ink" />
        <g className="stamp-lines">
          {Array.from({ length: 11 }, (_, i) => (
            <path key={i} d={`M10 ${25 + i * 3.4}H70`} />
          ))}
        </g>
        <circle cx="54" cy="37" r="8" className="stamp-paper" />
        <path className="stamp-paper" d="M10 66q14-7 30-4t30-3v16H10z" />
        {/* A round house with a thatched roof, and a flat-topped tree beside it. */}
        <path className="stamp-paper" d="M16 50 32 32l16 18z" />
        <path className="stamp-hatch" d="M32 33 20 50M32 33l-7 17M32 33l-2 17M32 33l4 17M32 33l9 17" />
        <path className="stamp-paper" d="M20 51h24v14H20z" />
        <path className="stamp-ink" d="M29 55h6v10h-6z" />
        <path className="stamp-ink" d="M57 63V50l-6-5 7 3 6-4-5 6v13z" />
        <path className="stamp-ink" d="M45 45q3-7 13-7t14 6q-6 3-14 2t-13-1z" />
        <path className="stamp-hatch" d="M12 70h56M14 73h50" />
        <text x="12" y="19" className="stamp-value">
          {value}
        </text>
        <text x="40" y="85" textAnchor="middle" className="stamp-name">
          KUMUDZI
        </text>
      </g>
      {postmark && (
        <g className="postmark" transform={`rotate(${tilt} 40 52)`}>
          <circle cx="36" cy="52" r="21" />
          <circle cx="36" cy="52" r="15" />
          <path d="M57 44q6-4 11 0t11 0M58 51q6-4 11 0t11 0M57 58q6-4 11 0t11 0" />
          <text x="36" y="50" textAnchor="middle">
            {postmark.split(' ')[0]}
          </text>
          <text x="36" y="60" textAnchor="middle" className="postmark-number">
            {postmark.split(' ')[1]}
          </text>
        </g>
      )}
    </svg>
  );
}
