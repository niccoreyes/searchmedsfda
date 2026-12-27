import { readNote, writeNote } from '../kept';
import { observable } from '../observable';

const NOTE = 'tour';
/** `offer`: one small card. `open`: the tour itself. */
export const tour = observable<'away' | 'offer' | 'open'>('away');

/** Whoever used the app before is only asked. The tour comes by itself once at most, also when it is closed at the first step. */
export function startTour(usedBefore: boolean) {
  if (readNote(NOTE)) return;
  if (usedBefore) return tour.set('offer');
  openTour();
}
export function openTour() {
  writeNote(NOTE, 'seen');
  tour.set('open');
}
export function closeTour() {
  writeNote(NOTE, 'seen');
  tour.set('away');
}
