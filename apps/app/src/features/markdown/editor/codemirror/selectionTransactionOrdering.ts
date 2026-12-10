import { Transaction } from '@codemirror/state';

/** Post-update selection restoration belongs to the latest transaction
 * that can change document, selection, configuration or explicit intent.
 * Annotation-only bookkeeping may follow it in the same ViewUpdate.
 * Unknown effects are conservatively treated as ownership boundaries. */
export function isPassiveSelectionTransaction(tr: Transaction): boolean {
  return !tr.docChanged && tr.selection === undefined && tr.effects.length === 0 &&
    tr.annotation(Transaction.userEvent) === undefined;
}

export function lastSelectionOwnerTransaction(transactions: readonly Transaction[]): Transaction | undefined {
  for (let i = transactions.length - 1; i >= 0; i--) {
    const tr = transactions[i]!;
    if (!isPassiveSelectionTransaction(tr)) return tr;
  }
  return undefined;
}
