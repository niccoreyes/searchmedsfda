import type { PageKind } from '../../prescription';

/** Connecting to a health record works in browsers only: phones have no address a record system could open. */
export const RecordHost = () => null;
export const RecordBar = () => null;
export const SendButton = (_: { kind: PageKind }) => null;
export const RecordSection = () => null;
