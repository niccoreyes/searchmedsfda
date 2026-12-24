import { useEffect, useRef, useState } from 'react';
import { Pressable, View, type TextInputKeyPressEvent } from 'react-native';

import { drugClient } from '../../drugs/client';
import type { SearchResult } from '../../drugs/engine';
import { useDrugList } from '../../drugs/list';
import type { Drug } from '../../drugs/pack';
import { expiryStatus, type SearchOptions } from '../../drugs/query';
import { form } from '../../form';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { Highlighted } from '../../ui/Highlighted';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed, TOUCH } from '../../ui/tokens';
import { names } from '../search/drugText';
import { useSearchOptions } from '../search/options';
import { useAddDrug } from '../search/useAddDrug';

/** The filters of the search, but every column and the order of the list, as today's quick add. */
const useQuickOptions = (): Partial<SearchOptions> => {
  const { onlyRx, onlyOtc, onlyGeneric, showVet, showSupplement, showDevice } = useSearchOptions();
  return { onlyRx, onlyOtc, onlyGeneric, showVet, showSupplement, showDevice, field: 'all', sort: null, page: 1, perPage: 10 };
};

/** A medicine that is not in the list, under the name as typed. */
function addCustom(name: string) {
  form.addCustom(name);
  showSnackbar({ text: name ? `Added ${name} as typed.` : 'Added a blank medicine.', tone: 'success' });
}

/** Finds and adds a medicine without leaving the form. */
export function QuickAddSection() {
  const styles = useStyles();
  const { info } = useDrugList();
  const options = useQuickOptions();
  const add = useAddDrug();
  const input = useRef<TextFieldRef>(null);
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ text: string; result: SearchResult }>();
  const [active, setActive] = useState(-1);
  const latest = useRef(text);
  latest.current = text;

  const ask = async (query: string) => {
    await drugClient.ready();
    return drugClient.search(query, options);
  };

  const filters = JSON.stringify(options);
  useEffect(() => {
    if (!text.trim()) return;
    ask(text).then(
      (result) => {
        if (latest.current === text) setFound({ text, result });
      },
      (error) => console.warn('The search failed.', error),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, filters, info]);

  const open = text.trim() !== '' && found !== undefined;
  const rows = open ? found.result.rows : [];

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
    else addCustom(typed);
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
    <Section title="Add a medicine">
      <View style={styles.bar}>
        <TextField
          ref={input}
          id="quick-add"
          label="Find by name"
          hideLabel
          placeholder="Generic or brand"
          box={styles.box}
          icon="search"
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
          {...{
            role: 'combobox' as const,
            'aria-expanded': open,
            'aria-controls': 'quick-add-matches',
            ...(active >= 0 && { 'aria-activedescendant': `quick-add-option-${active}` }),
          }}
        />
        <Button
          title="Custom"
          label="Custom medicine, not in the list"
          icon="plus"
          onPress={() => {
            addCustom(text.trim());
            change('');
          }}
        />
      </View>
      {open && (
        <View id="quick-add-matches" role={'listbox' as 'list'} aria-label="Matches">
          {rows.map((drug, index) => {
            const { name, brand } = names(drug);
            const status = expiryStatus(drug);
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
                    <Text>
                      {'  '}
                      <Highlighted text={brand} query={text} />
                    </Text>
                  ) : null}
                </Text>
                <Text variant="small" tone="inkMuted">
                  <Text variant="label" tone="accent">
                    {drug.strength}
                    {drug.strength && '  '}
                  </Text>
                  {[drug.form, status && (status === 'expired' ? 'Expired' : 'Expiring soon')].filter(Boolean).join(' · ')}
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
    </Section>
  );
}

const useStyles = themed((c) => ({
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: space.s },
  box: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
  option: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: radius.control, borderBottomWidth: 1, borderColor: c.line },
  active: { backgroundColor: c.accentSoft },
}));
