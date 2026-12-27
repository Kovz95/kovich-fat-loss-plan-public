import { useState, useMemo, useEffect } from "react";
import { ALL_DAY_KEYS } from "@shared/planVariant";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TrendingUp } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip, Legend, BarChart, Bar, CartesianGrid } from "recharts";
import type { Exercise } from "@shared/schema";
import { lbToKg, displayWeight } from "./units";

// ============================================================
// Progression charts — per-exercise trend lines
// ============================================================
type ProgressionPoint = {
  date: string;
  sessionId: number;
  week: number | null;
  phase: string | null;
  topWeightLb: number;
  topReps: number;
  topRpe: number | null;
  e1rm: number;
  totalVolume: number;
  workingSetCount: number;
};

export function ProgressionCharts({ exercises, unit: mainUnit }: { exercises: Exercise[]; unit: "lb" | "kg" }) {
  // Default to the first main lift if present, else first exercise
  const defaultId = useMemo(() => {
    const main = exercises.find((e) => e.isMainLift);
    return (main ?? exercises[0])?.id ?? null;
  }, [exercises]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  useEffect(() => {
    if (selectedId == null && defaultId != null) setSelectedId(defaultId);
  }, [defaultId, selectedId]);

  const { data: progression = [] } = useQuery<ProgressionPoint[]>({
    queryKey: [`/api/exercises/${selectedId}/progression`],
    enabled: selectedId != null,
  });

  const selectedEx = exercises.find((e) => e.id === selectedId);
  // Same rule as the exercise card: an exercise's own unit wins over the main switch.
  const unit: "lb" | "kg" = (selectedEx?.preferredUnit as "lb" | "kg" | null | undefined) ?? mainUnit;

  // Convert weights to display unit
  const chartData = useMemo(() => {
    return progression.map((p) => ({
      ...p,
      // Display values in chosen unit
      topWeight: unit === "lb" ? p.topWeightLb : +lbToKg(p.topWeightLb).toFixed(1),
      e1rmDisplay: unit === "lb" ? p.e1rm : +lbToKg(p.e1rm).toFixed(1),
      volumeDisplay: unit === "lb" ? Math.round(p.totalVolume) : Math.round(lbToKg(p.totalVolume)),
      label: p.date.slice(5), // MM-DD
    }));
  }, [progression, unit]);

  const stats = useMemo(() => {
    if (chartData.length === 0) return null;
    const first = chartData[0];
    const last = chartData[chartData.length - 1];
    const e1rmDelta = last.e1rmDisplay - first.e1rmDisplay;
    const weightDelta = last.topWeight - first.topWeight;
    const maxE1rm = Math.max(...chartData.map((d) => d.e1rmDisplay));
    const maxTop = Math.max(...chartData.map((d) => d.topWeight));
    return { e1rmDelta, weightDelta, maxE1rm, maxTop, sessions: chartData.length };
  }, [chartData]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Progression</CardTitle>
          </div>
          <Select
            value={selectedId?.toString() ?? ""}
            onValueChange={(v) => setSelectedId(parseInt(v))}
          >
            <SelectTrigger data-testid="select-chart-exercise" className="w-full sm:w-72">
              <SelectValue placeholder="Pick an exercise" />
            </SelectTrigger>
            <SelectContent>
              {/* Group: main lifts first, then by day */}
              {ALL_DAY_KEYS.map((day) => {
                const items = exercises.filter((e) => e.dayTemplate === day);
                if (items.length === 0) return null;
                return (
                  <div key={day}>
                    <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-muted-foreground">{day}</div>
                    {items.map((e) => (
                      <SelectItem key={e.id} value={e.id.toString()}>
                        {e.isMainLift ? "★ " : ""}
                        {e.name}
                      </SelectItem>
                    ))}
                  </div>
                );
              })}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {selectedEx && (
          <div className="text-xs text-muted-foreground">
            {selectedEx.prescribedSets}×{selectedEx.prescribedRepsLow === selectedEx.prescribedRepsHigh
              ? selectedEx.prescribedRepsLow
              : `${selectedEx.prescribedRepsLow}-${selectedEx.prescribedRepsHigh}`}
            {selectedEx.startingLoadLb != null && ` · started at ${displayWeight(selectedEx.startingLoadLb, unit)} ${unit}`}
          </div>
        )}

        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No working sets logged yet for this exercise. Log a session and your trends will appear here.
          </p>
        ) : (
          <>
            {/* Summary stats */}
            {stats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <StatBox label="Sessions" value={stats.sessions.toString()} />
                <StatBox
                  label={`e1RM (${unit})`}
                  value={chartData[chartData.length - 1].e1rmDisplay.toFixed(1)}
                  delta={stats.e1rmDelta}
                />
                <StatBox
                  label={`Top set (${unit})`}
                  value={chartData[chartData.length - 1].topWeight.toFixed(1)}
                  delta={stats.weightDelta}
                />
                <StatBox label={`Peak e1RM (${unit})`} value={stats.maxE1rm.toFixed(1)} />
              </div>
            )}

            {/* e1RM + Top set chart */}
            <div>
              <div className="text-xs text-muted-foreground mb-2">
                Top working set weight + Epley e1RM ({unit})
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                      width={45}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 6,
                        fontSize: 12,
                      }}
                      formatter={(value: any, name: string) => [value, name]}
                      labelFormatter={(label, payload) => {
                        const p: any = payload?.[0]?.payload;
                        return p ? `${p.date}${p.phase ? ` · ${p.phase}` : ""}` : label;
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="topWeight"
                      name="Top set"
                      stroke="hsl(var(--chart-1))"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="e1rmDisplay"
                      name="e1RM"
                      stroke="hsl(var(--chart-2))"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Volume chart */}
            <div>
              <div className="text-xs text-muted-foreground mb-2">
                Total working volume per session ({unit} · sets × reps × weight)
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                      width={45}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 6,
                        fontSize: 12,
                      }}
                      labelFormatter={(label, payload) => {
                        const p: any = payload?.[0]?.payload;
                        return p ? `${p.date}${p.phase ? ` · ${p.phase}` : ""}` : label;
                      }}
                    />
                    <Bar dataKey="volumeDisplay" name="Volume" fill="hsl(var(--chart-3))" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Recent sessions table */}
            <div>
              <div className="text-xs text-muted-foreground mb-2">Recent sessions</div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="text-left text-muted-foreground border-b border-border">
                      <th className="py-1.5 pr-2">Date</th>
                      <th className="pr-2">Wk</th>
                      <th className="pr-2">Phase</th>
                      <th className="pr-2">Top set</th>
                      <th className="pr-2">e1RM</th>
                      <th className="pr-2">Sets</th>
                      <th className="pr-2">Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...chartData].reverse().slice(0, 8).map((d) => (
                      <tr key={d.sessionId} className="border-b border-border last:border-0">
                        <td className="py-1.5 pr-2">{d.date}</td>
                        <td className="pr-2">{d.week ?? "—"}</td>
                        <td className="pr-2 text-muted-foreground">{d.phase ?? "—"}</td>
                        <td className="pr-2 font-medium">{d.topWeight} × {d.topReps}</td>
                        <td className="pr-2">{d.e1rmDisplay.toFixed(1)}</td>
                        <td className="pr-2">{d.workingSetCount}</td>
                        <td className="pr-2 text-muted-foreground">{d.volumeDisplay.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StatBox({ label, value, delta }: { label: string; value: string; delta?: number }) {
  const deltaColor = delta == null ? "" : delta > 0 ? "text-green-500" : delta < 0 ? "text-destructive" : "text-muted-foreground";
  return (
    <div className="p-3 rounded-md border border-border bg-muted/20">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums mt-0.5">{value}</div>
      {delta != null && delta !== 0 && (
        <div className={`text-[10px] tabular-nums mt-0.5 ${deltaColor}`}>
          {delta > 0 ? "+" : ""}
          {delta.toFixed(1)} since start
        </div>
      )}
    </div>
  );
}
