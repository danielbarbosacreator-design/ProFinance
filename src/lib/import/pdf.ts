// Texto de um PDF (fatura ou extrato), lido no próprio aparelho. O arquivo não sai do celular.

export class PdfPasswordError extends Error {}

export async function readPdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });
  try {
    let doc;
    try {
      doc = await task.promise;
    } catch (e) {
      if (
        e &&
        typeof e === "object" &&
        "name" in e &&
        e.name === "PasswordException"
      )
        throw new PdfPasswordError();
      throw e;
    }
    const out: string[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 12); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      // Junta os pedaços que estão na mesma altura numa linha só, da esquerda para a direita.
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const it of content.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        const y = Math.round(it.transform[5] / 3) * 3;
        const row = rows.get(y) ?? [];
        row.push({ x: it.transform[4], s: it.str });
        rows.set(y, row);
      }
      [...rows.entries()]
        .sort((a, b) => b[0] - a[0])
        .forEach(([, row]) =>
          out.push(
            row
              .sort((a, b) => a.x - b.x)
              .map((r) => r.s)
              .join(" "),
          ),
        );
    }
    return out.join("\n");
  } finally {
    await task.destroy();
  }
}
