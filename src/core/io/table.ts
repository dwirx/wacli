export function renderTable(headers: string[], rows: string[][]): string {
  if (rows.length === 0) {
    return "(no data)";
  }

  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index]?.length ?? 0)),
  );

  const headerLine = headers
    .map((header, index) => header.padEnd(widths[index] ?? header.length))
    .join("  ");

  const separator = widths.map((width) => "-".repeat(width)).join("  ");

  const rowLines = rows.map((row) =>
    row
      .map((value, index) => value.padEnd(widths[index] ?? value.length))
      .join("  "),
  );

  return [headerLine, separator, ...rowLines].join("\n");
}
