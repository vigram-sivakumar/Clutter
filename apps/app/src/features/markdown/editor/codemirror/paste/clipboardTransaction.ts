// Clipboard callers use the same root host-admission contract as editor mutations.
export { dispatchEditorTransaction as dispatchClipboardTransaction } from '../editorTransactionAdmission';
