import type { Drug } from '../../drugs/pack';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { drugClass, names } from './drugText';

/** What a doctor chooses by. The brand has the one colour here, so it is never taken for the generic name. */
export function MainFacts({ drug, query }: { drug: Drug; query: string }) {
  const { name, brand } = names(drug);
  const kind = drugClass(drug);
  return (
    <>
      <Text variant="strong" selectable>
        <Highlighted text={name} query={query} />
      </Text>
      {brand ? (
        <Text variant="label" tone="accent" selectable>
          <Highlighted text={brand} query={query} />
        </Text>
      ) : null}
      {drug.strength || drug.form ? (
        <Text variant="small" tone="inkMuted" selectable>
          {drug.strength ? (
            <Text variant="button">
              <Highlighted text={drug.strength} query={query} />
              {'  '}
            </Text>
          ) : null}
          {drug.form}
        </Text>
      ) : null}
      {kind ? (
        <Text variant="meta" tone="inkMuted" selectable>
          <Highlighted text={kind} query={query} />
        </Text>
      ) : null}
    </>
  );
}

/** What is only looked up now and then: maker, registration and expiry. */
export const SmallFacts = ({ drug }: { drug: Drug }) => (
  <Text variant="meta" tone="inkFaint" selectable>
    {drug.manufacturer ? <Text variant="meta" tone="inkMuted">{`${drug.manufacturer}\n`}</Text> : null}
    {[`Reg. ${drug.reg}`, drug.expiry && `Exp. ${drug.expiry}`].filter(Boolean).join(' · ')}
  </Text>
);
