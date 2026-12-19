import { describe, expect, it } from "vitest";
import { localDateKey, resolveDashboardPeriod } from "@/lib/dashboard-period";
describe("dashboard period",()=>{
 it("uses Fortaleza calendar day including today",()=>{const r=resolveDashboardPeriod({preset:"today",reference:new Date("2026-12-19T23:30:00-03:00")});expect(r.start).toBe("2026-12-19T03:00:00.000Z");expect(r.end).toBe("2026-12-20T03:00:00.000Z");});
 it("custom range is inclusive",()=>{const r=resolveDashboardPeriod({preset:"custom",start:"2026-12-13",end:"2026-12-19"});expect(r.start).toBe("2026-12-13T03:00:00.000Z");expect(r.end).toBe("2026-12-20T03:00:00.000Z");});
 it("local date does not shift late responses",()=>expect(localDateKey("2026-12-19T20:07:00-03:00")).toBe("2026-12-19"));
});
