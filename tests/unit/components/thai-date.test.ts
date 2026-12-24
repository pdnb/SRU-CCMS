import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import { buddhistEra } from "@/components/common/buddhist-era";

const { format, parse } = buddhistEra.locale;
const read = (text: string, pattern = "DD/MM/YYYY") => parse("th_TH", text, [pattern]);

describe("Buddhist-era calendar", () => {
  it("writes the year 543 years ahead and reads it back", () => {
    const date = dayjs("2026-12-24");

    expect(format("th_TH", date, "DD/MM/YYYY")).toBe("24/12/2569");
    expect(read("24/12/2569")?.format("YYYY-MM-DD")).toBe("2026-12-24");
  });

  it("names months in Thai", () => {
    expect(format("th_TH", dayjs("2026-12-01"), "MMMM YYYY")).toBe("ธันวาคม 2569");
  });

  // 2571 is not a leap year of the common era, but 2571 BE is 2028.
  it("accepts 29 February of a leap year", () => {
    expect(read("29/02/2571")?.format("YYYY-MM-DD")).toBe("2028-02-29");
    expect(read("29/02/2570")).toBeNull();
  });

  it("refuses a common-era year instead of guessing", () => {
    expect(read("24/12/2026")).toBeNull();
  });

  it("keeps the time of day", () => {
    expect(read("24/12/2569 08:30", "DD/MM/YYYY HH:mm")?.format("YYYY-MM-DDTHH:mm")).toBe(
      "2026-12-24T08:30",
    );
  });
});
