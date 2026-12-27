import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2, Check, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { PhaseTransition } from "@shared/schema";
import { DEXA_MILESTONES, BASELINE, FUTURE_MILESTONES, ffmiFromFfm, VERSION } from "@/lib/planData";
import { localTodayISO, programWeek } from "@/lib/progress";
import { dexaProblem } from "@shared/limits";
import { useProgramStart, fmtDay } from "@/hooks/use-program-start";
import { weekEndDate, addDaysISO } from "@shared/phaseSchedule";
import { ComposedChart, Line, Scatter, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";

// Predicted milestone for a week: exact match, else the nearest milestone at or before it.
function predictedFor(week: number) {
  const all = [...DEXA_MILESTONES, ...FUTURE_MILESTONES].sort((a, b) => a.week - b.week);
  return all.find(m => m.week === week) ?? [...all].reverse().find(m => m.week <= week) ?? null;
}
// Protocol "FFM loss budget": DEXA FFM more than 5 lb below the modelled end FFM.
const FFM_BUDGET_LB = 5;

type FormState = {
  date: string; week: string; milestone: string; weightLb: string;
  bodyFatPct: string; ffmLb: string; fatMassLb: string; bmdTscore: string;
  visceralFat: string; notes: string;
};

const EMPTY: FormState = {
  date: "", week: "", milestone: "", weightLb: "",
  bodyFatPct: "", ffmLb: "", fatMassLb: "", bmdTscore: "", visceralFat: "", notes: "",
};

// Build the API payload from a form state. Retention is recomputed from FFM
// against the ACTUAL logged baseline scan FFM (not the model constant) so a
// scan matching baseline reads 100%, and create + edit stay consistent.
function buildPayload(form: FormState, baselineFfm: number, programStart: string) {
  const ffmLb = parseFloat(form.ffmLb);
  const ffmVal = Number.isFinite(ffmLb) ? ffmLb : null;
  const retention = ffmVal != null && baselineFfm > 0 ? (ffmVal / baselineFfm) * 100 : null;
  const num = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
  return {
    date: form.date,
    // Left blank, the week comes from the scan date.
    week: form.week.trim() === "" && form.date ? Math.max(0, programWeek(form.date, programStart)) : Math.round(Number(form.week)) || 0,
    milestone: form.milestone,
    weightLb: num(form.weightLb),
    bodyFatPct: num(form.bodyFatPct),
    ffmLb: ffmVal,
    fatMassLb: num(form.fatMassLb),
    bmdTscore: num(form.bmdTscore),
    visceralFat: num(form.visceralFat),
    ffmRetentionPct: retention,
    notes: form.notes || null,
  };
}

function rowToForm(t: PhaseTransition): FormState {
  const s = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    date: t.date ?? "",
    week: s(t.week),
    milestone: t.milestone ?? "",
    weightLb: s(t.weightLb),
    bodyFatPct: s(t.bodyFatPct),
    ffmLb: s(t.ffmLb),
    fatMassLb: s(t.fatMassLb),
    bmdTscore: s(t.bmdTscore),
    visceralFat: s(t.visceralFat),
    notes: t.notes ?? "",
  };
}

export default function Dexa() {
  const { toast } = useToast();
  const programStart = useProgramStart();
  // Checkpoint dates follow the program start: end of week N; week 0 = the day before week 1.
  const milestoneDate = (week: number) => fmtDay(week <= 0 ? addDaysISO(programStart, -1) : weekEndDate(programStart, week));
  const { data: transitions = [] } = useQuery<PhaseTransition[]>({ queryKey: ["/api/phase-transitions"] });

  const freshForm = (): FormState => ({ ...EMPTY, date: localTodayISO() });
  const [form, setForm] = useState<FormState>(freshForm);
  const u = (k: keyof FormState, v: string) => setForm(f => ({ ...f, [k]: v }));

  // Inline-edit state: which row id is being edited, plus its working copy.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<FormState>(EMPTY);
  const eu = (k: keyof FormState, v: string) => setEditForm(f => ({ ...f, [k]: v }));

  // Delete-confirm state
  const [pendingDelete, setPendingDelete] = useState<PhaseTransition | null>(null);

  // The retention denominator for ACTUAL logged scans is the user's real
  // baseline FFM — taken from the earliest history row (Wk 0 baseline scan),
  // falling back to the model constant only if history is somehow empty.
  const baselineFfm = (() => {
    const withFfm = transitions.filter(t => t.ffmLb != null);
    if (withFfm.length === 0) return BASELINE.ffmLb;
    const base = withFfm.reduce((a, b) => (a.week <= b.week ? a : b));
    return base.ffmLb ?? BASELINE.ffmLb;
  })();

  const save = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/phase-transitions", buildPayload(form, baselineFfm, programStart));
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/phase-transitions"] });
      toast({ title: "DEXA logged" });
      setForm(freshForm());
    },
    onError: () => toast({ title: "Could not save DEXA", variant: "destructive" }),
  });

  const update = useMutation({
    mutationFn: async ({ id }: { id: number }) => {
      const res = await apiRequest("PATCH", `/api/phase-transitions/${id}`, buildPayload(editForm, baselineFfm, programStart));
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/phase-transitions"] });
      toast({ title: "DEXA updated" });
      setEditingId(null);
    },
    onError: () => toast({ title: "Could not update DEXA", variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/phase-transitions/${id}`);
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/phase-transitions"] });
      toast({ title: "DEXA deleted" });
      setPendingDelete(null);
    },
    onError: () => toast({ title: "Could not delete DEXA", variant: "destructive" }),
  });

  // Check a form before sending it; says what is wrong instead of saving nonsense.
  const ifValid = (f: FormState, go: () => void) => {
    const sameDay = transitions.some(t => t.date === f.date && t.id !== editingId);
    const problem = sameDay ? "There is already a scan on that date. Edit that one instead."
      : dexaProblem(buildPayload(f, baselineFfm, programStart), localTodayISO());
    if (problem) toast({ title: "Not saved", description: problem, variant: "destructive" });
    else go();
  };

  const startEdit = (t: PhaseTransition) => {
    setEditingId(t.id);
    setEditForm(rowToForm(t));
  };

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Track</div>
        <h1 className="text-xl font-semibold tracking-tight">DEXA & phase transitions</h1>
        <p className="text-sm text-muted-foreground">Plan cadence: a baseline scan plus a DEXA at the end of every phase — <span className="tabular-nums">Wk {DEXA_MILESTONES.map(m => m.week).join(", ")}</span>. Every gate phase pairs its DEXA with a full lab panel, and the gate decides whether the next phase starts. Skip caffeine on DEXA mornings.</p>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">Predicted milestones ({VERSION} — v1 realistic forecast)</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Wk</th><th className="pr-3">Milestone</th><th className="pr-3">Date</th><th className="pr-3">Weight</th><th className="pr-3">BF%</th><th className="pr-3">FFM</th><th className="pr-3">FFMI</th><th className="pr-3">Retention</th>
                </tr>
              </thead>
              <tbody>
                {DEXA_MILESTONES.filter(m => m.week < FUTURE_MILESTONES[0].week).map(m => (
                  <tr key={m.week} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">{m.week}</td>
                    <td className="pr-3">{m.label}</td>
                    <td className="pr-3 text-muted-foreground">{m.week <= 0 ? `by ${milestoneDate(0)}` : milestoneDate(m.week)}</td>
                    <td className="pr-3">{m.weight.toFixed(1)}</td>
                    <td className="pr-3">{m.bf.toFixed(1)}%</td>
                    <td className="pr-3">{m.ffm.toFixed(1)}</td>
                    <td className="pr-3">{ffmiFromFfm(m.ffm).adjusted.toFixed(1)}</td>
                    <td className="pr-3">{((m.ffm / BASELINE.ffmLb) * 100).toFixed(1)}%</td>
                  </tr>
                ))}
                <tr className="border-b border-border bg-muted/30">
                  <td colSpan={8} className="py-1.5 px-3 text-xs uppercase tracking-wider text-muted-foreground">Then the three build cycles (each gated on labs)</td>
                </tr>
                {FUTURE_MILESTONES.map(m => (
                  <tr key={m.week} className="border-b border-border last:border-0 text-muted-foreground">
                    <td className="py-2 pr-3">{m.week}</td>
                    <td className="pr-3">{m.label}</td>
                    <td className="pr-3">{milestoneDate(m.week)}</td>
                    <td className="pr-3">{m.weight.toFixed(1)}</td>
                    <td className="pr-3">{m.bf.toFixed(1)}%</td>
                    <td className="pr-3">{m.ffm.toFixed(1)}</td>
                    <td className="pr-3">{ffmiFromFfm(m.ffm).adjusted.toFixed(1)}</td>
                    <td className="pr-3">{((m.ffm / BASELINE.ffmLb) * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <DexaChart transitions={transitions} />

      <Card>
        <CardHeader><CardTitle className="text-base">Log new DEXA</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Field label="Date" k="date" type="date" form={form} u={u} />
            <Field label="Week" k="week" type="number" form={form} u={u} placeholder={form.date ? `${Math.max(0, programWeek(form.date, programStart))} (from the date)` : ""} />
            <Field label="Milestone" k="milestone" type="text" form={form} u={u} placeholder={`${DEXA_MILESTONES[1].label} (Wk ${DEXA_MILESTONES[1].week}), ${DEXA_MILESTONES[3].label} (Wk ${DEXA_MILESTONES[3].week}), etc.`} />
            <Field label="Weight (lb)" k="weightLb" type="number" form={form} u={u} />
            <Field label="Body fat %" k="bodyFatPct" type="number" form={form} u={u} />
            <Field label="FFM (lb)" k="ffmLb" type="number" form={form} u={u} />
            <Field label="Fat mass (lb)" k="fatMassLb" type="number" form={form} u={u} />
            <Field label="BMD T-score" k="bmdTscore" type="number" form={form} u={u} />
            <Field label="Visceral fat" k="visceralFat" type="number" form={form} u={u} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Notes</Label>
            <Textarea data-testid="input-dexa-notes" value={form.notes} onChange={e => u("notes", e.target.value)} rows={2} />
          </div>
          <div className="flex justify-end">
            <Button data-testid="button-save-dexa" onClick={() => ifValid(form, () => save.mutate())} disabled={save.isPending || !form.milestone}>{save.isPending ? "Saving…" : "Log DEXA"}</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Actual DEXA history</CardTitle></CardHeader>
        <CardContent>
          {transitions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No DEXA scans logged.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 pr-3">Wk</th><th className="pr-3">Milestone</th><th className="pr-3">Date</th><th className="pr-3">Wt</th><th className="pr-3">BF%</th><th className="pr-3">FFM</th><th className="pr-3">Ret%</th><th className="pr-3" title="FFM vs the modelled milestone; more than 5 lb under = FFM loss budget breached">FFM vs plan</th><th className="pr-3">Fat lb</th><th className="pr-3">BMD T</th><th className="pr-3">Visceral</th><th className="pr-3">Notes</th><th className="pr-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {transitions.map(t => (
                    editingId === t.id ? (
                      <tr key={t.id} data-testid={`row-dexa-edit-${t.id}`} className="border-b border-border last:border-0 bg-muted/30 align-top">
                        <td className="py-2 pr-2"><EditCell k="week" type="number" form={editForm} u={eu} className="w-14" /></td>
                        <td className="pr-2"><EditCell k="milestone" type="text" form={editForm} u={eu} className="w-40" /></td>
                        <td className="pr-2"><EditCell k="date" type="date" form={editForm} u={eu} className="w-36" /></td>
                        <td className="pr-2"><EditCell k="weightLb" type="number" form={editForm} u={eu} className="w-16" /></td>
                        <td className="pr-2"><EditCell k="bodyFatPct" type="number" form={editForm} u={eu} className="w-16" /></td>
                        <td className="pr-2"><EditCell k="ffmLb" type="number" form={editForm} u={eu} className="w-16" /></td>
                        <td className="pr-2 text-muted-foreground text-xs">auto</td>
                        <td className="pr-2 text-muted-foreground text-xs">auto</td>
                        <td className="pr-2"><EditCell k="fatMassLb" type="number" form={editForm} u={eu} className="w-16" /></td>
                        <td className="pr-2"><EditCell k="bmdTscore" type="number" form={editForm} u={eu} className="w-16" /></td>
                        <td className="pr-2"><EditCell k="visceralFat" type="number" form={editForm} u={eu} className="w-16" /></td>
                        <td className="pr-2"><EditCell k="notes" type="text" form={editForm} u={eu} className="w-40" /></td>
                        <td className="pr-1">
                          <div className="flex items-center justify-end gap-1">
                            <Button size="icon" variant="ghost" className="h-7 w-7" title="Save" data-testid={`button-dexa-save-${t.id}`}
                              disabled={update.isPending || !editForm.milestone}
                              onClick={() => ifValid(editForm, () => update.mutate({ id: t.id }))}>
                              <Check className="h-4 w-4 text-primary" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7" title="Cancel" data-testid={`button-dexa-cancel-${t.id}`}
                              onClick={() => setEditingId(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr key={t.id} data-testid={`row-dexa-${t.id}`} className="border-b border-border last:border-0">
                        <td className="py-2 pr-3">{t.week}</td>
                        <td className="pr-3">{t.milestone}</td>
                        <td className="pr-3 text-muted-foreground">{t.date}</td>
                        <td className="pr-3">{t.weightLb?.toFixed(1) ?? "—"}</td>
                        <td className="pr-3">{t.bodyFatPct?.toFixed(1) ?? "—"}</td>
                        <td className="pr-3">{t.ffmLb?.toFixed(1) ?? "—"}</td>
                        <td className="pr-3">{t.ffmRetentionPct != null ? `${t.ffmRetentionPct.toFixed(1)}%` : "—"}</td>
                        <td className="pr-3">
                          {(() => {
                            const pred = predictedFor(t.week);
                            if (t.ffmLb == null || !pred) return "—";
                            const diff = t.ffmLb - pred.ffm;
                            const over = diff < -FFM_BUDGET_LB;
                            return (
                              <span className={over ? "text-destructive font-medium" : diff >= 0 ? "text-primary" : ""}
                                title={`Modelled FFM at Wk ${pred.week}: ${pred.ffm.toFixed(1)} lb`}>
                                {diff >= 0 ? "+" : "−"}{Math.abs(diff).toFixed(1)} lb{over ? " · over budget" : ""}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="pr-3">{t.fatMassLb?.toFixed(1) ?? "—"}</td>
                        <td className="pr-3">{t.bmdTscore ?? "—"}</td>
                        <td className="pr-3">{t.visceralFat ?? "—"}</td>
                        <td className="pr-3 text-muted-foreground text-xs max-w-[16rem] truncate" title={t.notes ?? ""}>{t.notes ?? ""}</td>
                        <td className="pr-1">
                          <div className="flex items-center justify-end gap-1">
                            <Button size="icon" variant="ghost" className="h-7 w-7" title="Edit" data-testid={`button-dexa-edit-${t.id}`}
                              onClick={() => startEdit(t)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" title="Delete" data-testid={`button-dexa-delete-${t.id}`}
                              onClick={() => setPendingDelete(t)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  ))}
                </tbody>
              </table>
              {editingId != null && (
                <p className="mt-2 text-xs text-muted-foreground">FFM retention % and FFM vs plan are recomputed automatically from FFM against your logged baseline scan ({baselineFfm.toFixed(1)} lb) when you save.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={pendingDelete != null} onOpenChange={o => { if (!o) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this DEXA scan?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete && (
                <>This removes the <strong>{pendingDelete.milestone}</strong> scan (Wk {pendingDelete.week}, {pendingDelete.date}) from your actual history. This cannot be undone.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => pendingDelete && remove.mutate(pendingDelete.id)}
              data-testid="button-dexa-confirm-delete">
              {remove.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Field({ label, k, type, form, u, placeholder }: any) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`input-${k}`} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={`input-${k}`} data-testid={`input-${k}`} type={type} value={form[k]} onChange={e => u(k, e.target.value)} placeholder={placeholder} step="any" className="tabular-nums" />
    </div>
  );
}

function EditCell({ k, type, form, u, className }: any) {
  return (
    <Input
      aria-label={k}
      data-testid={`edit-${k}`}
      type={type}
      value={form[k]}
      onChange={e => u(k, e.target.value)}
      step="any"
      className={`h-8 tabular-nums ${className ?? ""}`}
    />
  );
}

function DexaChart({ transitions }: { transitions: PhaseTransition[] }) {
  const planned = [...DEXA_MILESTONES]
    .sort((a, b) => a.week - b.week)
    .map(m => ({ week: m.week, plannedFfm: m.ffm, plannedBf: m.bf }));
  const actual = transitions
    .filter(t => t.ffmLb != null || t.bodyFatPct != null)
    .map(t => ({ week: t.week, actualFfm: t.ffmLb ?? undefined, actualBf: t.bodyFatPct ?? undefined }));
  if (actual.length === 0) return null;
  const axis = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
  return (
    <Card data-testid="card-dexa-chart">
      <CardHeader><CardTitle className="text-base">Actual vs predicted</CardTitle></CardHeader>
      <CardContent>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
              <XAxis dataKey="week" type="number" domain={[0, "dataMax"]} tick={axis} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} allowDuplicatedCategory={false} />
              <YAxis yAxisId="ffm" tick={axis} tickLine={false} axisLine={false} unit=" lb" width={56} domain={["dataMin - 3", "dataMax + 3"]} />
              <YAxis yAxisId="bf" orientation="right" tick={axis} tickLine={false} axisLine={false} unit="%" width={40} domain={[0, "dataMax + 3"]} />
              <Tooltip
                contentStyle={{ backgroundColor: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12 }}
                labelFormatter={(w) => `Week ${w}`}
                formatter={(v, n) => [typeof v === "number" ? v.toFixed(1) : String(v), String(n)]}
              />
              <Line yAxisId="ffm" data={planned} dataKey="plannedFfm" name="Predicted FFM" stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" dot={false} isAnimationActive={false} />
              <Line yAxisId="bf" data={planned} dataKey="plannedBf" name="Predicted BF%" stroke="hsl(var(--chart-2))" strokeDasharray="4 4" dot={false} isAnimationActive={false} />
              <Scatter yAxisId="ffm" data={actual} dataKey="actualFfm" name="Actual FFM" fill="hsl(var(--primary))" isAnimationActive={false} />
              <Scatter yAxisId="bf" data={actual} dataKey="actualBf" name="Actual BF%" fill="hsl(var(--chart-2))" isAnimationActive={false} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
