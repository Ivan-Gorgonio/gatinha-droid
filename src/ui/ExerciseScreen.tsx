import { useState } from 'preact/hooks';
import { answerFingerprint, correctAnswer, isAnswered } from '../core/answers';
import { conversationText } from '../core/session';
import type { Draft, Exercise, Pack, Session } from '../core/types';
import { RichText } from './RichText';
interface Props {
  session: Session;
  pack: Pack;
  exercise: Exercise;
  onDraft: (d: Draft) => void;
  onSubmit: () => void;
  onGiveUp: () => void;
  onNext: () => void;
  onReport: (note: string) => void;
  reported: boolean;
}
export function ExerciseScreen({
  session,
  pack,
  exercise: e,
  onDraft,
  onSubmit,
  onGiveUp,
  onNext,
  onReport,
  reported
}: Props) {
  const d = session.draft!,
    [confirmEnd, setConfirmEnd] = useState(false),
    [reporting, setReporting] = useState(false),
    [note, setNote] = useState(''),
    [copyStatus, setCopyStatus] = useState('');
  const update = (patch: Partial<Draft>) => onDraft({
    ...d,
    ...patch
  });
  const answer = (id: string, value: string | string[]) => update({
    answers: {
      ...d.answers,
      [id]: value
    }
  });
  const complete = !!d.confidence && e.fields.every(f => isAnswered(f, d.answers[f.id]));
  const copy = async () => {
    try {
      const text = conversationText(e, d);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopyStatus('Copiado. Cole na conversa que preferir.');
      } else setCopyStatus(text);
    } catch {
      setCopyStatus(conversationText(e, d));
    }
  };
  return <article class="exercise"><div class="eyebrow">{d.resolved ? 'Resolução' : 'Seu espaço para pensar'} <span>{session.entries.length} de {session.length}</span></div>
 <progress class="vessel" value={session.entries.length} max={session.length} aria-label="Posição na sessão" />
 {pack.demo && <p class="demo-label">Exemplo, não estudar</p>}
 <h1 class="sr-only">{d.resolved ? 'Resolução do exercício' : 'Exercício'}</h1><div class="statement"><RichText text={e.statement} /></div>
 {!d.resolved ? <>
 <label class="reasoning-label" for="reasoning">Como você pensou? <span>(só você vê)</span></label><textarea id="reasoning" rows={3} value={d.reasoning} onInput={ev => update({
        reasoning: ev.currentTarget.value
      })} placeholder="Anote o caminho, mesmo que ainda esteja em dúvida." />
 <form onSubmit={ev => {
        ev.preventDefault();
        onSubmit();
      }}>
 {e.fields.map(f => <fieldset key={f.id} id={`field-${f.id}`} class={d.wrongField === f.id ? 'field wrong' : 'field'} aria-describedby={d.wrongField === f.id ? 'answer-feedback' : undefined}><legend>{f.label}</legend>
 {f.type === 'direction' ? <div class="directions">{([['up', '↑', 'aumenta'], ['down', '↓', 'diminui'], ['same', '=', 'igual']] as const).map(([v, s, label]) => <button type="button" aria-pressed={d.answers[f.id] === v} aria-label={`${f.label}: ${label}`} onClick={() => answer(f.id, v)}><span class="direction-symbol" aria-hidden="true">{s}</span>{label}</button>)}</div> : f.type === 'text' ? <input aria-label={f.label} value={String(d.answers[f.id] ?? '')} onInput={ev => answer(f.id, ev.currentTarget.value)} required /> : <div class="options">{f.options.map(o => <label class="option" key={o.value}><input type={f.type === 'multi' ? 'checkbox' : 'radio'} name={f.id} value={o.value} checked={f.type === 'multi' ? Array.isArray(d.answers[f.id]) && (d.answers[f.id] as string[]).includes(o.value) : d.answers[f.id] === o.value} onChange={() => {
                if (f.type === 'multi') {
                  const current = Array.isArray(d.answers[f.id]) ? d.answers[f.id] as string[] : [];
                  answer(f.id, current.includes(o.value) ? current.filter(v => v !== o.value) : [...current, o.value]);
                } else answer(f.id, o.value);
              }} />{o.label}</label>)}</div>}
 </fieldset>)}
 <fieldset class="field confidence" disabled={d.firstAnswer !== undefined}><legend>Como está sua confiança?{d.firstAnswer && <span class="small"> · registrada na primeira resposta</span>}</legend><div class="segmented">{([['guess', 'Chutei'], ['unsure', 'Acho que sim'], ['sure', 'Tenho certeza']] as const).map(([v, label]) => <button type="button" disabled={d.firstAnswer !== undefined} aria-pressed={d.confidence === v} onClick={() => update({
              confidence: v
            })}>{label}</button>)}</div></fieldset>
 <div id="answer-feedback" class={d.feedback ? 'feedback error' : ''} role="status" aria-live="polite">{d.feedback && <><strong>{e.fields.find(f => f.id === d.wrongField)?.label}: </strong>{d.feedback}</>}</div>
 <div class="submit-bar"><button class="primary" type="submit" disabled={!complete || d.lastWrong === answerFingerprint(d.answers)}>Conferir</button>{!complete && <span class="small">Responda todos os campos e escolha sua confiança.</span>}{complete && d.lastWrong === answerFingerprint(d.answers) && <span class="small">Altere sua resposta para conferir novamente.</span>}</div>
 </form>
 <section class="hints" aria-label="Dicas"><div aria-live="polite">{e.hints.slice(0, d.hintsUsed).map((hint, i) => <div class="hint" key={i}><span class="eyebrow">Dica {i + 1}</span><RichText text={hint} /></div>)}</div><button class="secondary" disabled={d.hintsUsed >= e.hints.length} onClick={() => update({
          hintsUsed: d.hintsUsed + 1
        })}>Pedir uma dica <span class="small">{d.hintsUsed}/{e.hints.length}</span></button></section>
 {!confirmEnd ? <button class="text-button" onClick={() => setConfirmEnd(true)}>Encerrar e ver a resolução</button> : <div class="confirm-panel"><p>Ver a resolução agora? Esta ideia volta para uma revisão amanhã.</p><button onClick={onGiveUp}>Sim, ver a resolução</button><button class="text-button" onClick={() => setConfirmEnd(false)}>Continuar tentando</button></div>}
 </> : <section class="resolution">
 <p class="result" role="status">{d.feedback === 'Certo' ? 'Certo' : 'Vamos rever com calma'}</p>
 <h2>Respostas</h2><dl>{e.fields.map(f => <div key={f.id}><dt>{f.label}</dt><dd>{correctAnswer(f)}</dd></div>)}</dl>
 <h2>O caminho</h2><RichText text={e.solution} />
 <div class="reasoning-review"><section><h2>O que você escreveu</h2><p class="preserve-lines">{d.reasoning || 'Você não registrou um raciocínio desta vez.'}</p></section><section><h2>Compare os passos</h2>{e.reasoningSteps.map((step, i) => <label class="check-step" key={i}><input type="checkbox" checked={d.checks.includes(String(i))} onChange={() => update({
              checks: d.checks.includes(String(i)) ? d.checks.filter(x => x !== String(i)) : [...d.checks, String(i)]
            })} /><span>{step}</span></label>)}</section></div>
 {e.evidence.length > 0 && <section><h2>Na fonte</h2>{e.evidence.map((ev, i) => {
          const source = pack.sources.find(s => s.id === ev.sourceId);
          return <blockquote key={i}><p>{ev.quote}</p><cite>{source?.url && /^https?:\/\//i.test(source.url) ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a> : source?.title} · p. {ev.page}</cite></blockquote>;
        })}</section>}
 <details><summary>Ideia central</summary>{e.targets.map(id => <RichText key={id} text={pack.propositions.find(p => p.id === id)?.text ?? id} />)}</details>
 <div class="resolution-tools"><button class="secondary" onClick={copy}>Copiar para conversar com o Claude</button><button class="text-button" disabled={reported} onClick={() => setReporting(!reporting)}>{reported ? 'Erro reportado · exercício suspenso' : 'Reportar erro'}</button></div>
 {copyStatus && <p class="preserve-lines" role="status">{copyStatus}</p>}
 {reporting && !reported && <div class="confirm-panel"><label for="report-note">O que você percebeu? (opcional)</label><textarea id="report-note" value={note} onInput={ev => setNote(ev.currentTarget.value)} /><p class="small">O exercício fica suspenso. Você pode reativá-lo em Conteúdo.</p><button onClick={() => {
          onReport(note);
          setReporting(false);
        }}>Enviar para meus relatórios</button></div>}
 <div class="submit-bar"><button class="primary" onClick={onNext}>Próximo</button></div>
 </section>}
 </article>;
}
