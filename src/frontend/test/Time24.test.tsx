import { expect, test } from "vitest";
import { chileStamp, validTime24 } from "../src/visitDateTime";
import { followUpUtc } from "../src/commercialFlow";

test("muestra medianoche, mediodía y tarde en horario de Santiago", () => {
  expect(chileStamp(undefined)).toBe("Sin fecha");
  expect(chileStamp("2026-12-13T03:00:00Z")).toContain("00:00");
  expect(chileStamp("2026-12-13T15:00:00Z")).toContain("12:00");
  expect(chileStamp("2026-12-13T18:30:00Z")).toContain("15:30");
  expect(followUpUtc("2026-12-13T15:30")).toBe("2026-12-13T18:30:00.000Z");
});

test("rechaza horarios incompletos o fuera de rango", () => {
  for (const time of ["24:00", "12:60", "14:", "1", ""]) {
    expect(validTime24(time)).toBe(false);
    expect(followUpUtc("2026-12-13T" + time)).toBeNull();
  }
  expect(validTime24("23:59")).toBe(true);
});
