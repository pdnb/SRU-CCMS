export type SearchParams = Record<string, string | string[] | undefined>;

/** Keeps only single-valued query parameters, ready for Zod parsing. */
export function singleValues(params: SearchParams): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).filter((entry): entry is [string, string] => {
      return typeof entry[1] === "string" && entry[1] !== "";
    }),
  );
}

/** Pagination link that preserves the active search, filters and sorting. */
export function pageHref(path: string, params: SearchParams, page: number): string {
  const search = new URLSearchParams(singleValues(params));
  search.set("page", String(page));
  return `${path}?${search.toString()}`;
}
