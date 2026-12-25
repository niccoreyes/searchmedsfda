import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { parentOf, type Route } from './route.types';

/** Android's Back button goes up one screen at a time, then leaves the app. */
export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>('search');
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      const parent = parentOf(route);
      if (parent) setRoute(parent);
      return parent !== undefined;
    });
    return () => handler.remove();
  }, [route]);
  return [route, setRoute];
}
