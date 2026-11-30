import { shuffle } from '../util';
import type { Question } from './questions';

/** Tuning + pure helpers for Quiz Battle (no Phaser, unit-testable). */
export const QUIZ = {
  /** Time to answer one question */
  answerMs: 10_000,
  /** After everyone has answered, wait this long before revealing */
  allAnsweredDelayMs: 700,
  /** Show the right answer for this long, then the next question */
  revealMs: 2800,
  /** Correct answer: base points + a bonus for speed */
  basePoints: 50,
  speedPoints: 50,
} as const;

export const CHOICE_IDS = ['a', 'b', 'c', 'd'] as const;

/** Points for an answer given `elapsed` ms after the question appeared. */
export function points(correct: boolean, elapsed: number): number {
  if (!correct) return 0;
  const left = Math.max(0, Math.min(1, 1 - elapsed / QUIZ.answerMs));
  return QUIZ.basePoints + Math.round(QUIZ.speedPoints * left);
}

export interface Asked {
  q: string;
  answers: string[];
  /** Index into `answers` of the right one */
  correct: number;
}

/** Shuffle a question's answers; the bank stores the correct answer first. */
export function prepare(q: Question, rand: () => number = Math.random): Asked {
  const order = shuffle([0, 1, 2, 3], rand);
  return { q: q.q, answers: order.map((i) => q.a[i]!), correct: order.indexOf(0) };
}

/**
 * Hands out questions without repeats until the whole bank has been used,
 * then starts over. Lives across rounds (the display page keeps it).
 */
export class QuestionDeck {
  private order: number[] = [];
  constructor(
    private readonly bank: readonly Question[],
    private readonly rand: () => number = Math.random,
  ) {}

  next(): Asked {
    if (!this.order.length) this.order = shuffle([...this.bank.keys()], this.rand);
    return prepare(this.bank[this.order.pop()!]!, this.rand);
  }
}
