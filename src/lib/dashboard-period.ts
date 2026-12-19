export const DASHBOARD_TIME_ZONE = "America/Fortaleza";
export type DashboardPeriodPreset = "today" | "this_week" | "7" | "30" | "90" | "custom";
export type DashboardPeriodRange = { preset: DashboardPeriodPreset; start: string; end: string; label: string };
const DAY_MS = 86400000;

export function resolveDashboardPeriod(input: { preset?: string | null; start?: string | null; end?: string | null; reference?: Date }): DashboardPeriodRange {
  const reference = input.reference ?? new Date();
  const preset = isPreset(input.preset) ? input.preset : "30";
  const today = localDateParts(reference);
  if (preset === "custom") {
    if (!isDateOnly(input.start) || !isDateOnly(input.end)) throw new RangeError("Informe data inicial e final.");
    if (input.start > input.end) throw new RangeError("A data inicial deve ser anterior à final.");
    const start = zonedMidnight(input.start); const end = zonedMidnight(addDays(input.end, 1));
    if ((end.getTime() - start.getTime()) / DAY_MS > 366) throw new RangeError("O período personalizado pode ter no máximo 366 dias.");
    return { preset, start: start.toISOString(), end: end.toISOString(), label: "Período personalizado" };
  }
  let startDate = today; let label = "Hoje";
  if (preset === "this_week") { const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); startDate = addDays(today, -((dow + 6) % 7)); label = "Esta semana"; }
  if (preset === "7" || preset === "30" || preset === "90") { const days = Number(preset); startDate = addDays(today, -(days - 1)); label = `Últimos ${days} dias`; }
  return { preset, start: zonedMidnight(startDate).toISOString(), end: zonedMidnight(addDays(today, 1)).toISOString(), label };
}
export function previousDashboardPeriod(range: DashboardPeriodRange) {
  const start = Date.parse(range.start), end = Date.parse(range.end), duration = end - start;
  return { start: new Date(start - duration).toISOString(), end: range.start };
}
export function localDateKey(value: string | Date): string { return localDateParts(value instanceof Date ? value : new Date(value)); }
export function addDays(dateOnly: string, days: number): string { const d = new Date(`${dateOnly}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
export function zonedMidnight(dateOnly: string): Date {
  const [y, m, d] = dateOnly.split("-").map(Number);
  let guess = Date.UTC(y, m - 1, d, 12);
  for (let i = 0; i < 3; i++) {
    const parts = partsInZone(new Date(guess));
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const offset = asUtc - guess;
    guess = Date.UTC(y, m - 1, d) - offset;
  }
  return new Date(guess);
}
function isPreset(v: unknown): v is DashboardPeriodPreset { return ["today","this_week","7","30","90","custom"].includes(String(v)); }
function isDateOnly(v: unknown): v is string { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)); }
function localDateParts(date: Date): string { const p = partsInZone(date); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; }
function pad(n:number){return String(n).padStart(2,"0")}
function partsInZone(date: Date) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: DASHBOARD_TIME_ZONE, year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23" }).formatToParts(date).map(p=>[p.type,p.value]));
  return { year:+values.year, month:+values.month, day:+values.day, hour:+values.hour, minute:+values.minute, second:+values.second };
}
