import type { Drug } from '../../drugs/pack';
import { Button, IconButton } from '../../ui/Button';
import { drugTitle } from '../search/drugText';
import { togglePicked, useIsPicked } from './compared';

/** Picks a medicine to compare, or takes it out again. */
export function CompareButton({ drug, titled = false }: { drug: Drug; titled?: boolean }) {
  const picked = useIsPicked(drug);
  const props = { icon: 'compare', kind: picked ? 'added' : 'ghost', label: `${picked ? 'Comparing, take out' : 'Compare'}: ${drugTitle(drug)}`, onPress: () => togglePicked(drug) } as const;
  return titled ? <Button {...props} title={picked ? 'Comparing' : 'Compare'} size="large" /> : <IconButton {...props} size="small" />;
}
