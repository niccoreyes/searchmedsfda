import type { phone as Phone } from './phone';

/** A closed page could only be reached through a push server, so browsers have no such reminder. */
export const phone: typeof Phone = {
  reminderState: async () => 'none',
  planReminder: async () => {},
  plannedReminder: async () => null,
  cancelReminder: () => {},
  ask: async () => false,
  tapped: () => false,
};
