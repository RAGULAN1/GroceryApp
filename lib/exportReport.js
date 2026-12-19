// Download a report as Excel (CSV) or PDF - Admin -> Reports (each report has its own ⬇️ Export).
// Web: CSV downloads straight away; PDF opens the print window (choose "Save as PDF").
// Phone app: the file is made and the share sheet opens.
import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";

const cell = (v) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const esc = (v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const stamp = () => new Date().toISOString().slice(0, 10);
export const fileName = (title) => `KadaiVeedhi-${String(title).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${stamp()}`;

/** head: ["Day", "Orders", ...]; rows: [[...], ...] */
export async function exportCsv(title, head, rows) {
  const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"); // BOM so Excel shows Tamil
  const name = `${fileName(title)}.csv`;
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return name;
  }
  const uri = FileSystem.documentDirectory + name;
  await FileSystem.writeAsStringAsync(uri, csv);
  await Sharing.shareAsync(uri, { mimeType: "text/csv" });
  return name;
}

/** The same table as a printable PDF page. note: a line under the title (e.g. the period). */
export async function exportPdf(title, head, rows, note = "") {
  const html = `<html><head><meta charset="utf-8"><title>${esc(fileName(title))}</title><style>
    body{font-family:Arial,sans-serif;padding:24px;color:#1A2E1A}h1{margin:0 0 4px}p{color:#666;margin:0 0 16px}
    table{width:100%;border-collapse:collapse;font-size:13px}th{background:#1A2E1A;color:#fff;padding:8px;text-align:left}
    td{padding:7px 8px;border-bottom:1px solid #eee}tr:nth-child(even) td{background:#f7f7f2}.f{color:#888;font-size:11px;margin-top:16px}
  </style></head><body><h1>Kadai Veedhi - ${esc(title)}</h1><p>${esc(note)}${note ? " · " : ""}Made on ${new Date().toLocaleString("en-IN")}</p>
  <table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>
  <div class="f">kadaiveedhistore.com</div></body></html>`;
  if (Platform.OS === "web") {
    // print only this report (expo-print on web would print the whole Admin page)
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    await new Promise((r) => setTimeout(r, 250));
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: "application/pdf" });
}
