import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, Pressable, View, type TextInputKeyPressEvent } from 'react-native';

import { useForm } from '../../form';
import { askLoinc, askTyped, type Catalogue, type LabTest } from '../../labs/catalogue';
import { ask } from '../../labs/prefs';
import { namedPackage, namedTest, readLines, searchLabs, splitLines, type ReadLine } from '../../labs/search';
import { Icon } from '../../ui/Icon';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { useReveal } from '../../ui/reveal';
import { REAL_KEYBOARD, TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { useNeeded } from '../rx/lead';
import { itemsField } from '../rx/FormField';
import { addLabs, addList, addPackage } from './addLabs';

interface Match {
  key: string;
  title: string;
  detail: string;
  add: () => void;
  /** Takes the doctor's words instead of a test of the list. */
  typed?: boolean;
}

const SHOWN = 8;
/** The key of the match that the words name exactly, if there is one. */
function keyOfExact(catalogue: Catalogue, text: string): string | undefined {
  const pack = namedPackage(catalogue, text);
  return namedTest(catalogue, text)?.id ?? (pack && `package ${pack.id}`);
}

/** Finds a test by the words doctors use, and also takes a whole list, typed with commas or pasted. */
export function AddTest({ catalogue }: { catalogue: Catalogue | undefined }) {
  const styles = useStyles();
  const input = useRef<TextFieldRef>(null);
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  /** Enter was pressed although the words name no single test. */
  const [asking, setAsking] = useState(false);
  const c = useColors();
  const list = useMemo((): ReadLine[] => (catalogue ? readLines(catalogue, text) : splitLines(text).map((name) => ({ asked: [askTyped(name)] }))), [catalogue, text]);
  const several = list.length > 1;
  const exact = catalogue && !several ? keyOfExact(catalogue, text) : undefined;
  const some = useForm((rx) => rx.tests.length > 0);
  const needed = useNeeded('add-test', some || text !== '');

  const matches = useMemo((): Match[] => {
    const words = text.trim();
    if (!words) return [];
    if (several) return [{ key: 'list', title: `Add these ${list.flatMap(({ asked }) => asked).length} tests`, detail: '', typed: true, add: () => addList(list) }];
    const asTyped = { key: 'typed', title: `Add “${words}” as typed`, detail: '', typed: true, add: () => (list[0]?.asked[0]?.optional ? addList(list) : addLabs([askTyped(words)])) };
    if (!catalogue) return [asTyped];
    const found = searchLabs(catalogue, text, SHOWN);
    const tests = found.tests.slice(0, SHOWN);
    const row = (test: LabTest) => ({ key: test.id, title: test.name, detail: [test.short === test.name ? '' : test.short, ...test.aliases].filter(Boolean).slice(0, 4).join(', '), add: () => addLabs([ask(test)]) });
    return [
      ...tests.filter((test) => test.common).map(row),
      ...found.packages.slice(0, 2).map((pack) => ({ key: `package ${pack.id}`, title: pack.name, detail: `Hi-Precision package, ${pack.tests.length + pack.imaging.length} tests`, add: () => addPackage(pack) })),
      ...tests.filter((test) => !test.common).map(row),
      ...found.others.slice(0, Math.max(2, SHOWN - found.tests.length)).map((code) => ({ key: code.code, title: code.name, detail: `LOINC ${code.code}`, add: () => addLabs([askLoinc(code)]) })),
      ...(exact ? [] : [asTyped]),
    ];
  }, [catalogue, text, several, list, exact]);
  const open = matches.length > 0;
  const all = useRef<ComponentRef<typeof View>>(null);
  useReveal(all, open);

  const change = (next: string) => {
    setText(next);
    setActive(-1);
    setAsking(false);
  };
  const finish = () => {
    change('');
    input.current?.focus();
  };
  const choose = (match: Match) => {
    match.add();
    finish();
  };
  /** Enter adds the marked match, the one that is named exactly, or the only row there is. It never picks between tests. */
  const submit = () => {
    const match = matches[active] ?? matches.find(({ key }) => key === exact) ?? (matches[0]?.typed ? matches[0] : undefined);
    if (match) return choose(match);
    if (!matches.length) return;
    setAsking(true);
    // On phones the keyboard lies over the matches.
    if (!REAL_KEYBOARD) Keyboard.dismiss();
  };
  const key = (event: TextInputKeyPressEvent) => {
    const { key: pressed, shiftKey, isComposing } = event.nativeEvent as unknown as KeyboardEvent;
    if (pressed === 'Escape') change('');
    // Phones call `onSubmitEditing`; in browsers a field that can grow takes Enter for a new line.
    else if (pressed === 'Enter' && Platform.OS === 'web' && !shiftKey && !isComposing) submit();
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

  // Pasted lines are a list that needs no other key.
  const pasteList = (pasted: string) => {
    if (!catalogue) return change(pasted);
    addList(readLines(catalogue, pasted));
    finish();
  };
  const paste = useRef(pasteList);
  paste.current = pasteList;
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
          multiline
          numberOfLines={several ? 3 : 1}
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
      {asking && (
        <Text variant="label" tone="accent" role="status">
          Tap the one you want
        </Text>
      )}
      {open && (
        <View id="add-test-matches" style={styles.matches} role={'listbox' as 'list'} aria-label="Matches">
          {matches.map((match, index) => (
            <Pressable
              key={match.key}
              id={`add-test-option-${index}`}
              role={'option' as 'button'}
              aria-selected={index === active}
              tabIndex={-1}
              onPress={() => choose(match)}
              style={[styles.option, match.typed && styles.typed, index === active && styles.active]}
            >
              {match.typed && <Icon name="plus" size={18} color={c.accent} />}
              {match.typed ? (
                <Text variant="button" tone="accent" style={{ flexShrink: 1 }}>
                  {match.title}
                </Text>
              ) : (
                <Text variant="strong">
                  <Highlighted text={match.title} query={text} />
                </Text>
              )}
              {match.detail ? (
                <Text variant="small" tone="inkMuted">
                  <Highlighted text={match.detail} query={text} />
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  box: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  matches: { overflow: 'hidden', borderWidth: 1, borderColor: c.line, borderRadius: radius.card, backgroundColor: c.surface },
  option: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.m, paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  typed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: space.s },
  active: { backgroundColor: c.accentSoft },
}));
