import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance, View } from 'react-native';

import { useTappedAgain } from '../../again';
import { form } from '../../form';
import { observable } from '../../observable';
import type { Doc } from '../../route.types';
import { whenKeyboardIsUp } from '../../ui/keyboard';
import { space } from '../../ui/tokens';
import { target, useArrival } from './lead';

interface Place {
  /** The form it was in. Another patient starts at the top. */
  id: string;
  offset: number;
  /** Something came from the list since the form was last seen. */
  added: boolean;
}
/** The form on the screen. */
let shown: RefObject<ScrollViewInstance | null> | undefined;
/** A medicine that waits for its quantity, added from the list. */
export const toWrite = observable<string | undefined>(undefined);

/** Moves a part of the form to just under the header, so that the keyboard leaves it in view. */
export function bringUp(part: ComponentRef<typeof View> | null) {
  const form = shown?.current;
  const inside = form?.getInnerViewRef();
  if (part && inside) part.measureLayout(inside as unknown as ComponentRef<typeof View>, (_x, y) => form!.scrollTo({ y: Math.max(0, y - space.s), animated: false }));
}

/** What the suggestions of a medicine may still grow by. */
const GROWS = 96;
/** The same, once the keyboard is up, and only for a part that the keyboard or the buttons would cover. */
export function bringUpIfCovered(part: () => ComponentRef<typeof View> | null) {
  whenKeyboardIsUp((keyboardTop) => {
    const [one, whole] = [part(), shown?.current?.getNativeScrollRef()];
    if (!one || !whole) return;
    whole.measureInWindow((_x, top, _width, height) =>
      one.measureInWindow((_x, y, _width, tall) => {
        if (y < top || y + tall + GROWS > Math.min(top + height, keyboardTop)) bringUp(one);
      }),
    );
  });
}

const places: Partial<Record<Doc, Place>> = {};

export const noteAdded = (doc: Doc) => {
  const { id } = form.get();
  places[doc] = { offset: 0, ...(places[doc]?.id === id && places[doc]), id, added: true };
};
/** The form opens at this medicine. */
export const writeNext = (key: string) => {
  delete places.rx;
  toWrite.set(key);
};
export const forgetPlaces = () => {
  delete places.rx;
  delete places.labs;
};

/**
 * A form that is not beside its list is taken off the screen while the list shows. It comes back where it
 * was left, or at its items when some were added meanwhile.
 */
export function usePlace(doc: Doc, alone: boolean) {
  const scroll = useRef<ScrollViewInstance>(null);
  const start = useRef(alone && !target.get() && places[doc]?.id === form.get().id ? places[doc] : undefined);
  useArrival();
  const offset = useRef(0);
  const height = useRef(0);
  useEffect(() => {
    shown = scroll;
    return () => {
      if (shown === scroll) shown = undefined;
    };
  }, []);
  useEffect(
    () => () => {
      places[doc] = { id: form.get().id, offset: offset.current, added: false };
    },
    [doc],
  );
  useTappedAgain(() => scroll.current?.scrollTo({ y: 0 }));
  const to = (y: number) => {
    start.current = undefined;
    scroll.current?.scrollTo({ y, animated: false });
  };
  return {
    scroll: {
      ref: scroll,
      scrollEventThrottle: 100,
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => (offset.current = nativeEvent.contentOffset.y),
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => (height.current = nativeEvent.layout.height),
      onContentSizeChange: (_: number, content: number) => {
        const place = start.current;
        if (place && !place.added && content >= place.offset + height.current) to(place.offset);
      },
    },
    /** For the view around the items. */
    items: {
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        if (start.current?.added) to(Math.max(0, nativeEvent.layout.y - space.m));
      },
    },
  };
}
