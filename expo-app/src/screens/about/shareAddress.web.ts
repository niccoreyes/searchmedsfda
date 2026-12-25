/** The system's share sheet, where the browser has one. */
export const shareAddress: ((address: string) => Promise<void>) | undefined =
  typeof navigator.share === 'function'
    ? (url) =>
        navigator.share({ title: 'Rx Builder', url }).catch((error) => {
          // Closing the sheet without choosing is not a failure.
          if (error.name !== 'AbortError') throw error;
        })
    : undefined;
