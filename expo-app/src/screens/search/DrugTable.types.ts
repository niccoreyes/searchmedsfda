import type { Drug } from '../../drugs/pack';
import type { SearchOptions } from '../../drugs/query';

export interface DrugTableProps {
  rows: Drug[];
  query: string;
  sort: SearchOptions['sort'];
  descending: boolean;
  onSort: (column: NonNullable<SearchOptions['sort']>) => void;
  onAdd: (drug: Drug) => void;
}
