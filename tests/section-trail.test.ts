import { describe, expect, it } from "vitest";
import { placeLabel, sectionTrail } from "@/lib/section-trail";

describe("section trail", () => {
  it("starts from the shift screen and names the open report tab", () => {
    const trail = sectionTrail("/reports", new URLSearchParams("tab=transactions"));
    expect(trail.map((c) => c.label)).toEqual(["Смена", "Отчёты", "Транзакции"]);
    expect(trail[1]?.href).toBe("/reports");
    expect(trail[2]?.href).toBe("/reports?tab=transactions");
  });

  it("keeps a nested salary tab behind the reports tab", () => {
    const trail = sectionTrail("/reports", new URLSearchParams("tab=salaries&pay=bonus"));
    expect(trail.map((c) => c.label)).toEqual(["Смена", "Отчёты", "Зарплаты", "Премии"]);
    expect(trail[2]?.href).toBe("/reports?tab=salaries");
  });

  it("names the open screen, including the home screen", () => {
    expect(placeLabel("/reports?tab=transactions")).toBe("Транзакции");
    expect(placeLabel("/dashboard")).toBe("Смена");
  });

  it("omits the default tab", () => {
    const trail = sectionTrail("/housekeeping", new URLSearchParams());
    expect(trail.map((c) => c.label)).toEqual(["Смена", "Уборка"]);
  });
});
