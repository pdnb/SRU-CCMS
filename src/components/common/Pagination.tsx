import { PaginationBar } from "@/components/common/PaginationBar";

interface PaginationLinksProps {
  page: number;
  totalPages: number;
  buildHref: (page: number) => string;
}

/** Server-side half: functions cannot be handed to a Client Component. */
export function PaginationLinks({ page, totalPages, buildHref }: PaginationLinksProps) {
  if (totalPages <= 1) return null;

  return <PaginationBar page={page} totalPages={totalPages} firstHref={buildHref(1)} />;
}
