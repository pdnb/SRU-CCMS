/**
 * PDF rendering with an embedded Thai font. Cells are wrapped here because
 * pdfkit only breaks lines at spaces, which Thai text does not have.
 */
import path from "node:path";
import PDFDocument from "pdfkit";
import { appConfig } from "@/config/app";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { printable } from "@/modules/reporting/export/sanitize";
import { wrapText } from "@/modules/reporting/export/text-wrap";
import type { ReportColumn, ReportTable, ReportValue } from "@/modules/reporting/model";

// Traced into the standalone build by `outputFileTracingIncludes`.
const fontPath = (name: string) => path.join(process.cwd(), "assets", "fonts", name);

const MARGIN = 36;
const FOOTER = 18;
const PADDING = 3;
const BODY_SIZE = 8.5;
const LINE = 13;

type Doc = InstanceType<typeof PDFDocument>;

function display(column: ReportColumn, value: ReportValue | undefined): string {
  if (value === null || value === undefined) return "—";
  if (column.type === "number" && String(value).includes(".")) {
    return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2 });
  }
  return printable(String(value));
}

interface Layout {
  doc: Doc;
  columns: ReportColumn[];
  widths: number[];
  bottom: number;
  y: number;
}

function wrapCells(layout: Layout, texts: string[], font: "body" | "bold"): string[][] {
  layout.doc.font(font).fontSize(BODY_SIZE);
  return texts.map((value, index) =>
    wrapText(value, layout.widths[index]! - PADDING * 2, (part) => layout.doc.widthOfString(part)),
  );
}

function drawLines(layout: Layout, cells: string[][], height: number, header: boolean): void {
  const { doc } = layout;
  const full = layout.widths.reduce((sum, width) => sum + width, 0);
  if (header) doc.rect(MARGIN, layout.y, full, height).fill("#E8EEF7");
  doc
    .fillColor("#000000")
    .font(header ? "bold" : "body")
    .fontSize(BODY_SIZE);

  let x = MARGIN;
  cells.forEach((lines, index) => {
    const width = layout.widths[index]!;
    const right = layout.columns[index]!.type === "number";
    lines.forEach((line, row) => {
      const offset = right ? width - PADDING - doc.widthOfString(line) : PADDING;
      doc.text(line, x + offset, layout.y + PADDING + row * LINE, { lineBreak: false });
    });
    x += width;
  });
  layout.y += height;
  doc
    .moveTo(MARGIN, layout.y)
    .lineTo(MARGIN + full, layout.y)
    .lineWidth(0.4)
    .stroke("#B0B8C4");
}

const heightOf = (cells: string[][]) =>
  Math.max(...cells.map((lines) => lines.length)) * LINE + PADDING * 2;

function drawHeader(layout: Layout): void {
  const cells = wrapCells(
    layout,
    layout.columns.map((column) => column.title),
    "bold",
  );
  drawLines(layout, cells, heightOf(cells), true);
}

function newPage(layout: Layout): void {
  layout.doc.addPage();
  layout.y = MARGIN;
  drawHeader(layout);
}

/** A row stays together on one page unless it is taller than a page. */
function drawRow(layout: Layout, texts: string[]): void {
  let cells = wrapCells(layout, texts, "body");
  const pageRoom = layout.bottom - MARGIN - LINE * 2;
  if (layout.y + heightOf(cells) > layout.bottom && heightOf(cells) <= pageRoom) newPage(layout);

  while (cells.some((lines) => lines.length > 0)) {
    const room = Math.floor((layout.bottom - layout.y - PADDING * 2) / LINE);
    if (room < 1) {
      newPage(layout);
      continue;
    }
    const part = cells.map((lines) => lines.slice(0, room));
    layout.doc.font("body").fontSize(BODY_SIZE);
    drawLines(layout, part, heightOf(part), false);
    cells = cells.map((lines) => lines.slice(room));
  }
}

function heading(doc: Doc, table: ReportTable, width: number): void {
  doc.font("bold").fontSize(15).text(table.title, MARGIN, MARGIN, { width });
  doc.font("body").fontSize(9);
  doc.text(
    `${appConfig.organizationTh} · ${appConfig.name} · ข้อมูล ณ ${formatThaiDateTime(table.generatedAt)}`,
    {
      width,
    },
  );
  for (const filter of table.filters) doc.text(`${filter.label}: ${filter.value}`, { width });
  if (table.summary.length > 0) {
    doc.moveDown(0.3);
    doc.text(table.summary.map((entry) => `${entry.label}: ${entry.value}`).join("   "), {
      width,
    });
  }
}

/** Page numbers are known only after all rows are laid out. */
function numberPages(doc: Doc): void {
  const { start, count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index += 1) {
    doc.switchToPage(start + index);
    // Writing below the margin would otherwise append a page.
    doc.page.margins.bottom = 0;
    const label = `${index + 1} / ${count}`;
    doc.font("body").fontSize(8).fillColor("#555555");
    doc.text(
      label,
      doc.page.width - MARGIN - doc.widthOfString(label),
      doc.page.height - MARGIN + 4,
      { lineBreak: false },
    );
  }
}

export async function renderPdf(table: ReportTable): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: MARGIN,
    bufferPages: true,
    // Given here so the built-in Helvetica is never loaded or embedded.
    font: fontPath("Sarabun-Regular.ttf"),
    info: { Title: table.title, Creator: "SRU-CCMS" },
  });
  doc.registerFont("body", fontPath("Sarabun-Regular.ttf"));
  doc.registerFont("bold", fontPath("Sarabun-Bold.ttf"));

  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const width = doc.page.width - MARGIN * 2;
  const weights = table.columns.map((column) => column.weight ?? 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  heading(doc, table, width);
  const layout: Layout = {
    doc,
    columns: table.columns,
    widths: weights.map((weight) => (width * weight) / total),
    bottom: doc.page.height - MARGIN - FOOTER,
    y: doc.y + 8,
  };
  drawHeader(layout);
  for (const row of table.rows) {
    drawRow(
      layout,
      table.columns.map((column) => display(column, row[column.key])),
    );
  }
  if (table.rows.length === 0) {
    doc
      .font("body")
      .fontSize(9)
      .text("ไม่มีข้อมูลตามตัวกรองที่เลือก", MARGIN, layout.y + 8, { width });
  }
  numberPages(doc);
  doc.end();

  return finished;
}
