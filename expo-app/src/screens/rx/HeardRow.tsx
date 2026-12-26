import { View } from 'react-native';

import { spokenName } from '../../drugs/synonyms';
import type { HeardMedicine, NameOption, Pick } from '../../voice/ear';
import type { SnomedCheck } from '../../voice/useHeard';
import { IconButton } from '../../ui/Button';
import { GroupLine } from '../../ui/FieldShell';
import { Icon } from '../../ui/Icon';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import { space, themed, useColors } from '../../ui/tokens';

interface HeardRowProps {
  medicine: HeardMedicine;
  check: SnomedCheck | undefined;
  /** The name in the FDA list that SNOMED CT gave for the one that was said. */
  alias: string | undefined;
  onPick: (choice: Pick) => void;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A brand says what is in it, unless that is a long list. */
const titleOf = ({ name, brand, ingredients }: NameOption) => capital(name) + (brand && ingredients.length && ingredients.length < 3 ? ` (${ingredients.join(' + ')})` : '');

/** One medicine that was heard: what will be added, how sure that is, and the question if there is one. */
export function HeardRow({ medicine, check, alias, onPick }: HeardRowProps) {
  const styles = useStyles();
  const { asks, options, heard, generic, brand, strength, form, quantity, sig } = medicine;
  const name = asks === 'name' ? capital(heard) : generic;
  const directions = [sig, quantity && `Quantity ${quantity}`].filter(Boolean).join(' · ');
  return (
    <GroupLine role="listitem" aria-label={name} style={styles.row}>
      <View style={styles.head}>
        <View style={styles.text}>
          <Text variant="strong">{name}</Text>
          {brand && asks !== 'name' ? (
            <Text variant="label" tone="accent">
              {brand}
            </Text>
          ) : null}
          {strength || form ? (
            <Text variant="small" tone="inkMuted">
              <Text variant="button">{strength}</Text>
              {strength && form ? '  ' : ''}
              {form}
            </Text>
          ) : null}
          {directions ? <Text variant="small">{directions}</Text> : null}
          {asks !== 'name' && <Checked check={check} heard={alias || spokenName(heard.toLowerCase()) !== heard.toLowerCase() ? `“${heard}” is the same medicine` : medicine.inexact ? `heard “${heard}”` : undefined} />}
        </View>
        <IconButton plain kind="ghost" size="small" icon="close" label={`Leave out ${name}`} onPress={() => onPick({ removed: true })} />
      </View>
      {asks === 'name' && (
        <Question text={options.length > 1 ? 'These sound alike. Which one?' : options.length ? 'Did you mean this?' : 'Not in the FDA list.'}>
          {options.map((option) => (
            <SuggestionChip key={option.name} title={titleOf(option)} onPress={() => onPick({ name: option.name })} />
          ))}
          {medicine.inexact && <SuggestionChip title={`Keep “${heard}”`} onPress={() => onPick({ name: heard })} />}
        </Question>
      )}
      {asks === 'strength' && (
        <Question text={strengthQuestion(medicine)}>
          {medicine.strengths.map((option) => (
            <SuggestionChip key={option} title={option} onPress={() => onPick({ strength: option })} />
          ))}
          <SuggestionChip title={strength && medicine.strengthIs === 'unlisted' ? `Keep ${strength}` : 'Leave blank'} onPress={() => onPick({ strength: medicine.strengthIs === 'unlisted' ? strength : '' })} />
        </Question>
      )}
      {!asks && !form && medicine.forms.length > 0 && (
        <View style={styles.answers}>
          {medicine.forms.map((option) => (
            <SuggestionChip key={option} title={option} onPress={() => onPick({ form: option })} />
          ))}
        </View>
      )}
    </GroupLine>
  );
}

function strengthQuestion({ strengthIs, strength }: HeardMedicine) {
  if (strengthIs === 'missing') return 'What strength?';
  if (strengthIs === 'unlisted') return `${strength} is not registered for this medicine. Which strength?`;
  if (strengthIs === 'rare') return `${strength} is unusual for this medicine. Which strength?`;
  return 'Which strength did you say?';
}

/** A doubt about one line, with its answers. */
export function Question({ text, children }: { text: string; children: React.ReactNode }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View style={styles.question}>
      <View style={styles.asked}>
        <Icon name="alert" size={16} color={c.warning} />
        <Text variant="label" tone="warning" style={{ flexShrink: 1 }}>
          {text}
        </Text>
      </View>
      <View style={styles.answers}>{children}</View>
    </View>
  );
}

function Checked({ check, heard }: { check: SnomedCheck | undefined; heard: string | undefined }) {
  const styles = useStyles();
  const c = useColors();
  const all = check?.state === 'checked' && !check.missing.length;
  const text =
    check?.state === 'waiting' ? 'Checking with SNOMED CT…'
    : check?.state === 'offline' ? 'In the FDA list. SNOMED CT could not be reached'
    : check?.state === 'off' ? 'In the FDA list'
    : check?.state !== 'checked' ? 'As you said it. Not in the FDA list'
    : all ? 'In SNOMED CT'
    : `In the FDA list. SNOMED CT has no entry for ${check.missing.join(', ')}`;
  return (
    <View style={styles.checked}>
      {all && <Icon name="shield" size={14} color={c.accent} />}
      <Text variant="meta" tone="inkFaint" style={{ flexShrink: 1 }}>
        <Text variant="meta" tone={all ? 'accent' : 'inkFaint'}>
          {text}
        </Text>
        {heard && ` · ${heard}`}
      </Text>
    </View>
  );
}

const useStyles = themed(() => ({
  row: { gap: space.s, paddingVertical: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  text: { flex: 1, minWidth: 0, gap: 1 },
  question: { gap: space.s, paddingBottom: space.xs },
  asked: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  checked: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
}));
