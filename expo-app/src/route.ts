import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

export const ROUTES = ['search', 'rx', 'saved', 'page'] as const;
export type Route = (typeof ROUTES)[number];

/** Android's Back button returns to the form from the page, then to Search, then leaves. */
export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>('search');
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route === 'search') return false;
      setRoute(route === 'page' ? 'rx' : 'search');
      return true;
    });
    return () => handler.remove();
  }, [route]);
  return [route, setRoute];
}
