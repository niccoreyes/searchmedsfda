import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, View, type TextInputKeyPressEvent } from 'react-native';

import { drugClient } from '../../drugs/client';
import type { SearchResult } from '../../drugs/engine';
import { useDrugList } from '../../drugs/list';
import type { Drug } from '../../drugs/pack';
import { expiresSoon, type SearchOptions } from '../../drugs/query';
import { form, useForm } from '../../form';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { useReveal } from '../../ui/reveal';
import { Icon } from '../../ui/Icon';
import { REAL_KEYBOARD, TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { DidYouMean } from '../search/DidYouMean';
import { drugClass, names } from '../search/drugText';
import { useSearchOptions } from '../search/options';
import { useAddDrug } from '../search/useAddDrug';
import { useNeeded } from './lead';
import { itemsField } from './FormField';
import { bringUp } from './place';
import { VoiceButton } from './VoiceButton';

/** The filters of the search, but every column and always the best match first. */
const useQuickOptions = (): Partial<SearchOptions> => {
  const { onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice } = useSearchOptions();
  return { onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice, field: 'all', sort: 'best', page: 1, perPage: 10 };
};

interface QuickAddProps {
  text: string;
  onText: (text: string) => void;
  /** Adds the words as they are, and returns the new medicine. */
  addTyped: (name: string) => string;
  /** Goes on to the medicine that was added. With a real keyboard the cursor stays here for the next one. */
  onAdded: (key: string) => void;
}

/** Finds and adds a medicine without leaving the form. */
export function QuickAdd({ text, onText, addTyped, onAdded }: QuickAddProps) {
  const styles = useStyles();
  const c = useColors();
  const { info } = useDrugList();
  const options = useQuickOptions();
  const add = useAddDrug();
  const input = useRef<TextFieldRef>(null);
  const [found, setFound] = useState<{ text: string; filters: string; result: SearchResult }>();
  const [active, setActive] = useState(-1);
  const some = useForm((rx) => rx.items.length > 0);
  const needed = useNeeded('quick-add', some || text !== '');
  /** The words that the keyboard key could not decide on. */
  const [undecided, setUndecided] = useState('');
  const latest = useRef({ text, found, active });
  latest.current = { text, found, active };
  useEffect(() => {
    itemsField(input.current);
    return () => itemsField(null);
  }, []);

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
  const typed = text.trim();
  const all = useRef<ComponentRef<typeof View>>(null);
  useReveal(all, open);
  useEffect(() => {
    if (open && !REAL_KEYBOARD) bringUp(all.current);
  }, [open]);

  const change = (next: string) => {
    // At once, so that a second press of the key does not add the same medicine again.
    latest.current.text = next;
    onText(next);
    // The next medicine must not start under the matches of the last one.
    if (!next.trim()) setFound(undefined);
    setActive(-1);
    setUndecided('');
  };
  const finish = () => {
    change('');
    input.current?.focus();
  };
  const goOn = (key: string | undefined) => {
    if (REAL_KEYBOARD || !key) return finish();
    change('');
    onAdded(key);
  };
  const choose = (drug: Drug) => {
    const before = form.get().items.length;
    add(drug);
    goOn(form.get().items[before]?.key);
  };
  const chooseTyped = () => goOn(addTyped(typed));
  /** Enter adds the marked row, or the one product that has the typed name and strength. It never picks between products. */
  const submit = async () => {
    if (!typed) return;
    if (open && active === rows.length) return chooseTyped();
    const current = found?.text === text && found.filters === filters ? found.result : await ask(text);
    if (latest.current.text !== text) return;
    const drug = rows[active] ?? current.exact;
    if (drug) return choose(drug);
    setUndecided(text);
    if (!REAL_KEYBOARD) input.current?.blur();
  };

  const key = (event: TextInputKeyPressEvent) => {
    const pressed = event.nativeEvent.key;
    if (pressed === 'Escape') change('');
    else if (pressed === 'ArrowDown' || pressed === 'ArrowUp') {
      const next = active + (pressed === 'ArrowDown' ? 1 : -1);
      // The last row adds the words as typed.
      setActive(!open ? -1 : next < -1 ? rows.length : next > rows.length ? 0 : next);
    } else return;
    event.preventDefault();
  };

  return (
    <View ref={all} style={styles.all}>
      <TextField
        ref={input}
        id="quick-add"
        label="Find by name"
        hideLabel
        placeholder="Add by name"
        icon="plus"
        value={text}
        onChangeText={change}
        onClear={finish}
        end={<VoiceButton />}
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
      {open && rows.length === 0 && (
        <Text variant="small" tone="inkMuted" role="status">
          {`No matches.${found.result.hidden ? ` ${found.result.hidden.toLocaleString()} hidden by the search filters.` : ''}`}
        </Text>
      )}
      {open && found.result.near && <DidYouMean near={found.result.near} onSearch={change} />}
      {open && undecided === text && (
        <Text variant="small" role="status">
          {rows.length === 0 ? 'Nothing was added.' : REAL_KEYBOARD ? 'Choose the one you want, with the arrow keys or a click' : 'Tap the one you want'}
        </Text>
      )}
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
          <Pressable
            id={`quick-add-option-${rows.length}`}
            role={'option' as 'button'}
            aria-selected={active === rows.length}
            tabIndex={-1}
            onPress={chooseTyped}
            style={[styles.option, styles.typed, active === rows.length && styles.active]}
          >
            <Icon name="plus" size={18} color={c.accent} />
            <Text variant="button" tone="accent" style={{ flexShrink: 1 }}>{`Add “${typed}” as typed`}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  all: { gap: space.s },
  matches: { overflow: 'hidden', borderWidth: 1, borderColor: c.line, borderRadius: radius.card, backgroundColor: c.surface },
  option: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.m, paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  typed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: space.s, borderBottomWidth: 0 },
  active: { backgroundColor: c.accentSoft },
}));
