/* Small dependency-free SVG charts for the centre overview (styles: reception-figma.css, .oc-*). */

const W = 720;
const H = 260;
const PAD = { top: 12, right: 12, bottom: 28, left: 34 };

// Smooth line through the points that never overshoots them (monotone cubic, Fritsch–Carlson):
// a quiet day stays on zero and a peak is not drawn higher than it was.
function smoothPath(points) {
  const n = points.length;
  if (n < 2) return "";
  const dx = [];
  const slope = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(points[i + 1][0] - points[i][0]);
    slope.push((points[i + 1][1] - points[i][1]) / dx[i]);
  }
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  });
  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const length = a * a + b * b;
    if (length > 9) {
      const k = 3 / Math.sqrt(length);
      tangent[i] = k * a * slope[i];
      tangent[i + 1] = k * b * slope[i];
    }
  }
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const step = dx[i] / 3;
    d += ` C${(x1 + step).toFixed(1)},${(y1 + tangent[i] * step).toFixed(1)} ${(x2 - step).toFixed(1)},${(y2 - tangent[i + 1] * step).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
  }
  return d;
}

function niceMax(value) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

/**
 * Area chart with several series over the same days.
 * labels: ["05.10", …]; series: [{ key, label, color, values: [n, …] }].
 */
export function AreaChart({ labels, series, ariaLabel }) {
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (labels.length > 1 ? (i / (labels.length - 1)) * innerW : innerW / 2);
  const y = (v) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f)))];
  const every = Math.max(1, Math.ceil(labels.length / 8));
  return (
    <div className="oc-area">
      <ul className="oc-legend">
        {series.map((s) => (
          <li key={s.key}>
            <i style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`oc-fill-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.2" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="oc-grid" />
            <text x={PAD.left - 8} y={y(tick) + 4} className="oc-tick" textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        {/* Every n-th day, plus the last one unless it would touch the previous label. */}
        {labels.map((label, i) =>
          i % every === 0 || (i === labels.length - 1 && i % every >= every / 2) ? (
            <text key={label} x={x(i)} y={H - 8} className="oc-tick" textAnchor="middle">
              {label}
            </text>
          ) : null,
        )}
        {series.map((s) => {
          const points = s.values.map((v, i) => [x(i), y(v)]);
          const line = smoothPath(points);
          const area = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
          return (
            <g key={s.key}>
              <path d={area} fill={`url(#oc-fill-${s.key})`} />
              <path d={line} fill="none" stroke={s.color} strokeWidth="2.4" strokeLinecap="round" className="oc-line" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Ring chart with a legend: parts [{ key, label, color, value }]. */
export function DonutChart({ parts, total, totalLabel, ariaLabel }) {
  const sum = parts.reduce((acc, p) => acc + p.value, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="oc-donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={ariaLabel}>
        <circle cx="70" cy="70" r={r} className="oc-donut-track" />
        {sum
          ? parts.map((p) => {
              const length = (p.value / sum) * c;
              const el = (
                <circle
                  key={p.key}
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="18"
                  strokeDasharray={`${Math.max(0, length - 2)} ${c}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 70 70)"
                  className="oc-donut-part"
                />
              );
              offset += length;
              return el;
            })
          : null}
        <text x="70" y="70" textAnchor="middle" className="oc-donut-total">
          {total ?? sum}
        </text>
        <text x="70" y="88" textAnchor="middle" className="oc-donut-label">
          {totalLabel}
        </text>
      </svg>
      <ul className="oc-donut-legend">
        {parts.map((p) => (
          <li key={p.key}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <b>{p.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
