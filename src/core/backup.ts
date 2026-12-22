import { isObject, validatePack } from './validatePack';
import type { AppData, ValidationError } from './types';
import { DEFAULT_SESSION_LENGTH, MISSED_HINTS, MISSED_WRONG_TRIES } from './constants';
import { isAnswered } from './answers';
import { propositionKey, type Session, type Attempt } from './types';
export interface Backup {
  format: 'gatinha-droid-backup';
  version: 1;
  exportedAt: number;
  data: AppData;
}
export const emptyData = (): AppData => ({
  packs: [],
  attempts: [],
  reports: [],
  settings: {
    sessionLength: DEFAULT_SESSION_LENGTH,
    topic: ''
  },
  activeSession: null
});
export const buildBackup = (data: AppData, now: number): Backup => ({
  format: 'gatinha-droid-backup',
  version: 1,
  exportedAt: now,
  data: structuredClone(data)
});
export function validateBackup(value: unknown): ValidationError[] {
  const errors: ValidationError[] = [],
    add = (path: string, message = 'Valor inválido no backup.') => errors.push({
      path,
      message
    });
  if (!isObject(value)) return [{
    path: '$',
    message: 'Esperado um objeto de backup.'
  }];
  if (value.format !== 'gatinha-droid-backup') add('format');
  if (value.version !== 1) add('version');
  const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const integer = (v: unknown, min = 0, max = Infinity) => number(v) && Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
  const text = (v: unknown) => typeof v === 'string' && v.length > 0;
  const strings = (v: unknown) => Array.isArray(v) && v.every(text) && new Set(v).size === v.length;
  const answers = (v: unknown) => isObject(v) && Object.values(v).every(x => typeof x === 'string' || strings(x));
  if (!number(value.exportedAt)) add('exportedAt');
  if (!isObject(value.data)) {
    add('data');
    return errors;
  }
  const d = value.data;
  const list = (v: unknown, path: string): unknown[] => {
    if (!Array.isArray(v)) {
      add(path, 'Esperada uma lista.');
      return [];
    }
    return v;
  };
  const packs = (v: unknown, path: string) => {
    const items = list(v, path);
    const ids = new Set();
    items.forEach((p, i) => {
      for (const e of validatePack(p)) add(`${path}[${i}].${e.path}`, e.message);
      if (isObject(p)) {
        if (ids.has(p.id)) add(`${path}[${i}].id`, 'Pacote repetido.');
        ids.add(p.id);
      }
    });
    return items;
  };
  packs(d.packs, 'data.packs');
  const attemptIds = new Set();
  list(d.attempts, 'data.attempts').forEach((a, i) => {
    const p = `data.attempts[${i}]`;
    if (!isObject(a)) {
      add(p);
      return;
    }
    for (const k of ['id', 'packId', 'exerciseId', 'cueClass', 'sessionId']) if (!text(a[k])) add(`${p}.${k}`);
    if (attemptIds.has(a.id)) add(`${p}.id`, 'Tentativa repetida.');
    attemptIds.add(a.id);
    if (!strings(a.targets) || !(a.targets as unknown[]).length) add(`${p}.targets`);
    if (!['recall', 'discrimination', 'composition'].includes(a.mode as string)) add(`${p}.mode`);
    if (!integer(a.difficulty, 1, 3)) add(`${p}.difficulty`);
    if (!number(a.at)) add(`${p}.at`);
    if (!['clean', 'assisted', 'missed'].includes(a.outcome as string)) add(`${p}.outcome`);
    if (!integer(a.wrongTries)) add(`${p}.wrongTries`);
    if (!integer(a.hintsUsed, 0, 6)) add(`${p}.hintsUsed`);
    if (!['guess', 'unsure', 'sure'].includes(a.confidence as string)) add(`${p}.confidence`);
    if (typeof a.overconfident !== 'boolean' || integer(a.wrongTries) && a.overconfident !== (a.confidence === 'sure' && a.wrongTries as number > 0)) add(`${p}.overconfident`);
    if (a.outcome === 'clean' && (a.wrongTries !== 0 || a.hintsUsed !== 0)) add(`${p}.outcome`);
    if (a.outcome === 'assisted' && integer(a.wrongTries) && integer(a.hintsUsed) && (a.wrongTries === 0 && a.hintsUsed === 0 || a.wrongTries as number >= MISSED_WRONG_TRIES || a.hintsUsed as number >= MISSED_HINTS)) add(`${p}.outcome`);
    if (!strings(a.mistakeKinds)) add(`${p}.mistakeKinds`);
    if (a.reasoning !== undefined && typeof a.reasoning !== 'string') add(`${p}.reasoning`);
  });
  const reportIds = new Set();
  list(d.reports, 'data.reports').forEach((r, i) => {
    const p = `data.reports[${i}]`;
    if (!isObject(r)) {
      add(p);
      return;
    }
    for (const k of ['id', 'packId', 'exerciseId']) if (!text(r[k])) add(`${p}.${k}`);
    if (reportIds.has(r.id)) add(`${p}.id`);
    reportIds.add(r.id);
    if (typeof r.note !== 'string' || !number(r.at) || typeof r.suspended !== 'boolean') add(p);
  });
  const settings = d.settings;
  if (!isObject(settings)) add('data.settings');else {
    if (![5, 10, 15].includes(settings.sessionLength as number) || typeof settings.sessionLength !== 'number') add('data.settings.sessionLength');
    if (typeof settings.topic !== 'string') add('data.settings.topic');
    if (settings.lastBackupAt !== undefined && !number(settings.lastBackupAt)) add('data.settings.lastBackupAt');
    if (settings.installDismissed !== undefined && typeof settings.installDismissed !== 'boolean') add('data.settings.installDismissed');
  }
  const s = d.activeSession;
  if (s !== null) {
    if (!isObject(s)) {
      add('data.activeSession');
      return errors;
    }
    const p = 'data.activeSession';
    if (!text(s.id) || ![5, 10, 15].includes(s.length as number) || typeof s.length !== 'number' || typeof s.topic !== 'string' || typeof s.ended !== 'boolean') add(p);
    const sessionPacks = packs(s.packs, `${p}.packs`);
    const entries = list(s.entries, `${p}.entries`);
    if (typeof s.length === 'number' && entries.length > s.length) add(`${p}.entries`);
    const used = new Set();
    entries.forEach((e, i) => {
      const ep = `${p}.entries[${i}]`;
      if (!isObject(e)) {
        add(ep);
        return;
      }
      for (const k of ['packId', 'exerciseId', 'primaryKey', 'cueClass']) if (!text(e[k])) add(`${ep}.${k}`);
      if (e.outcome !== undefined && !['clean', 'assisted', 'missed'].includes(e.outcome as string)) add(`${ep}.outcome`);
      if (e.retestKey !== undefined && !text(e.retestKey)) add(`${ep}.retestKey`);
      const key = typeof e.packId === 'string' && typeof e.exerciseId === 'string' ? `${e.packId}/${e.exerciseId}` : `invalid-${i}`;
      if (used.has(key)) add(ep, 'Exercício repetido na sessão.');
      used.add(key);
      const pack = sessionPacks.find(x => isObject(x) && x.id === e.packId);
      if (!isObject(pack) || !Array.isArray(pack.exercises) || !pack.exercises.some(x => isObject(x) && x.id === e.exerciseId)) add(ep, 'Exercício da sessão não encontrado.');
    });
    const draft = s.draft;
    if (!s.ended && draft === undefined) add(`${p}.draft`);
    if (draft !== undefined) {
      if (!isObject(draft)) {
        add(`${p}.draft`);
        return errors;
      }
      const dp = `${p}.draft`;
      if (!text(draft.packId) || !text(draft.exerciseId) || typeof draft.reasoning !== 'string' || !answers(draft.answers) || !integer(draft.wrongTries) || !integer(draft.hintsUsed, 0, 6) || !strings(draft.mistakeKinds) || !strings(draft.checks) || typeof draft.firstWrong !== 'boolean' || typeof draft.resolved !== 'boolean') add(dp);
      if (draft.confidence !== undefined && !['guess', 'unsure', 'sure'].includes(draft.confidence as string)) add(`${dp}.confidence`);
      if (draft.firstAnswer !== undefined && !answers(draft.firstAnswer)) add(`${dp}.firstAnswer`);
      for (const k of ['lastWrong', 'feedback', 'wrongField']) if (draft[k] !== undefined && typeof draft[k] !== 'string') add(`${dp}.${k}`);
      const last = entries.at(-1);
      if (!isObject(last) || last.packId !== draft.packId || last.exerciseId !== draft.exerciseId) add(dp, 'Rascunho não corresponde ao exercício atual.');
      if (isObject(last) && draft.resolved && last.outcome === undefined) add(dp, 'Resolução sem tentativa concluída.');
    }
  }
  if (!errors.length && s !== null) {
    const session = s as unknown as Session,
      attempts = d.attempts as Attempt[];
    for (const [i, entry] of session.entries.entries()) {
      const pack = session.packs.find(p => p.id === entry.packId)!,
        exercise = pack.exercises.find(e => e.id === entry.exerciseId)!;
      const path = `data.activeSession.entries[${i}]`;
      if (entry.primaryKey !== propositionKey(pack.id, exercise.targets[0]) || entry.cueClass !== exercise.cueClass) add(path, 'O exercício e seus dados não correspondem.');
      if (entry.retestKey !== undefined && entry.retestKey !== entry.primaryKey) add(`${path}.retestKey`);
      if (entry.outcome !== undefined && !attempts.some(a => a.sessionId === session.id && a.packId === entry.packId && a.exerciseId === entry.exerciseId && a.outcome === entry.outcome)) add(path, 'Tentativa concluída não encontrada no histórico.');
      if (entry.outcome === undefined && (i < session.entries.length - 1 || session.ended || session.draft?.resolved)) add(path, 'Exercício anterior sem conclusão.');
    }
    const draft = session.draft;
    if (draft) {
      const exercise = session.packs.find(p => p.id === draft.packId)!.exercises.find(e => e.id === draft.exerciseId)!;
      for (const [id, value] of Object.entries(draft.answers)) {
        const field = exercise.fields.find(f => f.id === id);
        const emptyMulti = field?.type === 'multi' && Array.isArray(value) && value.length === 0;
        if (!field || !emptyMulti && !(field.type === 'text' && typeof value === 'string') && !isAnswered(field, value)) add(`data.activeSession.draft.answers.${id}`);
      }
      if (draft.firstAnswer && (!draft.confidence || !exercise.fields.every(f => isAnswered(f, draft.firstAnswer![f.id])))) add('data.activeSession.draft.firstAnswer');
      if (!draft.resolved && session.entries.at(-1)?.outcome !== undefined) add('data.activeSession.draft', 'Exercício já concluído no histórico.');
      if (draft.hintsUsed > exercise.hints.length) add('data.activeSession.draft.hintsUsed');
      if (draft.checks.some(c => !/^\d+$/.test(c) || Number(c) >= exercise.reasoningSteps.length)) add('data.activeSession.draft.checks');
    }
  }
  return errors;
}
