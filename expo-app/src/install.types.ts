/** How this browser can put the app on the home screen: by a button, or by these steps. */
export type Install = { prompt: () => void } | { steps: string[] };
