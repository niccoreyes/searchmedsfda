import { useEffect, useRef } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';

import { useTappedAgain } from '../../again';
import { form } from '../../form';
import type { Doc } from '../../route.types';
import { space } from '../../ui/tokens';
import { target, useArrival } from './lead';

interface Place {
  /** The form it was in. Another patient starts at the top. */
  id: string;
  offset: number;
  /** Something came from the list since the form was last seen. */
  added: boolean;
}
const places: Partial<Record<Doc, Place>> = {};

export const noteAdded = (doc: Doc) => {
  const { id } = form.get();
  places[doc] = { offset: 0, ...(places[doc]?.id === id && places[doc]), id, added: true };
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
