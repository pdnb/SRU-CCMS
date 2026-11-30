/** Reads exported files back, the way a recipient would see them. */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import readXlsxFile from "read-excel-file/node";

export async function readSheet(bytes: Buffer): Promise<string[][]> {
  const sheets = await readXlsxFile(bytes);
  return sheets[0]!.data.map((row) => row.map((cell) => (cell === null ? "" : String(cell))));
}

/** The data rows under the header row, up to the first empty row. */
export function dataRows(sheet: string[][], firstHeader: string): string[][] {
  const header = sheet.findIndex((row) => row[0] === firstHeader);
  if (header < 0) throw new Error(`header ${firstHeader} not found`);
  const rest = sheet.slice(header + 1);
  const end = rest.findIndex((row) => row.every((cell) => cell === ""));
  return end < 0 ? rest : rest.slice(0, end);
}

export async function readPdf(bytes: Buffer): Promise<string[]> {
  const loading = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const document = await loading.promise;
  const pages: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  await loading.destroy();
  return pages;
}
