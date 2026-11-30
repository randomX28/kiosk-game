import { describe, expect, it } from 'vitest';
import { QUESTIONS } from './questions';
import { QUIZ, QuestionDeck, points, prepare } from './rules';

describe('quiz battle rules', () => {
  it('scores fast right answers higher, wrong answers zero', () => {
    expect(points(false, 100)).toBe(0);
    expect(points(true, 0)).toBe(QUIZ.basePoints + QUIZ.speedPoints);
    expect(points(true, QUIZ.answerMs)).toBe(QUIZ.basePoints);
    expect(points(true, 2000)).toBeGreaterThan(points(true, 6000));
  });

  it('keeps track of the right answer after shuffling', () => {
    for (const q of QUESTIONS) {
      const a = prepare(q);
      expect(a.answers[a.correct]).toBe(q.a[0]);
      expect([...a.answers].sort()).toEqual([...q.a].sort());
    }
  });

  it('has a clean question bank', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(50);
    for (const q of QUESTIONS) {
      expect(new Set(q.a).size, q.q).toBe(4);
      expect(q.q.length, q.q).toBeLessThanOrEqual(90);
      for (const a of q.a) expect(a.length, a).toBeLessThanOrEqual(26);
    }
    expect(new Set(QUESTIONS.map((q) => q.q)).size).toBe(QUESTIONS.length);
  });

  it('does not repeat a question until the bank is used up', () => {
    const deck = new QuestionDeck(QUESTIONS);
    const seen = new Set<string>();
    for (let i = 0; i < QUESTIONS.length; i++) seen.add(deck.next().q);
    expect(seen.size).toBe(QUESTIONS.length);
  });
});
