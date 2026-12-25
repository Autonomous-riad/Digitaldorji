/**
 * Safe UTF-8 (with BOM for Excel Bangla support) CSV export utility.
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR).
 */

const sanitizeCsvCell = (raw: unknown): string => {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).replace(/\r\n|\r|\n/g, ' ');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => unknown;
}

export function buildCsvString<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const headerLine = columns.map((c) => sanitizeCsvCell(c.header)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((c) => sanitizeCsvCell(c.value(row))).join(',')
  );
  // Prepend UTF-8 BOM so Excel renders Bangla text cleanly
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

export function downloadCsvFile<T>(
  filename: string,
  rows: T[],
  columns: CsvColumn<T>[]
): void {
  const csvContent = buildCsvString(rows, columns);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
