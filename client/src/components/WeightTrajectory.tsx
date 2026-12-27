import { useId, useMemo, useState } from "react";
import { scaleLinear } from "@visx/scale";
import { Area, LinePath } from "@visx/shape";
import { ParentSize } from "@visx/responsive";
import { curveMonotoneX } from "@visx/curve";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { BASELINE, PHASES, TARGET, getPhaseForWeek, projectedWeight, projectedWeightV2 } from "@/lib/planData";
import { addDaysISO, parseLocalISO, type TrendPoint } from "@/lib/progress";
import { dateTicks, spreadLabels, viewWindow, weeksSince, type ChartView } from "@/lib/trajectory";

const TOTAL_WEEKS = PHASES[PHASES.length - 1].weekEnd;
const VIEWS: { id: ChartView; label: string }[] = [
  { id: "now", label: "Now" },
  { id: "cut", label: "Cut" },
  { id: "full", label: "Full plan" },
];
const PLAN = Array.from({ length: TOTAL_WEEKS + 1 }, (_, w) => ({ x: w, plan: projectedWeight(w), best: projectedWeightV2(w) }));

const YOU = "hsl(var(--primary))";
const INK = "hsl(var(--foreground))";
const MUTED = "hsl(var(--muted-foreground))";
const GRID = "hsl(var(--border))";
const SURFACE = "hsl(var(--card))";

const lb = (v: number) => `${v.toFixed(1)} lb`;
const signed = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;
const longDate = (iso: string) => parseLocalISO(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
/** The program week a fractional x falls in (same number the rest of the app shows). */
const weekAt = (x: number) => Math.min(TOTAL_WEEKS, Math.max(1, Math.floor(x + 1e-6) + 1));

type Point = { x: number; date: string; trend: number; scale: number | null };
type Pace = { x0: number; y0: number; x1: number; y1: number } | null;

/** Weight against the plan: your trend line is the only colored mark, everything planned is gray. */
export function WeightTrajectory({
  trend, rate, programStart, today, message, messageTone,
}: {
  trend: TrendPoint[];
  /** 14-day rate in lb/wk, signed; null until there is enough data. */
  rate: number | null;
  programStart: string;
  today: string;
  message?: string;
  messageTone?: "green" | "yellow" | "red";
}) {
  const [view, setView] = useState<ChartView>("now");
  const points: Point[] = useMemo(
    () => trend
      .filter(t => t.date <= today)
      .map(t => ({ x: weeksSince(t.date, programStart), date: t.date, trend: t.trend, scale: t.weight }))
      .filter(p => p.x >= 0),
    [trend, programStart, today],
  );
  const nowX = weeksSince(today, programStart);
  const last = points.length ? points[points.length - 1] : null;
  const phase = getPhaseForWeek(weekAt(nowX));
  const phaseEnd = phase?.weekEnd ?? TOTAL_WEEKS;
  // Current pace, only to the end of this phase: the next phase changes intake.
  const pace: Pace = rate != null && last && phaseEnd > last.x
    ? { x0: last.x, y0: last.trend, x1: phaseEnd, y1: last.trend + rate * (phaseEnd - last.x) }
    : null;
  const started = nowX >= 0;
  const planNow = started ? projectedWeight(weekAt(nowX)) : BASELINE.weightLb;

  return (
    <Card data-testid="card-weight-trend">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">Weight vs plan</CardTitle>
          <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="Chart range">
            {VIEWS.map(v => (
              <button
                key={v.id}
                type="button"
                aria-pressed={view === v.id}
                data-testid={`button-chart-${v.id}`}
                onClick={() => setView(v.id)}
                className={cn(
                  "rounded px-3 py-1.5 text-xs transition-colors",
                  view === v.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="mb-4 grid grid-cols-3 gap-3 tabular-nums" data-testid="chart-summary">
          <Stat label="You now" value={last ? lb(last.trend) : "—"} sub="smoothed trend" />
          <Stat
            label="Plan now" value={lb(planNow)}
            sub={last ? (Math.abs(last.trend - planNow) < 0.05 ? "right on plan" : `you are ${Math.abs(last.trend - planNow).toFixed(1)} lb ${last.trend > planNow ? "above" : "below"}`) : started ? `end of week ${weekAt(nowX)}` : "starting weight"}
          />
          <Stat
            label={`End of ${phase?.name.replace("->", "→") ?? "plan"}`}
            value={pace ? lb(pace.y1) : "—"}
            sub={pace ? `at your pace; plan ${projectedWeight(phaseEnd).toFixed(1)}` : `plan ${projectedWeight(phaseEnd).toFixed(1)} lb`}
          />
        </dl>

        <div className="h-72 w-full md:h-80">
          <ParentSize debounceTime={50}>
            {({ width, height }) => width > 40 && height > 40 && (
              <Plot width={width} height={height} view={view} points={points} pace={pace} nowX={nowX} phaseEnd={phaseEnd} programStart={programStart} />
            )}
          </ParentSize>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          <Key label="Your trend"><line x1="0" x2="20" y1="5" y2="5" stroke={YOU} strokeWidth="2.5" /></Key>
          {view !== "full" && <Key label="Daily weigh-in"><circle cx="10" cy="5" r="2.5" fill={YOU} fillOpacity="0.45" /></Key>}
          {pace && <Key label="Your current pace"><line x1="0" x2="20" y1="5" y2="5" stroke={YOU} strokeWidth="2" strokeDasharray="4 4" /></Key>}
          <Key label="Plan"><line x1="0" x2="20" y1="5" y2="5" stroke={MUTED} strokeWidth="2" /></Key>
          <Key label="Plan to optimistic forecast"><rect width="20" height="10" rx="2" fill={MUTED} fillOpacity="0.18" /></Key>
        </div>
        {points.length === 0 || rate == null ? (
          <p className="mt-3 text-xs text-muted-foreground">Log about a week of morning weights to see your trend rate and pace.</p>
        ) : message ? (
          <p className={cn("mt-3 text-xs", messageTone === "yellow" ? "text-chart-5" : messageTone === "red" ? "text-destructive" : "text-muted-foreground")}>{message}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold leading-tight">{value}</dd>
      <dd className="text-xs leading-snug text-muted-foreground">{sub}</dd>
    </div>
  );
}

function Key({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width="20" height="10" aria-hidden="true">{children}</svg>{label}
    </span>
  );
}

function Plot({
  width, height, view, points, pace, nowX, phaseEnd, programStart,
}: {
  width: number; height: number; view: ChartView; points: Point[]; pace: Pace;
  nowX: number; phaseEnd: number; programStart: string;
}) {
  const clip = useId().replace(/:/g, "");
  const [hoverX, setHoverX] = useState<number | null>(null);
  const m = { top: 26, right: 78, bottom: 24, left: 34 };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;
  const [x0, x1] = viewWindow(view, nowX, phaseEnd, TARGET.cutBottomWeek + 4, TOTAL_WEEKS);

  const visible = points.filter(p => p.x >= x0 && p.x <= x1);
  // One extra plan point either side, so the lines run to the plot's edges.
  const plan = PLAN.filter(d => d.x >= x0 - 1 && d.x <= x1 + 1);
  const values = [
    ...plan.flatMap(d => [d.plan, d.best]),
    ...visible.flatMap(p => (p.scale == null ? [p.trend] : [p.trend, p.scale])),
    ...(pace && pace.x0 <= x1 ? [pace.y1] : []),
    ...(view === "full" ? [TARGET.weightLb] : []),
  ];
  const x = scaleLinear<number>({ domain: [x0, x1], range: [0, w] });
  const y = scaleLinear<number>({ domain: [Math.min(...values) - 1, Math.max(...values) + 1], range: [h, 0], nice: 5 });
  const phases = PHASES.filter(p => p.weekEnd > x0 && p.weekStart - 1 < x1);

  // Name the lines at the right edge, joined to their ends by short leaders.
  const lastPt = visible[visible.length - 1];
  const paceVisible = pace && pace.x0 < x1;
  const planEnd = projectedWeight(Math.round(x1));
  const ends = [
    { key: "plan", y: y(planEnd), text: `Plan ${planEnd.toFixed(1)}`, color: MUTED },
    ...(paceVisible && pace.x1 >= x1 - 0.01 ? [{ key: "pace", y: y(pace.y1), text: `Pace ${pace.y1.toFixed(1)}`, color: YOU }] : []),
    ...(view === "full" ? [{ key: "goal", y: y(TARGET.weightLb), text: `Goal ${TARGET.weightLb}`, color: MUTED }] : []),
  ];
  const endYs = spreadLabels(ends.map(e => e.y), 16, 6, h - 4);

  // Hover: snap to a day while there is data, otherwise to a week of the plan.
  const hover = hoverX == null ? null : (() => {
    const inData = lastPt && hoverX <= lastPt.x + 0.25 && hoverX >= visible[0].x - 0.25;
    if (inData) {
      const p = visible.reduce((a, b) => (Math.abs(b.x - hoverX) < Math.abs(a.x - hoverX) ? b : a));
      return { x: p.x, title: longDate(p.date), p, week: weekAt(p.x), paceY: null as number | null };
    }
    const wx = Math.max(Math.ceil(x0), Math.min(Math.floor(x1), Math.round(hoverX)));
    const paceY = pace && wx > pace.x0 && wx <= pace.x1 ? pace.y0 + ((pace.y1 - pace.y0) * (wx - pace.x0)) / (pace.x1 - pace.x0) : null;
    return { x: wx, title: longDate(addDaysISO(programStart, wx === 0 ? 0 : wx * 7 - 1)), p: null, week: Math.max(1, wx), paceY };
  })();

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHoverX(x.invert(Math.max(0, Math.min(w, e.clientX - box.left))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return setHoverX(null);
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" ? 1 : -1;
    const from = hover ? hover.x : lastPt ? lastPt.x : x0;
    const step = hover?.p && !(dir > 0 && hover.x >= (lastPt?.x ?? 0)) ? 1 / 7 : 1;
    setHoverX(Math.max(x0, Math.min(x1, from + dir * step)));
  };

  const summary = `Weight against plan. ${lastPt ? `Your trend is ${lb(lastPt.trend)}` : "No weigh-ins in this range"}; the plan is ${lb(planEnd)} at the end of the range. Use the left and right arrow keys to read values.`;
  const tipLeft = hover ? m.left + x(hover.x) : 0;

  return (
    <div className="relative" style={{ width, height }}>
      <svg
        width={width} height={height} role="img" aria-label={summary} tabIndex={0}
        onKeyDown={onKey} onBlur={() => setHoverX(null)} data-testid="weight-chart"
        className="overflow-visible rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        <defs><clipPath id={clip}><rect width={w} height={h} /></clipPath></defs>
        <g transform={`translate(${m.left},${m.top})`}>
          {/* Phases: a tint on the current one, a hairline between the others, names where they fit. */}
          {phases.map(p => {
            const a = x(Math.max(x0, p.weekStart - 1)), b = x(Math.min(x1, p.weekEnd));
            const current = p.weekEnd === phaseEnd && nowX >= 0;
            const name = p.name.replace("->", "→");
            return (
              <g key={p.id}>
                {current && <rect x={a} width={b - a} height={h} fill={MUTED} fillOpacity={0.07} />}
                {a > 0 && view !== "full" && <line x1={a} x2={a} y1={0} y2={h} stroke={GRID} />}
                {b - a > name.length * 6.4 + 8 && (
                  <text x={(a + b) / 2} y={-10} textAnchor="middle" fontSize={11} fill={current ? INK : MUTED} fontWeight={current ? 600 : 400}>{name}</text>
                )}
              </g>
            );
          })}
          {y.ticks(5).map(t => (
            <g key={t}>
              <line x1={0} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={-8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED}>{t}</text>
            </g>
          ))}
          {dateTicks([x0, x1], programStart, w).map(t => (
            <text key={t.x} x={x(t.x)} y={h + 18} textAnchor={x(t.x) < 14 ? "start" : "middle"} fontSize={11} fill={MUTED}>{t.label}</text>
          ))}

          <g clipPath={`url(#${clip})`}>
            {view === "full" && <line x1={0} x2={w} y1={y(TARGET.weightLb)} y2={y(TARGET.weightLb)} stroke={MUTED} strokeWidth={1.5} strokeDasharray="6 4" />}
            <Area data={plan} x={d => x(d.x)} y0={d => y(d.plan)} y1={d => y(d.best)} fill={MUTED} fillOpacity={0.16} />
            <LinePath data={plan} x={d => x(d.x)} y={d => y(d.plan)} stroke={MUTED} strokeWidth={2} strokeLinejoin="round" />
            {view !== "full" && visible.map(p => p.scale != null && (
              <circle key={p.date} cx={x(p.x)} cy={y(p.scale)} r={view === "now" ? 2.5 : 1.25} fill={YOU} fillOpacity={0.4} />
            ))}
            {pace && <line x1={x(pace.x0)} y1={y(pace.y0)} x2={x(pace.x1)} y2={y(pace.y1)} stroke={YOU} strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" />}
            <LinePath data={points} x={p => x(p.x)} y={p => y(p.trend)} stroke={YOU} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" curve={curveMonotoneX} />
          </g>

          {lastPt && <circle cx={x(lastPt.x)} cy={y(lastPt.trend)} r={5} fill={YOU} stroke={SURFACE} strokeWidth={2} />}
          {ends.map((e, i) => (
            <g key={e.key}>
              <polyline points={`${w},${e.y} ${w + 8},${endYs[i]} ${w + 14},${endYs[i]}`} fill="none" stroke={e.color} strokeWidth={1.5} />
              <text x={w + 18} y={endYs[i]} dy="0.32em" fontSize={11} fill={INK}>{e.text}</text>
            </g>
          ))}

          {hover && (
            <g pointerEvents="none">
              <line x1={x(hover.x)} x2={x(hover.x)} y1={0} y2={h} stroke={MUTED} />
              {hover.p && <circle cx={x(hover.x)} cy={y(hover.p.trend)} r={5} fill={YOU} stroke={SURFACE} strokeWidth={2} />}
              {hover.paceY != null && <circle cx={x(hover.x)} cy={y(hover.paceY)} r={4} fill={SURFACE} stroke={YOU} strokeWidth={2} />}
            </g>
          )}
          <rect
            width={w} height={h} fill="transparent" style={{ touchAction: "pan-y" }}
            onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHoverX(null)} data-testid="chart-hit"
          />
        </g>
      </svg>
      {hover && (
        <div
          role="status" data-testid="chart-tooltip"
          className="pointer-events-none absolute top-7 z-10 w-44 rounded-md border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-md"
          style={{ left: Math.max(0, tipLeft + 190 > width ? tipLeft - 188 : tipLeft + 12) }}
        >
          <div className="font-medium">{hover.title}</div>
          <div className="mb-1.5 text-muted-foreground">Week {hover.week} · {getPhaseForWeek(hover.week)?.name.replace("->", "→")}</div>
          <dl className="space-y-0.5 tabular-nums">
            {hover.p && <Row k="Your trend" v={lb(hover.p.trend)} />}
            {hover.p?.scale != null && <Row k="Weigh-in" v={lb(hover.p.scale)} />}
            {hover.paceY != null && <Row k="At your pace" v={lb(hover.paceY)} />}
            <Row k="Plan" v={lb(projectedWeight(hover.week))} />
            {hover.p && <Row k="Difference" v={`${signed(hover.p.trend - projectedWeight(hover.week))} lb`} />}
            {!hover.p && <Row k="Optimistic" v={lb(projectedWeightV2(hover.week))} />}
          </dl>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>;
}
