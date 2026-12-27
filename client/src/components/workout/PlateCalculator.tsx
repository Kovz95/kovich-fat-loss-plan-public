import { useState, useMemo, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Calculator } from "lucide-react";
import { plateRoundLb, plateRoundKg, plateMathLb, plateMathKg } from "./units";

// ============================================================
// PLATE CALCULATOR — standalone widget. Target weight in → plates per side out.
// Assumes standard power bar: 45 lb (LB mode) / 20 kg (KG mode).
// ============================================================
export function PlateCalculator({ mainUnit = "lb" }: { mainUnit?: "lb" | "kg" }) {
  const [unit, setUnit] = useState<"lb" | "kg">(mainUnit);
  const [target, setTarget] = useState("");

  // When the user toggles the unit switch, convert the current target value into
  // the new unit so 225 lb -> ~102.5 kg instead of staying as 225. Rounds to the
  // nearest 0.5 (matching the input step + the plate-rounding helpers).
  const handleUnitChange = (nextIsKg: boolean) => {
    const next: "lb" | "kg" = nextIsKg ? "kg" : "lb";
    if (next === unit) return;
    const n = parseFloat(target);
    if (!isNaN(n) && n > 0) {
      const converted = next === "kg" ? n * 0.45359237 : n / 0.45359237;
      const snapped = Math.round(converted * 2) / 2;
      setTarget(String(snapped));
    }
    setUnit(next);
  };

  // Follow the tracker's main LB/KG switch (and the saved setting once it loads).
  // The calculator's own switch still works for a one-off check in the other unit.
  useEffect(() => { handleUnitChange(mainUnit === "kg"); }, [mainUnit]); // eslint-disable-line react-hooks/exhaustive-deps

  const targetNum = parseFloat(target);
  const valid = !isNaN(targetNum) && targetNum > 0;
  const barWeight = unit === "lb" ? 45 : 20;
  const barLabel = unit === "lb" ? "45 lb power bar" : "20 kg power bar";

  const result = useMemo(() => {
    if (!valid) return null;
    const snapped = unit === "lb" ? plateRoundLb(targetNum) : plateRoundKg(targetNum);
    const breakdown = unit === "lb" ? plateMathLb(snapped) : plateMathKg(snapped);
    return { snapped, breakdown };
  }, [target, unit, valid, targetNum]);

  return (
    <Card data-testid="card-plate-calculator">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Plate calculator</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">LB</span>
            <Switch
              data-testid="switch-plate-calc-unit"
              checked={unit === "kg"}
              onCheckedChange={handleUnitChange}
            />
            <span className="text-xs text-muted-foreground">KG</span>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Target weight ({unit})</Label>
              <Input
                data-testid="input-plate-calc-target"
                type="number" step="0.5" inputMode="decimal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={unit === "lb" ? "e.g. 225" : "e.g. 100"}
                className="tabular-nums"
              />
            </div>
            <div className="text-xs text-muted-foreground">
              <div>Bar: <span className="font-medium text-foreground">{barLabel}</span></div>
              <div className="mt-0.5">Min loadable: {barWeight} {unit}</div>
            </div>
          </div>
          {/* Quick-pick row — own line so chips can wrap freely without overflowing the column */}
          <div className="space-y-1.5">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Quick pick</Label>
            <div className="flex flex-wrap gap-1.5">
              {(unit === "lb"
                ? [95, 135, 185, 225, 275, 315, 365, 405]
                : [40, 60, 80, 100, 120, 140, 160, 180]
              ).map((q) => (
                <Button
                  key={q}
                  data-testid={`button-plate-quick-${q}`}
                  variant={parseFloat(target) === q ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTarget(String(q))}
                  className="text-xs tabular-nums h-7 px-2.5"
                >
                  {q}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {valid && result && (
          <div className="mt-4 p-3 rounded-md bg-muted/30 border border-border">
            {targetNum < barWeight ? (
              <div className="text-sm text-muted-foreground">
                Target ({targetNum} {unit}) is below the bar’s weight ({barWeight} {unit}). Use dumbbells or a lighter bar.
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xs uppercase tracking-wider text-muted-foreground">Loaded total</span>
                  <span className="text-lg font-semibold tabular-nums">{result.snapped % 1 === 0 ? result.snapped.toFixed(0) : result.snapped.toFixed(unit === "lb" ? 1 : 2)} {unit}</span>
                  {Math.abs(result.snapped - targetNum) > 0.01 && (
                    <span className="text-xs text-muted-foreground">(nearest you can load to {targetNum} {unit})</span>
                  )}
                </div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xs uppercase tracking-wider text-muted-foreground">Per side</span>
                  <span className="text-sm font-medium tabular-nums">{result.breakdown}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
