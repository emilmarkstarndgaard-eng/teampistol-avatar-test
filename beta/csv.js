function csv(value) {
  const str = String(value ?? "");
  return (
    '"' +
    (/^[\s]*[=+@-]/.test(str) ? "'" : "") +
    str.replaceAll('"', '""') +
    '"'
  );
}
export function downloadCSV(data, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(
      ["\uFEFF" + data.map((row) => row.map(csv).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
