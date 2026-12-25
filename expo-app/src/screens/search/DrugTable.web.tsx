import { Fragment, memo, type CSSProperties } from 'react';

import type { Drug } from '../../drugs/pack';
import { COLUMN_TITLES, SORTABLE } from '../../drugs/query';
import { Button } from '../../ui/Button';
import { highlightParts } from '../../ui/highlight';
import { Icon } from '../../ui/Icon';
import { radius, space, TOUCH, useColors, type Colors } from '../../ui/tokens';
import { showDetails, tapDetails } from '../details/details';
import { ClassBadge, ExpiryBadge, GamotBadge } from './DrugBadges';
import { DrugPrice } from './DrugPrice';
import { addLabel, detailsLabel, drugClass } from './drugText';
import { takeOff, useAdded } from './useAddDrug';
import type { DrugTableProps } from './DrugTable.types';

/** What a doctor chooses by stands out; maker, registration and expiry step back. */
const MAIN = new Set<string>(['generic', 'brand', 'strength']);
const SMALL = new Set<string>(['manufacturer', 'reg', 'expiry']);
const HIGHLIGHTED = new Set<string>(['generic', 'brand', 'strength', 'category', 'manufacturer']);

/** What a product costs is read beside what it is. */
const PRICE_AFTER = 'strength';

const cellStyle = (c: Colors): CSSProperties => ({ padding: space.s, textAlign: 'left', verticalAlign: 'top', borderBottom: `1px solid ${c.line}` });

export function DrugTable({ rows, query, sort, descending, onSort, onAdd }: DrugTableProps) {
  const c = useColors();
  const cell = cellStyle(c);
  return (
    // Focusable, so that the arrow keys can scroll it sideways.
    <div
      role="region"
      aria-label="Results table"
      tabIndex={0}
      style={{ overflowX: 'auto', border: `1px solid ${c.line}`, borderRadius: radius.card, background: c.surface }}
    >
      <table style={{ width: '100%', minWidth: 1380, borderCollapse: 'collapse', color: c.ink, font: '0.875rem/1.25rem system-ui, sans-serif' }}>
        <thead>
          <tr>
            {SORTABLE.map((column) => (
              <Fragment key={column}>
                <th
                  scope="col"
                  aria-sort={sort === column ? (descending ? 'descending' : 'ascending') : 'none'}
                  style={{ ...cell, padding: 0 }}
                >
                  <button
                    type="button"
                    onClick={() => onSort(column)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: space.xs, width: '100%', minHeight: TOUCH, padding: space.s,
                      border: 0, background: 'none', cursor: 'pointer', font: 'inherit', fontWeight: 600,
                      color: sort === column ? c.accent : c.inkMuted, textAlign: 'left', whiteSpace: 'nowrap',
                    }}
                  >
                    {COLUMN_TITLES[column]}
                    {sort === column && <Icon name={descending ? 'arrow-down' : 'arrow-up'} size={14} color={c.accent} />}
                  </button>
                </th>
                {column === PRICE_AFTER && (
                  <th scope="col" style={{ ...cell, color: c.inkMuted, fontWeight: 600, verticalAlign: 'middle' }}>
                    Price
                  </th>
                )}
              </Fragment>
            ))}
            <th scope="col" style={{ ...cell, color: c.inkMuted, fontWeight: 600 }}>
              Add
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((drug, index) => (
            <Row key={`${drug.reg} ${index}`} drug={drug} query={query} onAdd={onAdd} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Drawn once: the table grows as the reader scrolls. */
const Row = memo(function Row({ drug, query, onAdd }: Pick<DrugTableProps, 'query' | 'onAdd'> & { drug: Drug }) {
  const c = useColors();
  const cell = cellStyle(c);
  const added = useAdded(drug);
  const mark: CSSProperties = { color: c.info, backgroundColor: c.infoSoft };
  return (
    <tr style={{ cursor: 'pointer' }} onClick={(event) => !(event.target as Element).closest('button') && tapDetails(drug)}>
      {SORTABLE.map((column) => (
        <Fragment key={column}>
          <td style={{ ...cell, overflowWrap: 'break-word', maxWidth: 240, ...(MAIN.has(column) && { fontWeight: 600 }), ...(column === 'brand' && { color: c.accent, fontWeight: 500 }), ...(SMALL.has(column) && { color: c.inkMuted, fontSize: '0.75rem' }), ...(column === 'generic' && { minWidth: 200 }) }}>
            {column === 'classification' ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: space.xs }}>
                <ClassBadge classification={drug.classification} />
                <GamotBadge drug={drug} />
              </div>
            ) : HIGHLIGHTED.has(column) ? (
              highlightParts(column === 'category' ? drugClass(drug) : drug[column], query).map((part, i) =>
                part.match ? (
                  <mark key={i} style={mark}>
                    {part.text}
                  </mark>
                ) : (
                  part.text
                ),
              )
            ) : (
              drug[column]
            )}
            {column === 'expiry' && <ExpiryBadge drug={drug} />}
          </td>
          {column === PRICE_AFTER && (
            <td style={{ ...cell, minWidth: 110 }}>
              <DrugPrice drug={drug} />
            </td>
          )}
        </Fragment>
      ))}
      <td style={cell}>
        <div style={{ display: 'flex', gap: space.s }}>
          <Button title={added ? 'Added' : 'Add'} label={addLabel(drug, added)} kind={added ? 'added' : 'primary'} size="small" onPress={() => (added ? void takeOff(drug) : onAdd(drug))} />
          <Button title="Details" label={detailsLabel(drug)} kind="ghost" size="small" onPress={() => showDetails(drug)} />
        </div>
      </td>
    </tr>
  );
});
