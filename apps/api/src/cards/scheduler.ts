import type { CardRating, StudyCardDto } from '@jotion/shared';
import { createEmptyCard, fsrs, type Card, type Grade } from 'ts-fsrs';

/**
 * Wiederholung in wachsenden Abständen nach FSRS. Ohne Zufallsanteil, damit der angezeigte
 * Abstand genau der ist, den die Bewertung ergibt. Höchstens ein Jahr, für Schulstoff reicht das.
 */
const scheduler = fsrs({ enable_fuzz: false, maximum_interval: 365 });

/** Zustand aus der Datenbank (Datumsangaben als Text) oder eine neue Karte */
export function restore(stored: unknown, now: Date): Card {
  if (!stored) return createEmptyCard(now);
  const c = stored as Card;
  return {
    ...c,
    due: new Date(c.due),
    last_review: c.last_review ? new Date(c.last_review) : undefined,
  };
}

export const rate = (card: Card, rating: CardRating, now: Date): Card =>
  scheduler.next(card, now, rating as Grade).card;

/** Abstand in ms für jede der vier Bewertungen */
export function preview(card: Card, now: Date): StudyCardDto['next'] {
  const ms = (r: CardRating) => rate(card, r, now).due.getTime() - now.getTime();
  return [ms(1), ms(2), ms(3), ms(4)];
}
