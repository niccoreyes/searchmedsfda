/** Tells the other open tabs that this one wrote the unfinished form, without sending its content. */
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('rx-expo-draft') : undefined;

export const announceWrite = () => channel?.postMessage('written');

export const onOtherWrite = (listener: () => void) => channel?.addEventListener('message', listener);
