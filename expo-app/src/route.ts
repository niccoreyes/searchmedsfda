import { useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';

import { docOf, parentOf, type Doc, type Navigator, type Route } from './route.types';

/** Only browsers move pages by themselves. */
export const movedByBrowser = () => false;

/** Android's Back button goes up one screen at a time, then leaves the app. */
export function useRoute(): Navigator {
  const [route, setRoute] = useState<Route>('search');
  const form = useRef<Doc>('rx');
  form.current = docOf(route) ?? form.current;
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      const parent = parentOf(route, form.current);
      if (parent) setRoute(parent);
      return parent !== undefined;
    });
    return () => handler.remove();
  }, [route]);
  return { route, go: setRoute, turn: setRoute, swap: setRoute };
}
