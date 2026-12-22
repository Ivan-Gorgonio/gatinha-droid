import type { Pack, ValidationError } from './types';
type Obj = Record<string, unknown>;
export const isObject = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
export function validatePack(input: unknown): ValidationError[] {
  const errors: ValidationError[] = [];
  const fail = (path: string, message: string) => {
    errors.push({
      path,
      message
    });
  };
  const object = (v: unknown, p: string): Obj => {
    if (isObject(v)) return v;
    fail(p, 'Esperado um objeto.');
    return {};
  };
  const text = (v: unknown, p: string) => {
    if (typeof v !== 'string' || !v.trim()) fail(p, 'Esperado texto não vazio.');
  };
  const list = (v: unknown, p: string, min = 0, max = Infinity): unknown[] => {
    if (!Array.isArray(v)) {
      fail(p, 'Esperada uma lista.');
      return [];
    }
    if (v.length < min || v.length > max) fail(p, `Quantidade permitida: ${min} a ${max === Infinity ? 'mais' : max}.`);
    return v;
  };
  const strings = (v: unknown, p: string, min = 0) => {
    const a = list(v, p, min);
    a.forEach((x, i) => text(x, `${p}[${i}]`));
    if (new Set(a).size !== a.length) fail(p, 'Valores repetidos.');
    return a;
  };
  const unique = (items: Obj[], p: string, key = 'id') => {
    const seen = new Set();
    items.forEach((x, i) => {
      text(x[key], `${p}[${i}].${key}`);
      if (seen.has(x[key])) fail(`${p}[${i}].${key}`, 'Identificador repetido.');
      seen.add(x[key]);
    });
  };
  const root = object(input, '$');
  if (root.formatVersion !== 1) fail('formatVersion', 'Versão de formato deve ser 1.');
  text(root.id, 'id');
  if (typeof root.id === 'string' && !/^[a-z0-9-]+$/.test(root.id)) fail('id', 'Use apenas a-z, 0-9 e hífen.');
  text(root.title, 'title');
  if (!Number.isInteger(root.version) || Number(root.version) < 1) fail('version', 'Versão deve ser um inteiro maior ou igual a 1.');
  if (root.demo !== undefined && typeof root.demo !== 'boolean') fail('demo', 'Esperado verdadeiro ou falso.');
  const sources = list(root.sources, 'sources').map((x, i) => object(x, `sources[${i}]`));
  unique(sources, 'sources');
  sources.forEach((s, i) => {
    const p = `sources[${i}]`;
    text(s.title, `${p}.title`);
    if (!['livro', 'slides', 'site', 'outro'].includes(s.kind as string)) fail(`${p}.kind`, 'Tipo de fonte inválido.');
    if (s.url !== undefined) {
      text(s.url, `${p}.url`);
      if (typeof s.url === 'string' && !/^https?:\/\/[^\s]+$/i.test(s.url)) fail(`${p}.url`, 'A URL deve começar com http:// ou https://.');
    }
  });
  const props = list(root.propositions, 'propositions').map((x, i) => object(x, `propositions[${i}]`));
  unique(props, 'propositions');
  props.forEach((s, i) => {
    const p = `propositions[${i}]`;
    text(s.text, `${p}.text`);
    text(s.topic, `${p}.topic`);
    strings(s.dependsOn, `${p}.dependsOn`).forEach((id, j) => {
      if (!props.some(x => x.id === id)) fail(`${p}.dependsOn[${j}]`, 'Proposição não encontrada.');
    });
  });
  // Iterative graph traversal also handles very deep untrusted graphs.
  const graph = new Map(props.filter(x => typeof x.id === 'string').map(x => [x.id as string, Array.isArray(x.dependsOn) ? x.dependsOn.filter((v): v is string => typeof v === 'string') : []]));
  const colors = new Map<string, number>();
  for (const id of graph.keys()) {
    if (colors.get(id)) continue;
    const stack: {
      id: string;
      exit: boolean;
    }[] = [{
      id,
      exit: false
    }];
    while (stack.length) {
      const n = stack.pop()!;
      if (n.exit) {
        colors.set(n.id, 2);
        continue;
      }
      if (colors.get(n.id) === 1) {
        fail('propositions.dependsOn', `Ciclo de dependências em ${n.id}.`);
        continue;
      }
      if (colors.get(n.id) === 2) continue;
      colors.set(n.id, 1);
      stack.push({
        id: n.id,
        exit: true
      });
      for (const d of graph.get(n.id) ?? []) stack.push({
        id: d,
        exit: false
      });
    }
  }
  const exercises = list(root.exercises, 'exercises').map((x, i) => object(x, `exercises[${i}]`));
  unique(exercises, 'exercises');
  exercises.forEach((e, i) => {
    const p = `exercises[${i}]`;
    strings(e.targets, `${p}.targets`, e.mode === 'composition' ? 2 : 1).forEach((id, j) => {
      if (!props.some(x => x.id === id)) fail(`${p}.targets[${j}]`, 'Proposição não encontrada.');
    });
    if (!['recall', 'discrimination', 'composition'].includes(e.mode as string)) fail(`${p}.mode`, 'Modo inválido.');
    if (![1, 2, 3].includes(e.difficulty as number) || typeof e.difficulty !== 'number') fail(`${p}.difficulty`, 'Dificuldade deve ser 1, 2 ou 3.');
    for (const k of ['cueClass', 'statement', 'solution']) text(e[k], `${p}.${k}`);
    strings(e.reasoningSteps, `${p}.reasoningSteps`, 1);
    const hints = list(e.hints, `${p}.hints`, 1, 6);
    hints.forEach((x, j) => text(x, `${p}.hints[${j}]`));
    const fields = list(e.fields, `${p}.fields`, 1).map((x, j) => object(x, `${p}.fields[${j}]`));
    unique(fields, `${p}.fields`);
    fields.forEach((f, j) => {
      const fp = `${p}.fields[${j}]`;
      text(f.label, `${fp}.label`);
      if (f.type === 'direction') {
        if (!['up', 'down', 'same'].includes(f.answer as string)) fail(`${fp}.answer`, 'Direção inválida.');
      } else if (f.type === 'choice' || f.type === 'multi') {
        const options = list(f.options, `${fp}.options`, 1).map((x, k) => object(x, `${fp}.options[${k}]`));
        unique(options, `${fp}.options`, 'value');
        options.forEach((o, k) => text(o.label, `${fp}.options[${k}].label`));
        const answers = f.type === 'multi' ? strings(f.answer, `${fp}.answer`, 1) : [f.answer];
        if (f.type === 'choice') text(f.answer, `${fp}.answer`);
        answers.forEach(a => {
          if (!options.some(o => o.value === a)) fail(`${fp}.answer`, 'Resposta não encontrada nas opções.');
        });
      } else if (f.type === 'text') strings(f.accepted, `${fp}.accepted`, 1);else fail(`${fp}.type`, 'Tipo de campo inválido.');
    });
    list(e.mistakes, `${p}.mistakes`).forEach((m, j) => {
      const mp = `${p}.mistakes[${j}]`,
        v = object(m, mp),
        when = object(v.when, `${mp}.when`);
      text(v.feedback, `${mp}.feedback`);
      if (!['cue-miss', 'discrimination', 'execution', 'structural'].includes(v.kind as string)) fail(`${mp}.kind`, 'Tipo de erro inválido.');
      const entries = Object.entries(when);
      if (!entries.length) fail(`${mp}.when`, 'Informe pelo menos uma condição.');
      let allCorrect = entries.length > 0;
      for (const [id, value] of entries) {
        const f = fields.find(f => f.id === id);
        const allowed = f?.type === 'direction' ? ['up', 'down', 'same'] : f?.type === 'choice' && Array.isArray(f.options) ? f.options.filter(isObject).map(o => o.value) : [];
        if (!allowed.includes(value)) fail(`${mp}.when.${id}`, 'Campo ou valor inválido: use direction/choice.');
        if (!f || f.answer !== value) allCorrect = false;
      }
      if (allCorrect) fail(`${mp}.when`, 'O erro não pode corresponder somente a respostas corretas.');
    });
    list(e.evidence, `${p}.evidence`, root.demo === true ? 0 : 1).forEach((v, j) => {
      const ep = `${p}.evidence[${j}]`,
        ev = object(v, ep);
      for (const k of ['sourceId', 'page', 'quote']) text(ev[k], `${ep}.${k}`);
      if (!sources.some(s => s.id === ev.sourceId)) fail(`${ep}.sourceId`, 'Fonte não encontrada.');
    });
  });
  return errors;
}
export function isPack(value: unknown): value is Pack {
  return validatePack(value).length === 0;
}
