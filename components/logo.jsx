// The Night Watch mark: a crescent moon (the watch) over a pixel voice wave (Autopilot). Same drawing as app/icon.svg.
const SPECTRUM = ["#ff7a1a", "#ff4fa3", "#b65cff", "#5b8cff", "#2fd6ff"];
const WAVE = [1, 2, 2, 3, 3, 2, 2, 1];

export function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="lm-s" gradientUnits="userSpaceOnUse" x1="12" y1="0" x2="52" y2="0">
          {SPECTRUM.map((c, i) => <stop key={c} offset={i / (SPECTRUM.length - 1)} stopColor={c} />)}
        </linearGradient>
        <linearGradient id="lm-m" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6dc" /><stop offset="1" stopColor="#ffc24a" />
        </linearGradient>
        <radialGradient id="lm-g" cx="0.5" cy="0.38" r="0.6">
          <stop offset="0" stopColor="#ffb21a" stopOpacity="0.22" /><stop offset="1" stopColor="#ffb21a" stopOpacity="0" />
        </radialGradient>
        <mask id="lm-c"><rect width="64" height="64" fill="#fff" /><circle cx="39.5" cy="17.5" r="11.5" fill="#000" /></mask>
      </defs>
      <rect width="64" height="64" rx="15" fill="#0c0c0e" />
      <rect width="64" height="64" rx="15" fill="url(#lm-g)" />
      <rect x=".75" y=".75" width="62.5" height="62.5" rx="14.25" fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth="1.5" />
      <circle cx="32" cy="24" r="13" fill="url(#lm-m)" mask="url(#lm-c)" />
      <g fill="url(#lm-s)">
        {WAVE.flatMap((h, c) => Array.from({ length: h }, (_, r) =>
          <rect key={`${c}-${r}`} x={12 + c * 5} y={49 - r * 5} width="4" height="4" rx="0.8" />))}
      </g>
    </svg>
  );
}
