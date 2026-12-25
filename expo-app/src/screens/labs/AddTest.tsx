import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, View, type TextInputKeyPressEvent } from 'react-native';

import { useForm } from '../../form';
import { askLoinc, askTyped, type Catalogue } from '../../labs/catalogue';
import { ask } from '../../labs/prefs';
import { readList, searchLabs, splitLines } from '../../labs/search';
import type { RequestedTest } from '../../prescription';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { useReveal } from '../../ui/reveal';
import { TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed, TOUCH } from '../../ui/tokens';
import { useNeeded } from '../rx/lead';
import { itemsField } from '../rx/FormField';
import { addLabs, addPackage } from './addLabs';

interface Match {
  key: string;
  title: string;
  detail: string;
  add: () => void;
}

const SHOWN = 8;

/** Finds a test by the words doctors use, and also takes a whole list, typed with commas or pasted. */
export function AddTest({ catalogue }: { catalogue: Catalogue | undefined }) {
  const styles = useStyles();
  const input = useRef<TextFieldRef>(null);
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const several = splitLines(text).length > 1;
  const some = useForm((rx) => rx.tests.length > 0);
  const needed = useNeeded('add-test', some || text !== '');

  const matches = useMemo((): Match[] => {
    if (!catalogue || !text.trim() || several) return [];
    const found = searchLabs(catalogue, text, SHOWN);
    return [
      ...found.tests.slice(0, SHOWN).map((test) => ({ key: test.id, title: test.name, detail: [test.short === test.name ? '' : test.short, ...test.aliases].filter(Boolean).slice(0, 4).join(', '), add: () => addLabs([ask(test)]) })),
      ...found.packages.slice(0, 2).map((pack) => ({ key: `package ${pack.id}`, title: pack.name, detail: `Hi-Precision package, ${pack.tests.length + pack.imaging.length} tests`, add: () => addPackage(pack) })),
      ...found.others.slice(0, Math.max(2, SHOWN - found.tests.length)).map((code) => ({ key: code.code, title: code.name, detail: `LOINC ${code.code}`, add: () => addLabs([askLoinc(code)]) })),
    ];
  }, [catalogue, text, several]);
  const open = matches.length > 0;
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
  const addList = (list: string) => {
    const asked: Omit<RequestedTest, 'key'>[] = catalogue ? readList(catalogue, list) : splitLines(list).map((name) => askTyped(name));
    if (asked.length) addLabs(asked);
    finish();
  };
  /** Enter adds the marked match, else the first, else the words as typed. */
  const submit = () => {
    if (!text.trim()) return;
    const match = matches[Math.max(active, 0)];
    if (several || !match) return addList(text);
    match.add();
    finish();
  };
  const key = (event: TextInputKeyPressEvent) => {
    const pressed = event.nativeEvent.key;
    if (pressed === 'Escape') change('');
    else if (pressed === 'ArrowDown' || pressed === 'ArrowUp') {
      const next = active + (pressed === 'ArrowDown' ? 1 : -1);
      setActive(next < -1 ? matches.length - 1 : next >= matches.length ? 0 : next);
    } else return;
    event.preventDefault();
  };

  useEffect(() => {
    itemsField(input.current);
    return () => itemsField(null);
  }, []);

  // A field of one line would join pasted lines into one word.
  const paste = useRef(addList);
  paste.current = addList;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const field = input.current as unknown as HTMLInputElement;
    const onPaste = (event: ClipboardEvent) => {
      const pasted = event.clipboardData?.getData('text/plain') ?? '';
      if (!pasted.trim().includes('\n')) return;
      event.preventDefault();
      paste.current(pasted);
    };
    field.addEventListener('paste', onPaste);
    return () => field.removeEventListener('paste', onPaste);
  }, []);

  return (
    <View ref={all} style={{ gap: space.s }}>
      <View style={styles.bar}>
        <TextField
          ref={input}
          id="add-test"
          label="Add a test"
          hideLabel
          placeholder="Add: CBC, FBS, lipid profile"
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
            'aria-controls': 'add-test-matches',
            ...(active >= 0 && { 'aria-activedescendant': `add-test-option-${active}` }),
          }}
        />
      </View>
      {open && (
        <View id="add-test-matches" style={styles.matches} role={'listbox' as 'list'} aria-label="Matches">
          {matches.map((match, index) => (
            <Pressable
              key={match.key}
              id={`add-test-option-${index}`}
              role={'option' as 'button'}
              aria-selected={index === active}
              tabIndex={-1}
              onPress={() => {
                match.add();
                finish();
              }}
              style={[styles.option, index === active && styles.active]}
            >
              <Text variant="strong">
                <Highlighted text={match.title} query={text} />
              </Text>
              {match.detail ? (
                <Text variant="small" tone="inkMuted">
                  <Highlighted text={match.detail} query={text} />
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
      {text.trim() && !open ? (
        <Text variant="small" tone="inkMuted" role="status">
          {several ? `Press Enter to add these ${splitLines(text).length} tests.` : 'No matches. Press Enter to add it as typed.'}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = themed((c) => ({
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  box: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  matches: { overflow: 'hidden', borderWidth: 1, borderColor: c.line, borderRadius: radius.card, backgroundColor: c.surface },
  option: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.m, paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  active: { backgroundColor: c.accentSoft },
}));
