/** Display formatting shared by the Phase 5 pages. */
import { formatThaiDate } from "@/lib/datetime/format";

export const dateText = (value: Date | null | undefined): string =>
  value ? formatThaiDate(value) : "—";

/** Takes a decimal string, so the stored value is never rounded in the database. */
export const bahtText = (value: string | null | undefined): string =>
  value
    ? `${new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2 }).format(Number(value))} บาท`
    : "—";

/** Value for a `datetime-local` input in Asia/Bangkok. */
export const bangkokInputValue = (value: Date): string =>
  new Date(value.getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
