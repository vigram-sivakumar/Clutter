import { Fragment, type HTMLAttributes, type ReactNode } from 'react';
import type { CollectionEntryAttributes } from '../entry/collectionEntryAttributes';
import { CollectionTableCell, type CollectionTableCellProps } from './cells/CollectionTableCell';
import { AppIcon } from '@shared/icon';
import { CollectionEntry } from '../entry/CollectionEntry';
import { selectionCaptureProps, withSelectionToggle, type CollectionItemSelection } from '../entry/CollectionSelectionCheckbox';
import { CollectionTable } from './CollectionTable';
import { CollectionTableRow } from './CollectionTableRow';
import { COLLECTION_CREATE_ID, collectionNavigationId } from '../../selection/collectionNavigation';
import {
  type CollectionTableColumn,
} from './collectionTableColumns';

/**
 * One cell's content, tagged with its variant. `header`, `text` and `media`
 * are the whole vocabulary of a collection table.
 */
export type CollectionTableCellValue = CollectionTableCellProps;

/** One row: its cells keyed by column id, and how the whole row behaves. */
export interface CollectionDataTableRow {
  readonly id: string;
  /** Keyed by column id. A column with no entry draws an empty cell, so the grid stays aligned. */
  readonly cells: Readonly<Record<string, CollectionTableCellValue>>;
  readonly isSelected?: boolean;
  /** Makes the row selectable (see `CollectionTableHeaderCellValue.selection`): the checkbox is drawn in the name cell, and a checked row is highlighted whole. */
  readonly selection?: CollectionItemSelection;
  /** Opens the row (click / Enter / Space). */
  readonly onClick?: () => void;
  /** Extra `data-*` / ARIA attributes for the row. */
  readonly props?: CollectionEntryAttributes;
}

export interface CollectionDataTableProps extends HTMLAttributes<HTMLDivElement> {
  /** The single source of both the header and every row's grid — and of which cell sits in which column. */
  readonly columns: readonly CollectionTableColumn[];
  readonly rows: readonly CollectionDataTableRow[];
  /** Optional caller-ordered groups. Headings are opaque presentation content; rows use the same renderer. */
  readonly groups?: readonly {
    readonly id: string;
    readonly header: ReactNode;
    readonly rows: readonly CollectionDataTableRow[];
  }[];
  /** A trailing "New …" row (`label` is its whole title); absent, none is drawn. */
  readonly newItem?: {
    readonly label: string;
    readonly onClick: () => void;
  };
}

const join = (...names: Array<string | undefined>) => names.filter(Boolean).join(' ') || undefined;

/**
 * A table from data: the header, a row per entry and the generic cell each
 * column's value calls for, with header and rows built from the same
 * `columns`. The caller supplies values only; this draws them. It knows
 * nothing about what a row is.
 */
export function CollectionDataTable({ columns, rows, groups, newItem, ...props }: CollectionDataTableProps) {
  const renderRow = (row: CollectionDataTableRow) => (
    <CollectionTableRow
      {...row.props}
      key={row.id}
      navigationId={collectionNavigationId(row.id)}
      className={row.selection?.active ? 'collection-table-row--selecting' : undefined}
      {...selectionCaptureProps(row.selection, row.onClick !== undefined)}
      data-selection-id={row.selection?.id}
      isSelected={row.isSelected || row.selection?.checked}
      onClick={withSelectionToggle(row.selection, row.onClick ? () => row.onClick?.() : undefined)}
    >
      {columns.map((column) => {
        const value = row.cells[column.id];
        return value ? (
          <CollectionTableCell
            key={column.id}
            {...(value.variant === 'header' && row.selection ? { ...value, selection: row.selection } : value)}
            className={join(column.cellClassName, value.className)}
          />
        ) : (
          <CollectionTableCell key={column.id} variant="text" className={column.cellClassName} />
        );
      })}
    </CollectionTableRow>
  );
  return (
    <CollectionTable
      {...props}
      columns={columns}
      footer={
        newItem && (
          <CollectionTableRow
            className="collection-table-row--new-item"
            navigationId={COLLECTION_CREATE_ID}
            onClick={newItem.onClick}
          >
            <CollectionEntry className="collection-entry--new" layout="cell" leading={<AppIcon icon="plus" />} title={newItem.label} />
          </CollectionTableRow>
        )
      }
    >
      {groups ? groups.map((group) => (
        <Fragment key={group.id}>
          <div className="collection-table__group-header">{group.header}</div>
          {group.rows.map(renderRow)}
        </Fragment>
      )) : rows.map(renderRow)}
    </CollectionTable>
  );
}
