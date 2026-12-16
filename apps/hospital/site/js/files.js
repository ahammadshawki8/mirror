// Files in and out of the desk: lab reports arrive as PDF or text; summaries,
// sample reports and the pool leave as PDF or CSV. Everything happens in the
// browser: no file is sent anywhere.

const PDFJS = new URL("./pdfjs/pdf.min.mjs", import.meta.url).href;
const PDFJS_WORKER = new URL("./pdfjs/pdf.worker.min.mjs", import.meta.url).href;
const MAX_BYTES = 8 * 1024 * 1024;

/** Reads one dropped or chosen file as text. PDFs go through pdf.js, loaded only when needed. */
export async function readReportFile(file) {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 8 MB.`);
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return readPdf(file);
  if (/^image\//.test(file.type)) throw new Error(`${file.name} is an image. Upload the lab's PDF or text export.`);
  const text = await file.text();
  if (/[\u0000-\u0008\u000e-\u001f]/.test(text.slice(0, 2000))) throw new Error(`${file.name} does not look like a text report.`);
  return text.replace(/\r\n?/g, "\n");
}

async function readPdf(file) {
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const pages = [];
  for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Rebuild lines from positioned text runs: same baseline means same line.
    const rows = new Map();
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = Math.round(item.transform[5]);
      const x = item.transform[4];
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push([x, item.str]);
    }
    const lines = [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, runs]) => runs.sort((a, b) => a[0] - b[0]).map((r) => r[1]).join("").replace(/\s+$/, ""));
    pages.push(lines.join("\n"));
  }
  const text = pages.join("\n\n").trim();
  if (!text) throw new Error(`${file.name} has no text layer. Ask the lab for a text PDF or export.`);
  return text;
}

/**
 * A small, dependency-free PDF writer: monospaced text on A4 pages, with a
 * title line. Enough for sample reports and pair summaries.
 */
export function makePdf(lines, { title = "MIRROR" } = {}) {
  const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1");
  const perPage = 52;
  const body = [title, "", ...lines];
  const pages = [];
  for (let i = 0; i < body.length; i += perPage) pages.push(body.slice(i, i + perPage));
  if (!pages.length) pages.push([title]);

  const objects = [];
  const add = (s) => objects.push(s) && objects.length;
  const catalog = add(null);
  const pagesObj = add(null);
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>");
  const kids = [];
  pages.forEach((chunk, pi) => {
    const ops = ["BT", "/F1 9.5 Tf", "14 TL", "48 790 Td"];
    chunk.forEach((line, li) => {
      if (pi === 0 && li === 0) ops.push("/F2 12 Tf", `(${ascii(line)}) Tj`, "/F1 9.5 Tf", "T*");
      else ops.push(`(${ascii(line)}) Tj`, "T*");
    });
    ops.push("ET", "BT /F1 8 Tf 48 36 Td", `(MIRROR research prototype, synthetic data. Page ${pi + 1} of ${pages.length}) Tj`, "ET");
    const stream = ops.join("\n");
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`));
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: "application/pdf" });
}

export function toCsv(rows) {
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // never let a spreadsheet run a cell as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
