/**
 * Line breaking for PDF cells. Thai has no spaces between words, so break
 * points come from `Intl.Segmenter`; an oversized word is cut between
 * grapheme clusters so vowels and tone marks stay with their consonant.
 */
const words = new Intl.Segmenter("th", { granularity: "word" });
const graphemes = new Intl.Segmenter("th", { granularity: "grapheme" });

const parts = (segmenter: Intl.Segmenter, text: string) =>
  [...segmenter.segment(text)].map((segment) => segment.segment);

function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  widthOf: (text: string) => number,
): string[] {
  const lines: string[] = [];
  let line = "";

  const push = (piece: string): void => {
    if (widthOf(line + piece) <= maxWidth || line === "") {
      line += piece;
      return;
    }
    lines.push(line);
    line = piece;
  };

  for (const word of parts(words, paragraph)) {
    if (widthOf(word) <= maxWidth) push(word);
    else for (const cluster of parts(graphemes, word)) push(cluster);
  }
  lines.push(line);

  return lines;
}

export function wrapText(
  text: string,
  maxWidth: number,
  widthOf: (text: string) => number,
): string[] {
  return text.split(/\r?\n/).flatMap((paragraph) => wrapParagraph(paragraph, maxWidth, widthOf));
}
