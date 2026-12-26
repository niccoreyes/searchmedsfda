/** Phones: tells `store/keeping.ts` that somebody is using the app. Browsers listen for themselves. */
let listener = () => {};
export const onUse = (next: () => void) => void (listener = next);
export const noteUse = () => listener();
