import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, View, type TextInputKeyPressEvent } from 'react-native';

import { drugClient } from '../../drugs/client';
import type { SearchResult } from '../../drugs/engine';
import { useDrugList } from '../../drugs/list';
import type { Drug } from '../../drugs/pack';
import { expiresSoon, type SearchOptions } from '../../drugs/query';
import { useForm } from '../../form';
import { Button } from '../../ui/Button';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { useReveal } from '../../ui/reveal';
import { TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed, TOUCH } from '../../ui/tokens';
import { drugClass, names } from '../search/drugText';
import { useSearchOptions } from '../search/options';
import { useAddDrug } from '../search/useAddDrug';
import { useNeeded } from './lead';
import { VoiceButton } from './VoiceButton';

/** The filters of the search, but every column and the order of the list, as today's quick add. */
const useQuickOptions = (): Partial<SearchOptions> => {
  const { onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice } = useSearchOptions();
  return { onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice, field: 'all', sort: null, page: 1, perPage: 10 };
};

/** Finds and adds a medicine without leaving the form. */
export function QuickAdd({ onCustom, button }: { onCustom: (name: string) => void; button: Ref<ComponentRef<typeof View>> }) {
  const styles = useStyles();
  const { info } = useDrugList();
  const options = useQuickOptions();
  const add = useAddDrug();
  const input = useRef<TextFieldRef>(null);
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ text: string; filters: string; result: SearchResult }>();
  const [active, setActive] = useState(-1);
  const some = useForm((rx) => rx.items.length > 0);
  const needed = useNeeded('quick-add', some || text !== '');
  const latest = useRef({ text, found, active });
  latest.current = { text, found, active };

  const ask = async (query: string) => {
    await drugClient.ready();
    return drugClient.search(query, options);
  };

  const filters = JSON.stringify(options);
  useEffect(() => {
    if (!text.trim()) return;
    ask(text).then(
      (result) => {
        const { text: typed, found: shown, active: at } = latest.current;
        if (typed !== text) return;
        if (at >= 0 && shown?.result.rows.length) {
          // A newer list must not put another medicine under the highlight.
          if (shown.text === text && shown.filters === filters) return;
          setActive(-1);
        }
        setFound({ text, filters, result });
      },
      (error) => console.warn('The search failed.', error),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, filters, info]);

  const open = text.trim() !== '' && found !== undefined;
  const rows = open ? found.result.rows : [];
  const all = useRef<ComponentRef<typeof View>>(null);
  useReveal(all, open);

  const change = (next: string) => {
    setText(next);
    setActive(-1);
  };
  const finish = () => {
    change('');
    input.current?.focus();
  };
  const choose = (drug: Drug) => {
    add(drug);
    finish();
  };
  /** Enter adds the highlighted match, else the first, else the words as typed. */
  const submit = async () => {
    const typed = text.trim();
    if (!typed) return;
    const chosen = found?.text === text ? found.result.rows[active] : undefined;
    finish();
    const drug = chosen ?? (await ask(typed)).rows[0];
    if (drug) add(drug);
    else onCustom(typed);
  };

  const key = (event: TextInputKeyPressEvent) => {
    const pressed = event.nativeEvent.key;
    if (pressed === 'Escape') change('');
    else if (pressed === 'ArrowDown' || pressed === 'ArrowUp') {
      const next = active + (pressed === 'ArrowDown' ? 1 : -1);
      setActive(next < -1 ? rows.length - 1 : next >= rows.length ? 0 : next);
    } else return;
    event.preventDefault();
  };

  return (
    <View ref={all} style={styles.all}>
      <View style={styles.bar}>
        <TextField
          ref={input}
          id="quick-add"
          label="Find by name"
          hideLabel
          placeholder="Add by name"
          box={styles.box}
          icon="plus"
          value={text}
          onChangeText={change}
          onClear={finish}
          onKeyPress={key}
          onSubmitEditing={submit}
          submitBehavior="submit"
          blurOnSubmit={false}
          enterKeyHint="done"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          {...(needed && { error: needed })}
          {...{
            role: 'combobox' as const,
            'aria-expanded': open,
            'aria-controls': 'quick-add-matches',
            ...(active >= 0 && { 'aria-activedescendant': `quick-add-option-${active}` }),
          }}
        />
        <VoiceButton />
        <Button
          ref={button}
          kind="ghost"
          size="large"
          title="Custom"
          label="Custom medicine, not in the list"
          icon="plus"
          onPress={() => {
            onCustom(text.trim());
            change('');
          }}
        />
      </View>
      {open && (
        <View id="quick-add-matches" style={styles.matches} role={'listbox' as 'list'} aria-label="Matches">
          {rows.map((drug, index) => {
            const { name, brand } = names(drug);
            return (
              <Pressable
                key={`${drug.reg} ${index}`}
                id={`quick-add-option-${index}`}
                role={'option' as 'button'}
                aria-selected={index === active}
                tabIndex={-1}
                onPress={() => choose(drug)}
                style={[styles.option, index === active && styles.active]}
              >
                <Text variant="strong">
                  <Highlighted text={name} query={text} />
                  {brand ? (
                    <Text variant="label" tone="accent">
                      {'  '}
                      <Highlighted text={brand} query={text} />
                    </Text>
                  ) : null}
                </Text>
                <Text variant="small" tone="inkMuted">
                  <Text variant="button">
                    {drug.strength}
                    {drug.strength && '  '}
                  </Text>
                  {[drug.form, drugClass(drug), expiresSoon(drug) && 'Expiring soon'].filter(Boolean).join(' · ')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {open && rows.length === 0 && (
        <Text variant="small" tone="inkMuted" role="status">
          {`No matches. Press Enter to add it as typed.${found.result.hidden ? ` ${found.result.hidden.toLocaleString()} hidden by the search filters.` : ''}`}
        </Text>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  all: { gap: space.s },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  box: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
  matches: { overflow: 'hidden', borderWidth: 1, borderColor: c.line, borderRadius: radius.card, backgroundColor: c.surface },
  option: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.m, paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  active: { backgroundColor: c.accentSoft },
}));
