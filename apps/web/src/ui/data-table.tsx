import type { ReactNode } from 'react';

export interface TableRow {
  key: string | number;
  className?: string | undefined;
  cells: readonly ReactNode[];
}

interface Props {
  /** Names the scrollable area around the table. */
  region: string;
  caption: ReactNode;
  columns: readonly string[];
  rows: readonly TableRow[];
  /** Whether the first cell of a row names the row. */
  rowHeader?: boolean;
}

/**
 * On narrow screens the stylesheet turns each row into a block. Browsers may then forget that this is a table,
 * so the roles are written out, and every cell carries its column name.
 */
export function DataTable({ region, caption, columns, rows, rowHeader = false }: Props) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={region}>
      <table role="table">
        <caption>{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th key={column} role="columnheader" scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => (
            <tr key={row.key} role="row" className={row.className}>
              {row.cells.map((cell, index) =>
                rowHeader && index === 0 ? (
                  <th key={columns[index]} role="rowheader" scope="row" data-label={columns[index]}>
                    {cell}
                  </th>
                ) : (
                  <td key={columns[index]} role="cell" data-label={columns[index]}>
                    <div>{cell}</div>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
