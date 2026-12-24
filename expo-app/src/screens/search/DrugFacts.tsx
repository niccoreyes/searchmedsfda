import type { Drug } from '../../drugs/pack';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { names } from './drugText';

/** What a doctor chooses by: generic name, brand and strength. */
export function MainFacts({ drug, query, large }: { drug: Drug; query: string; large?: boolean }) {
  const { name, brand } = names(drug);
  return (
    <>
      <Text variant={large ? 'title' : 'strong'} selectable>
        <Highlighted text={name} query={query} />
      </Text>
      {brand ? (
        <Text variant="strong" selectable>
          <Highlighted text={brand} query={query} />
        </Text>
      ) : null}
      {drug.strength || drug.form ? (
        <Text selectable>
          {drug.strength ? (
            <Text variant="strong" tone="accent">
              <Highlighted text={drug.strength} query={query} />
              {'  '}
            </Text>
          ) : null}
          {drug.form}
        </Text>
      ) : null}
    </>
  );
}

/** What is only looked up now and then: maker, registration and expiry. */
export const SmallFacts = ({ drug }: { drug: Drug }) => (
  <>
    {drug.manufacturer ? (
      <Text variant="small" tone="inkMuted" selectable>
        {drug.manufacturer}
      </Text>
    ) : null}
    <Text variant="caption" tone="inkMuted" selectable>
      {[`Reg. ${drug.reg}`, drug.expiry && `Exp. ${drug.expiry}`].filter(Boolean).join(' · ')}
    </Text>
  </>
);
