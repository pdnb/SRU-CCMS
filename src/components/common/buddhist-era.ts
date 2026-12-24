/**
 * Day.js calendar for Ant Design pickers that shows and reads Buddhist-era
 * years. Values stay ordinary dates; only the text differs.
 */
import dayjsGenerateConfig from "@rc-component/picker/generate/dayjs";
import type { GenerateConfig } from "@rc-component/picker/generate";
import type { Dayjs } from "dayjs";
import "dayjs/locale/th";

const OFFSET = 543;
/** A typed year below this is taken for a common-era year and refused. */
const EARLIEST = 2400;

const base = dayjsGenerateConfig;

export const buddhistEra: GenerateConfig<Dayjs> = {
  ...base,
  locale: {
    ...base.locale,
    format: (locale, date, format) =>
      base.locale.format(locale, date, format.replaceAll("YYYY", `[${date.year() + OFFSET}]`)),
    parse: (locale, text, formats) => {
      if (!formats.some((format) => format.includes("YYYY"))) {
        return base.locale.parse(locale, text, formats);
      }
      // Converted before parsing: 29/02/2571 is not a date of the common era.
      const year = /\d{4}/.exec(text)?.[0];
      if (!year || Number(year) < EARLIEST) return null;
      return base.locale.parse(locale, text.replace(year, String(Number(year) - OFFSET)), formats);
    },
  },
};
