import { useEffect, useRef, useState } from 'preact/hooks';
import demo from '../demo/demo-pack.json';
import { buildBackup, emptyData, validateBackup } from '../core/backup';
import { BACKUP_REMINDER_DAYS, DAY, MODES, SESSION_LENGTHS } from '../core/constants';
import { deriveProgress } from '../core/progress';
import { advanceSession, concludeAttempt, newSession, submitAnswer } from '../core/session';
import { propositionKey, type AppData, type Draft, type Pack, type ValidationError } from '../core/types';
import { validatePack } from '../core/validatePack';
import { openDatabase, readData, restoreBackup, saveData } from '../storage/db';
import { ExerciseScreen } from './ExerciseScreen';
import { RichText } from './RichText';
type Screen = 'home' | 'exercise' | 'progress' | 'content' | 'backup';
const screenFromHash = (): Screen => {
  const v = location.hash.slice(1);
  return ['exercise', 'progress', 'content', 'backup'].includes(v) ? v as Screen : 'home';
};
const go = (screen: Screen) => {
  location.hash = screen === 'home' ? 'home' : screen;
};
const dateLabel = (at: number) => new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short'
}).format(at);
const freshId = () => crypto.randomUUID();
function Errors({
  errors
}: {
  errors: ValidationError[];
}) {
  return errors.length ? <div class="feedback error" role="alert"><p>O arquivo não foi importado. Corrija estes pontos:</p><ul>{errors.map((e, i) => <li key={i}><code>{e.path}</code>: {e.message}</li>)}</ul></div> : null;
}
async function readJson(file: File): Promise<unknown> {
  return JSON.parse(await file.text());
}
async function exportFile(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (navigator.canShare?.({
    files: [file]
  })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Gatinha Droid'
      });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      throw e;
    }
  }
  const url = URL.createObjectURL(file),
    a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}
export function App() {
  const [data, setData] = useState<AppData>(emptyData),
    dataRef = useRef(data),
    dbRef = useRef<IDBDatabase | null>(null),
    queue = useRef(Promise.resolve());
  const [loaded, setLoaded] = useState(false),
    [screen, setScreen] = useState<Screen>(screenFromHash),
    [message, setMessage] = useState(''),
    [storageError, setStorageError] = useState(''),
    [errors, setErrors] = useState<ValidationError[]>([]),
    [persisted, setPersisted] = useState<boolean | null>(null),
    [waiting, setWaiting] = useState<ServiceWorkerRegistration | null>(null),
    [installTip, setInstallTip] = useState(false);
  const importRef = useRef<HTMLInputElement>(null),
    backupRef = useRef<HTMLInputElement>(null);
  const [pendingDownloadAt, setPendingDownloadAt] = useState<number | null>(null);
  const [pendingPack, setPendingPack] = useState<Pack | null>(null),
    [pendingBackup, setPendingBackup] = useState<unknown>(null),
    [removeId, setRemoveId] = useState<string | null>(null);
  const commit = (next: AppData) => {
    if (next.settings.topic && !next.packs.some(p => p.propositions.some(idea => idea.topic === next.settings.topic))) {
      next = { ...next, settings: { ...next.settings, topic: '' } };
    }
    dataRef.current = next;
    setData(next);
    // State updates are immutable; preserve pack references to avoid copying images per keystroke.
    const snapshot = next;
    queue.current = queue.current.then(async () => {
      if (!dbRef.current) throw new Error('Banco indisponível.');
      await saveData(dbRef.current, snapshot, true);
      setStorageError('');
    }).catch(e => setStorageError(`Não foi possível salvar neste aparelho: ${String(e)}. Mantenha o app aberto e exporte um backup.`));
  };
  useEffect(() => {
    let alive = true;
    openDatabase().then(async db => {
      dbRef.current = db;
      const loadedData = await readData(db);
      if (alive) {
        dataRef.current = loadedData;
        setData(loadedData);
        setLoaded(true);
      }
    }).catch(e => {
      setStorageError(`Não foi possível abrir o armazenamento: ${String(e)}. Tente reabrir o app fora do modo privado.`);
      setLoaded(true);
    });
    const listener = () => {
      setScreen(screenFromHash());
      setMessage('');
      setErrors([]);
    };
    addEventListener('hashchange', listener);
    setInstallTip(/iPad|iPhone|iPod/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches && !(navigator as Navigator & {
      standalone?: boolean;
    }).standalone);
    if (navigator.storage?.persist) navigator.storage.persist().then(setPersisted).catch(() => setPersisted(false));
    return () => {
      alive = false;
      removeEventListener('hashchange', listener);
    };
  }, []);
  useEffect(() => {
    if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
    let registration: ServiceWorkerRegistration | undefined;
    const detect = () => {
      // Without a controller this is the first install, not an update.
      if (registration?.waiting && navigator.serviceWorker.controller) setWaiting(registration);
    };
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(r => {
      registration = r;
      detect();
      r.addEventListener('updatefound', () => {
        r.installing?.addEventListener('statechange', detect);
      });
    }).catch(() => setMessage('Não foi possível preparar o modo offline. Abra o app novamente com conexão.'));
    const check = () => registration?.update().catch(() => {});
    addEventListener('focus', check);
    return () => removeEventListener('focus', check);
  }, []);
  useEffect(() => {
    document.title = `${{
      home: 'Início',
      exercise: 'Sessão',
      progress: 'Progresso',
      content: 'Conteúdo',
      backup: 'Backup'
    }[screen]} · Gatinha Droid`;
    window.scrollTo?.(0, 0);
  }, [screen]);
  const s = data.activeSession,
    d = s?.draft,
    pack = s?.packs.find(p => p.id === d?.packId),
    exercise = pack?.exercises.find(e => e.id === d?.exerciseId),
    progress = deriveProgress(data.packs, data.attempts),
    now = Date.now();
  const dueCount = [...progress.values()].filter(p => p.dueAt !== undefined && p.dueAt <= now).length;
  const backupReminder = data.attempts.some(a => a.at > (data.settings.lastBackupAt ?? 0)) && now - (data.settings.lastBackupAt ?? 0) > BACKUP_REMINDER_DAYS * DAY;
  const draftChange = (draft: Draft) => {
    const current = dataRef.current;
    if (current.activeSession) commit({
      ...current,
      activeSession: {
        ...current.activeSession,
        draft
      }
    });
  };
  const conclude = (solved: boolean) => {
    const current = dataRef.current,
      session = current.activeSession;
    if (!session?.draft || session.draft.resolved || !exercise) return;
    const draft = solved ? submitAnswer(exercise, session.draft) : {
      ...session.draft,
      resolved: true,
      feedback: 'Vamos rever com calma'
    };
    if (!draft.resolved) {
      draftChange(draft);
      requestAnimationFrame(() => document.getElementById(`field-${draft.wrongField}`)?.scrollIntoView?.({
        block: 'center',
        behavior: 'smooth'
      }));
      return;
    }
    const nextSession = {
      ...session,
      draft
    };
    const attempt = concludeAttempt(freshId(), nextSession, exercise, Date.now(), solved);
    nextSession.entries = nextSession.entries.map((e, i) => i === nextSession.entries.length - 1 ? {
      ...e,
      outcome: attempt.outcome
    } : e);
    commit({
      ...current,
      activeSession: nextSession,
      attempts: [...current.attempts, attempt]
    });
  };
  const next = () => {
    const current = dataRef.current;
    if (!current.activeSession) return;
    commit({
      ...current,
      activeSession: advanceSession(current.activeSession, current.attempts, current.reports, Date.now())
    });
    window.scrollTo?.(0, 0);
  };
  const start = () => {
    const previous = dataRef.current;
    const topic = previous.packs.some(p => p.propositions.some(idea => idea.topic === previous.settings.topic)) ? previous.settings.topic : '';
    const current = { ...previous, settings: { ...previous.settings, topic } };
    commit({
      ...current,
      activeSession: advanceSession(newSession(freshId(), current), current.attempts, current.reports, Date.now())
    });
    go('exercise');
  };
  const installPack = (p: Pack) => {
    const current = dataRef.current;
    commit({
      ...current,
      packs: [...current.packs.filter(x => x.id !== p.id), p]
    });
    setPendingPack(null);
    setMessage('Pacote instalado. Seu histórico foi mantido.');
  };
  const importPack = async (file?: File) => {
    if (!file) return;
    setErrors([]);
    setMessage('');
    try {
      const value = await readJson(file),
        validation = validatePack(value);
      if (validation.length) {
        setErrors(validation);
        return;
      }
      const p = value as Pack,
        old = dataRef.current.packs.find(x => x.id === p.id);
      if (old && p.version < old.version) setPendingPack(p);else installPack(p);
    } catch {
      setErrors([{
        path: '$',
        message: 'Não foi possível ler este JSON.'
      }]);
    }
  };
  const importBackup = async (file?: File) => {
    if (!file) return;
    setErrors([]);
    try {
      const value = await readJson(file),
        validation = validateBackup(value);
      if (validation.length) {
        setErrors(validation);
        return;
      }
      setPendingBackup(value);
    } catch {
      setErrors([{
        path: '$',
        message: 'Não foi possível ler este JSON.'
      }]);
    }
  };
  const restore = async () => {
    if (!pendingBackup || !dbRef.current) return;
    try {
      await queue.current;
      const restored = await restoreBackup(dbRef.current, pendingBackup);
      dataRef.current = restored;
      setData(restored);
      setPendingBackup(null);
      setMessage('Backup restaurado.');
    } catch (e) {
      setMessage(`Restauração não concluída: ${String(e)}`);
    }
  };
  const recordBackup = (at: number) => {
    commit({
      ...dataRef.current,
      settings: {
        ...dataRef.current.settings,
        lastBackupAt: at
      }
    });
    setPendingDownloadAt(null);
    setMessage('Backup exportado. Guarde o arquivo em um lugar seguro.');
  };
  const exportBackup = async () => {
    try {
      const current = dataRef.current,
        at = Date.now();
      const backup = buildBackup({
        ...current,
        settings: {
          ...current.settings,
          lastBackupAt: at
        }
      }, at);
      const result = await exportFile(new File([JSON.stringify(backup, null, 2)], `gatinha-droid-${new Date(at).toISOString().slice(0, 10)}.json`, {
        type: 'application/json'
      }));
      if (result === 'shared') recordBackup(at);else if (result === 'downloaded') {
        setPendingDownloadAt(at);
        setMessage('O download foi iniciado. Confirme abaixo se conseguiu guardar o arquivo.');
      }
    } catch (e) {
      setMessage(`Não foi possível exportar: ${String(e)}`);
    }
  };
  if (!loaded) return <main class="loading"><h1>Gatinha Droid</h1><p>Preparando seu espaço…</p></main>;
  const active = !!s && !s.ended;
  return <div class="app-shell"><header class="app-header"><a class="brand" href="#home" aria-label="Gatinha Droid, início"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 18 7 5l11 8h4l11-8-1 13c8 20-32 20-24 0Z" /><path d="M3 25h9l3-5 4 12 4-15 4 8h10" /></svg><span>Gatinha Droid</span></a><span class="offline-label">Seu estudo, aqui.</span></header>
 <nav aria-label="Principal">{([['home', 'Início'], ['progress', 'Progresso'], ['content', 'Conteúdo'], ['backup', 'Backup']] as const).map(([id, label]) => <a href={`#${id}`} aria-current={screen === id ? 'page' : undefined}>{label}</a>)}</nav>
 {storageError && <div class="feedback error" role="alert">{storageError}</div>}
 {waiting && <div class="update-banner"><span>Nova versão disponível</span><button disabled={active && !!d && !d.resolved} onClick={() => {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
          once: true
        });
        waiting.waiting?.postMessage('SKIP_WAITING');
      }}>Atualizar</button>{active && !!d && !d.resolved && <span class="small">Disponível após concluir este exercício.</span>}</div>}
 <main id="main">
 {message && <p class="feedback" role="status">{message}</p>}
 {pendingDownloadAt !== null && <div class="confirm-panel"><p>Conseguiu guardar o arquivo de backup? O navegador não informa se um download foi cancelado.</p><button onClick={() => recordBackup(pendingDownloadAt)}>Sim, guardei o arquivo</button><button class="text-button" onClick={() => {
          setPendingDownloadAt(null);
          setMessage('O backup anterior foi mantido. Você pode tentar exportar de novo.');
        }}>Não consegui</button></div>}
 {screen === 'home' && <><div class={data.packs.length || active ? "home-intro compact" : "home-intro"}><h1>Pense com calma.<br /><span>Faça conexões.</span></h1>{!data.packs.length && !active && <p>Exercícios para entender, comparar e juntar ideias.</p>}</div>
 {data.packs.length || active ? <><p class="due-note">{dueCount === 0 ? 'Nenhuma ideia com revisão marcada para hoje.' : `${dueCount} ${dueCount === 1 ? 'ideia volta' : 'ideias voltam'} para revisão hoje.`}</p><button class="primary start" disabled={!dbRef.current} onClick={() => active ? go('exercise') : start()}>{active ? 'Continuar' : 'Começar'}<span aria-hidden="true"> →</span></button>{active && <p class="small">Sua sessão e suas respostas estão guardadas neste aparelho.</p>}<div class="session-options"><label for="length">Tamanho da próxima sessão</label><select id="length" value={data.settings.sessionLength} onChange={ev => commit({
              ...dataRef.current,
              settings: {
                ...dataRef.current.settings,
                sessionLength: Number(ev.currentTarget.value) as 5 | 10 | 15
              }
            })}>{SESSION_LENGTHS.map(n => <option value={n}>{n} exercícios</option>)}</select><label for="topic">Assuntos</label><select id="topic" value={data.settings.topic} onChange={ev => commit({
              ...dataRef.current,
              settings: {
                ...dataRef.current.settings,
                topic: ev.currentTarget.value
              }
            })}><option value="">Tudo misturado</option>{[...new Set(data.packs.flatMap(p => p.propositions.map(x => x.topic)))].sort().map(t => <option value={t}>{t}</option>)}</select><p class="small">Misturar assuntos ajuda a reconhecer qual ideia usar.</p></div></> : <section class="empty-state"><h2>Vamos preparar seu caderno</h2><p>Importe um pacote de estudo ou conheça o formato com {demo.exercises.length} exercícios de demonstração.</p><button class="primary" disabled={!dbRef.current} onClick={() => installPack(demo as Pack)}>Carregar demonstração</button><a class="button secondary" href="#content">Importar meu pacote</a></section>}
 {data.packs.some(p => p.id === demo.id && p.version < demo.version) && <aside class="install-tip"><p>Há exercícios de demonstração novos, com casos clínicos.</p><button class="text-button" onClick={() => installPack(demo as Pack)}>Atualizar demonstração</button></aside>}
 <p class="study-note">Sessões curtas em dias diferentes fixam mais do que uma longa na véspera.</p>
 {backupReminder && <p class="backup-reminder">Há respostas novas desde o último backup. <a href="#backup">Guardar uma cópia</a></p>}
 {installTip && !data.settings.installDismissed && <aside class="install-tip"><p>Para ter este espaço na tela inicial: <strong>Compartilhar &gt; Adicionar à Tela de Início</strong>.</p><button class="text-button" onClick={() => commit({
            ...dataRef.current,
            settings: {
              ...dataRef.current.settings,
              installDismissed: true
            }
          })}>Entendi</button></aside>}</>}
 {screen === 'exercise' && (s?.ended ? <SessionEnd data={data} /> : s && pack && exercise ? <ExerciseScreen key={`${s.id}/${pack.id}/${exercise.id}`} session={s} pack={pack} exercise={exercise} onDraft={draftChange} onSubmit={() => conclude(true)} onGiveUp={() => conclude(false)} onNext={next} reported={data.reports.some(r => r.suspended && r.packId === pack.id && r.exerciseId === exercise.id)} onReport={note => {
        const current = dataRef.current;
        commit({
          ...current,
          reports: [...current.reports, {
            id: freshId(),
            packId: pack.id,
            exerciseId: exercise.id,
            note,
            at: Date.now(),
            suspended: true
          }]
        });
      }} /> : <><h1>Sua próxima sessão</h1><p>Comece pelo início para escolher seus exercícios.</p><a class="button primary" href="#home">Ir para o início</a></>)}
 {screen === 'progress' && <><span class="eyebrow">O que já ganhou forma</span><h1>Suas ideias</h1><p>Uma habilidade aparece quando você a demonstra em exercícios diferentes. Cada modo tem seu próprio caminho.</p>{!data.packs.length && <p>Importe um pacote em <a href="#content">Conteúdo</a> para ver as ideias aqui.</p>}{[...new Set(data.packs.flatMap(p => p.propositions.map(x => x.topic)))].sort().map(topic => <section class="topic-section" key={topic}><h2>{topic}</h2>{data.packs.flatMap(pack => pack.propositions.filter(p => p.topic === topic).map(p => {
            const state = progress.get(propositionKey(pack.id, p.id))!;
            return <article class="idea-row" key={propositionKey(pack.id, p.id)}>{pack.demo && <span class="demo-label">Exemplo, não estudar</span>}<RichText text={p.text} /><ul class="abilities">{MODES.map((m, i) => <li>{state.modes[m].demonstrated ? '✓' : '○'} {['Lembrar', 'Distinguir', 'Combinar'][i]}<span class="sr-only">: {state.modes[m].demonstrated ? 'demonstrado' : 'a demonstrar'}</span></li>)}</ul><p class="small">{state.dueAt === undefined ? 'Ainda não praticada' : state.dueAt <= now ? 'Revisão disponível hoje' : `Volta em ${dateLabel(state.dueAt)}`}</p></article>;
          }))}</section>)}</>}
 {screen === 'content' && <><span class="eyebrow">Seu caderno local</span><h1>Conteúdo</h1><p>Atualizar um pacote preserva suas tentativas. O conteúdo importado fica apenas neste aparelho.</p><input class="sr-only" ref={importRef} type="file" accept=".json,application/json" aria-label="Arquivo do pacote" onChange={ev => {
          void importPack(ev.currentTarget.files?.[0]);
          ev.currentTarget.value = '';
        }} /><button class="primary" onClick={() => importRef.current?.click()} disabled={!dbRef.current}>Importar pacote .json</button><Errors errors={errors} />
 {pendingPack && <div class="confirm-panel"><p>A versão {pendingPack.version} é anterior à versão instalada. Deseja instalar a versão mais antiga?</p><button onClick={() => installPack(pendingPack)}>Instalar versão anterior</button><button class="text-button" onClick={() => setPendingPack(null)}>Cancelar</button></div>}
 <h2>Pacotes instalados</h2>{!data.packs.length && <p>Nenhum pacote instalado. <button class="text-button" onClick={() => installPack(demo as Pack)}>Carregar demonstração</button></p>}{data.packs.map(p => <article class="pack-row" key={p.id}><div><h3>{p.title}</h3><p class="small">Versão {p.version} · {p.exercises.length} exercícios · {p.propositions.length} ideias</p>{p.demo && <span class="demo-label">Exemplo, não estudar</span>}</div><button class="text-button" onClick={() => setRemoveId(p.id)}>Remover</button>{removeId === p.id && <div class="confirm-panel"><p>Remover {p.title}? Seu histórico e a sessão em andamento serão mantidos.</p><button onClick={() => {
              commit({
                ...dataRef.current,
                packs: dataRef.current.packs.filter(x => x.id !== p.id)
              });
              setRemoveId(null);
            }}>Sim, remover pacote</button><button class="text-button" onClick={() => setRemoveId(null)}>Cancelar</button></div>}</article>)}
 <h2>Exercícios suspensos</h2>{!data.reports.some(r => r.suspended) && <p>Nenhum exercício suspenso.</p>}{data.reports.filter(r => r.suspended).map(r => <article class="report-row" key={r.id}><h3>{r.packId} / {r.exerciseId}</h3><p>{r.note || 'Sem observação.'}</p><button class="secondary" onClick={() => commit({
            ...dataRef.current,
            reports: dataRef.current.reports.map(x => x.packId === r.packId && x.exerciseId === r.exerciseId ? {
              ...x,
              suspended: false
            } : x)
          })}>Reativar exercício</button></article>)}
 <button class="secondary" disabled={!data.reports.length} onClick={async () => {
          try {
            const text = dataRef.current.reports.map(r => `${new Date(r.at).toISOString()} | ${r.packId}/${r.exerciseId} | ${r.suspended ? 'suspenso' : 'reativado'}\n${r.note}`).join('\n\n');
            await exportFile(new File([text], 'gatinha-droid-relatorios.txt', {
              type: 'text/plain'
            }));
          } catch (e) {
            setMessage(`Não foi possível exportar: ${String(e)}`);
          }
        }}>Exportar relatórios como texto</button></>}
 {screen === 'backup' && <><span class="eyebrow">Uma cópia para cuidar do seu estudo</span><h1>Backup</h1><p>Seus pacotes, tentativas, relatórios, preferências e a sessão em andamento cabem em um único arquivo.</p><button class="primary" onClick={exportBackup}>Exportar tudo</button><p class="small">{data.settings.lastBackupAt ? `Último backup: ${dateLabel(data.settings.lastBackupAt)}.` : 'Você ainda não exportou um backup.'}</p><section class="backup-section"><h2>Restaurar uma cópia</h2><p>A restauração substitui todos os dados deste aparelho. O arquivo inteiro é validado antes de qualquer mudança.</p><input class="sr-only" ref={backupRef} type="file" accept=".json,application/json" aria-label="Arquivo do backup" onChange={ev => {
            void importBackup(ev.currentTarget.files?.[0]);
            ev.currentTarget.value = '';
          }} /><button class="secondary" onClick={() => backupRef.current?.click()} disabled={!dbRef.current}>Escolher backup .json</button><Errors errors={errors} />{pendingBackup !== null && <div class="confirm-panel"><p>O backup é válido. Substituir todos os dados atuais por esta cópia?</p><button onClick={restore}>Sim, restaurar e substituir</button><button class="text-button" onClick={() => setPendingBackup(null)}>Cancelar</button></div>}</section><section class="backup-section"><h2>Neste aparelho</h2><p>{persisted === null ? 'Armazenamento persistente não informado pelo navegador.' : persisted ? 'Armazenamento persistente concedido pelo navegador.' : 'Armazenamento persistente não concedido pelo navegador.'}</p><p class="small">Limpar os dados do navegador ou remover o app pode apagar seu estudo. Guarde backups fora deste aparelho.</p><p class="small">Sem conta, sem servidor e sem IA no app. Tudo funciona offline depois do primeiro carregamento.</p></section></>}
 </main></div>;
}
function SessionEnd({
  data
}: {
  data: AppData;
}) {
  const s = data.activeSession!,
    attempts = data.attempts.filter(a => a.sessionId === s.id),
    progress = deriveProgress(s.packs, data.attempts),
    keys = [...new Set(attempts.flatMap(a => a.targets.map(t => propositionKey(a.packId, t))))];
  return <section class="session-end"><span class="eyebrow">Por hoje, um passo dado</span><h1>Sessão concluída</h1><p>{attempts.length} exercícios{attempts.length < s.length ? ' · os exercícios disponíveis terminaram por aqui.' : '.'}</p><dl class="summary-counts">{([['clean', 'Sozinha'], ['assisted', 'Com ajuda'], ['missed', 'A rever']] as const).map(([outcome, label]) => <div><dt>{label}</dt><dd>{attempts.filter(a => a.outcome === outcome).length}</dd></div>)}</dl><h2>Quando as ideias voltam</h2>{keys.map(key => {
      const p = progress.get(key),
        pack = s.packs.find(x => key.startsWith(`${x.id}/`)),
        prop = pack?.propositions.find(x => propositionKey(pack.id, x.id) === key);
      return <div class="return-row" key={key}><p>{prop?.text ?? key}</p><span>{p?.dueAt ? dateLabel(p.dueAt) : 'Na próxima prática'}</span></div>;
    })}<a class="button primary" href="#home">Voltar ao início</a></section>;
}
