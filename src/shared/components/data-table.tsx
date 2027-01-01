import type { ReactNode } from 'react';

export interface Column<Row> {
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  align?: 'left' | 'right';
  /** For a less important column: small screens leave it out. */
  hideOnSmallScreens?: boolean;
}

/** A table that scrolls sideways on small screens. The first column names the row. */
export function DataTable<Row>({ caption, columns, rows, rowKey }: { caption: string; columns: readonly Column<Row>[]; rows: readonly Row[]; rowKey: (row: Row) => string }) {
  const look = (column: Column<Row>) => `${column.align === 'right' ? 'text-right' : 'text-left'} ${column.hideOnSmallScreens ? 'hidden sm:table-cell' : ''}`.trim();
  return (
    // Focusable, so that the keyboard can scroll it.
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {columns.map((c) => <th key={c.key} scope="col" className={`px-3 py-2 text-xs font-semibold text-link ${look(c)}`}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-line/60 align-top last:border-0">
              {columns.map((c, i) =>
                i === 0
                  ? <th key={c.key} scope="row" className={`px-3 py-2.5 font-medium text-heading ${look(c)}`}>{c.cell(row)}</th>
                  : <td key={c.key} className={`px-3 py-2.5 ${look(c)}`}>{c.cell(row)}</td>,
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
