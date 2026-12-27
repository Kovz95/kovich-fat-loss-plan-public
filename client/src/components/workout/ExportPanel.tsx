import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileDown } from "lucide-react";

// ============================================================
// EXPORT PANEL — CSV per type + full XLSX workbook
// ============================================================
export function ExportPanel() {
  const downloads: Array<{ label: string; href: string; testId: string }> = [
    { label: "Sessions CSV", href: "/api/export/sessions.csv", testId: "button-export-sessions-csv" },
    { label: "Exercises CSV", href: "/api/export/exercises.csv", testId: "button-export-exercises-csv" },
    { label: "Set logs CSV", href: "/api/export/set-logs.csv", testId: "button-export-set-logs-csv" },
    { label: "Daily logs CSV", href: "/api/export/daily-logs.csv", testId: "button-export-daily-logs-csv" },
    { label: "Full XLSX workbook", href: "/api/export/workbook.xlsx", testId: "button-export-workbook-xlsx" },
  ];
  return (
    <Card data-testid="card-export-panel">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <FileDown className="w-4 h-4 text-muted-foreground" />
          <CardTitle className="text-base">Export data</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          {downloads.map((d) => (
            <a key={d.href} href={d.href} download data-testid={d.testId}>
              <Button variant="outline" size="sm" className="text-xs">
                <FileDown className="w-3.5 h-3.5 mr-1" /> {d.label}
              </Button>
            </a>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          CSVs include all rows for the given table; the XLSX workbook has separate sheets for set logs, sessions, exercises, and daily logs.
        </p>
      </CardContent>
    </Card>
  );
}
