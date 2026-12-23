/**
 * The words in a PDF, read on the device.
 *
 * publik's chat takes text, not files, so its PDFs are read here. The reader is
 * loaded only when a PDF is opened. A scan has pictures of words and no words,
 * which is said plainly rather than sent on as an empty document.
 */

export class ScannedPdfError extends Error {
  constructor() {
    super(
      'This PDF has no text in it, so it is probably a scan. Choose your own Gemini key in Settings to read scans.',
    );
    this.name = 'ScannedPdfError';
  }
}

interface TextPiece {
  str?: string;
  hasEOL?: boolean;
}

/** One page's pieces as readable lines. */
export function joinPieces(pieces: TextPiece[]): string {
  let out = '';
  for (const piece of pieces) {
    out += piece.str ?? '';
    if (piece.hasEOL) out += '\n';
  }
  return out.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function pdfText(file: Blob): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const pdf = await task.promise.catch((e: unknown) => {
      throw new Error(
        e instanceof Error && e.name === 'PasswordException'
          ? 'This PDF is locked with a password. Save a copy without one and try again.'
          : 'This PDF could not be opened. It may be damaged.',
      );
    });
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const text = joinPieces((await page.getTextContent()).items as TextPiece[]);
      if (text) pages.push(`[Page ${n}]\n${text}`);
      page.cleanup();
    }
    const all = pages.join('\n\n');
    if (all.replace(/\[Page \d+\]|\s/g, '').length < 20) throw new ScannedPdfError();
    return all;
  } finally {
    await task.destroy();
  }
}
