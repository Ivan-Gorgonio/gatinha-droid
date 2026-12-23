import type { Answers, Confidence, Exercise, Field, Outcome } from './types';
import { MISSED_HINTS, MISSED_WRONG_TRIES } from './constants';
export const normalizeText = (s: string) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').replace(/[.!?,;:…]+$/g, '').trim();
export const answerFingerprint = (a: Answers) => JSON.stringify(Object.keys(a).sort().map(k => [k, Array.isArray(a[k]) ? [...(a[k] as string[])].sort() : a[k]]));
export function isAnswered(f: Field, v: unknown): boolean {
  return f.type === 'multi' ? Array.isArray(v) && v.length > 0 && v.every(x => f.options.some(o => o.value === x)) : typeof v === 'string' && !!v.trim() && (f.type === 'text' || (f.type === 'direction' ? ['up', 'down', 'same'].includes(v) : (f.type === 'point' ? f.points : f.options).some(o => o.value === v)));
}
export function fieldCorrect(f: Field, v: unknown): boolean {
  if (!isAnswered(f, v)) return false;
  if (f.type === 'text') return f.accepted.some(a => normalizeText(a) === normalizeText(v as string));
  if (f.type === 'multi') {
    const set = new Set(v as string[]);
    return set.size === new Set(f.answer).size && f.answer.every(a => set.has(a));
  }
  return v === f.answer;
}
export function grade(e: Exercise, a: Answers) {
  const firstWrong = e.fields.find(f => !fieldCorrect(f, a[f.id]));
  // The comment must be about the field we point to.
  const mistake = e.mistakes.filter(m => firstWrong && firstWrong.id in m.when && Object.entries(m.when).every(([k, v]) => a[k] === v)).sort((a, b) => Object.keys(b.when).length - Object.keys(a.when).length)[0];
  return {
    correct: !firstWrong,
    firstWrong: firstWrong?.id,
    mistake,
    feedback: mistake?.feedback ?? 'Reveja este ponto.'
  };
}
export function outcomeFor(solved: boolean, wrongTries: number, hintsUsed: number): Outcome {
  return !solved || wrongTries >= MISSED_WRONG_TRIES || hintsUsed >= MISSED_HINTS ? 'missed' : wrongTries === 0 && hintsUsed === 0 ? 'clean' : 'assisted';
}
export const isOverconfident = (confidence: Confidence, firstWrong: boolean) => confidence === 'sure' && firstWrong;
const DIRECTION_LABEL: Record<string, string> = { up: '↑ aumenta', down: '↓ diminui', same: '= igual' };
export function answerText(f: Field, v: string | string[] | undefined): string {
  if (v === undefined) return '(em branco)';
  if (f.type === 'text') return String(v);
  if (f.type === 'direction') return DIRECTION_LABEL[String(v)] ?? String(v);
  return [v].flat().map(x => (f.type === 'point' ? f.points : f.options).find(o => o.value === x)?.label ?? x).join(', ');
}
export const correctAnswer = (f: Field): string => f.type === 'text' ? f.accepted.join(' / ') : answerText(f, f.answer);
