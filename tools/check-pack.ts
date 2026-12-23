import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validatePack } from '../src/core/validatePack';
import type { Pack, ValidationError } from '../src/core/types';
export const normalizeQuote = (s: string) => s.replace(/(\p{L})[-\u00ad]\s*\r?\n\s*(\p{L})/gu, '$1$2').replace(/\s+/g, ' ').trim();
export function quoteExists(text: string, page: string, quote: string): boolean {
  const pages = new Map<string, string>();
  const matches = [...text.matchAll(/^=== p\. (.+?) ===\s*$/gm)];
  matches.forEach((m, i) => pages.set(m[1].trim(), text.slice(m.index! + m[0].length, matches[i + 1]?.index ?? text.length)));
  return normalizeQuote(pages.get(page) ?? '').includes(normalizeQuote(quote)) && normalizeQuote(quote).length >= 20;
}
export async function checkPack(value: unknown, sourcesDir = 'conteudo/fontes'): Promise<{
  errors: ValidationError[];
  warnings: string[];
}> {
  const errors = validatePack(value),
    warnings: string[] = [];
  if (errors.length) return {
    errors,
    warnings
  };
  const pack = value as Pack;
  for (const figure of pack.figures ?? []) {
    if (!pack.exercises.some(e => e.figure?.id === figure.id)) warnings.push(`${figure.id}: figura não utilizada.`);
    if (!figure.credit.replace(/[\s\p{P}\p{Cf}]/gu, '') || /^(?:n\/?a|sem cr[eé]dito|a definir|tbd)$/i.test(figure.credit.trim())) warnings.push(`${figure.id}: crédito parece vazio; informe autor, fonte e licença.`);
  }
  for (const p of pack.propositions) {
    const recalls = pack.exercises.filter(e => e.mode === 'recall' && e.targets.includes(p.id));
    if (new Set(recalls.map(e => e.cueClass)).size < 2) warnings.push(`${p.id}: menos de 2 exercícios de lembrar com pistas distintas.`);
    for (const e of pack.exercises.filter(e => e.targets.includes(p.id))) if (e.statement.includes(p.text)) warnings.push(`${e.id}: enunciado contém o texto da proposição ${p.id}.`);
  }
  const choices = pack.exercises.flatMap(e => e.fields.filter(f => f.type === 'choice' || f.type === 'point'));
  const firstIsRight = choices.filter(f => (f.type === 'point' ? f.points : f.options)[0].value === f.answer).length;
  if (choices.length >= 5 && firstIsRight > choices.length / 2) warnings.push(`A resposta certa é a primeira opção em ${firstIsRight} de ${choices.length} campos: embaralhe.`);
  if (pack.exercises.length >= 10 && !pack.exercises.some(e => e.difficulty === 3)) warnings.push('Nenhum exercício de dificuldade 3: a sessão não terá casos difíceis.');
  if (!pack.demo) {
    const cache = new Map<string, string>();
    for (const [i, e] of pack.exercises.entries()) for (const [j, ev] of e.evidence.entries()) {
      const path = `exercises[${i}].evidence[${j}]`;
      if (normalizeQuote(ev.quote).length < 20) {
        errors.push({
          path,
          message: 'Citação deve ter pelo menos 20 caracteres.'
        });
        continue;
      }
      try {
        const root = resolve(sourcesDir),
          file = resolve(root, `${ev.sourceId}.txt`);
        if (!file.startsWith(root + sep)) throw new Error('Identificador de fonte fora da pasta.');
        if (!cache.has(file)) cache.set(file, await readFile(file, 'utf8'));
        if (!quoteExists(cache.get(file)!, ev.page, ev.quote)) errors.push({
          path,
          message: `Citação ausente na página ${ev.page} da fonte ${ev.sourceId}.`
        });
      } catch (error) {
        errors.push({
          path,
          message: `Não foi possível ler a fonte ${ev.sourceId}: ${String(error)}`
        });
      }
    }
  }
  return {
    errors,
    warnings
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2),
    sourceIndex = args.indexOf('--sources');
  try {
    if (!args[0]) throw new Error('Uso: npm run pack:check -- pacote.json [--sources pasta]');
    const {
      errors,
      warnings
    } = await checkPack(JSON.parse(await readFile(args[0], 'utf8')), sourceIndex >= 0 ? args[sourceIndex + 1] : undefined);
    for (const w of warnings) console.warn(`Aviso: ${w}`);
    for (const e of errors) console.error(`${e.path}: ${e.message}`);
    if (errors.length) process.exitCode = 1;else console.log('Pacote válido.');
  } catch (e) {
    console.error(String(e));
    process.exitCode = 1;
  }
}
