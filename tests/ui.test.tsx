// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { App } from '../src/ui/App';
import { RichText } from '../src/ui/RichText';
import { openDatabase, readData, saveData } from '../src/storage/db';
import { dataFor } from './fixtures';
import { buildBackup } from '../src/core/backup';
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {}
  }));
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = vi.fn();
  location.hash = '#home';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function seed() {
  const db = await openDatabase();
  await saveData(db, dataFor());
  return db;
}
const click = (label: string) => fireEvent.click(screen.getByRole('button', {
  name: label
}));
describe('exercise flow and recovery', () => {
  it('requires fields/confidence, saves reasoning, blocks unchanged errors, keeps hints, resolves only on action', async () => {
    const db = await seed();
    render(<App />);
    await screen.findByRole('button', {
      name: 'Começar'
    });
    click('Começar');
    await screen.findByRole('heading', {
      name: 'Exercício'
    });
    expect(screen.queryByText('Ideia a')).toBeNull();
    expect((screen.getByRole('button', {
      name: 'Conferir'
    }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.input(screen.getByLabelText(/Como você pensou/), {
      target: {
        value: 'A pressão caiu; pensei na resposta do coração.'
      }
    });
    click('Frequência cardíaca: diminui');
    click('Resistência dos vasos periféricos: aumenta');
    click('Tenho certeza');
    click('Conferir');
    await screen.findByText(/Ainda não está certo/);
    expect((screen.getByRole('button', {
      name: 'Conferir'
    }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', {
      name: 'Chutei'
    }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('heading', {
      name: 'Respostas'
    })).toBeNull();
    click('Pedir uma dica 0/5');
    await screen.findByText('Dica 1');
    click('Pedir uma dica 1/5');
    expect(screen.getByText('Dica 1')).toBeTruthy();
    expect(screen.getByText('Dica 2')).toBeTruthy();
    click('Frequência cardíaca: aumenta');
    click('Conferir');
    await screen.findByRole('heading', {
      name: 'Respostas'
    });
    expect(screen.getByRole('status').textContent).toBe('Certo');
    expect(screen.getByText('A pressão caiu; pensei na resposta do coração.')).toBeTruthy();
    expect(screen.getByRole('button', {
      name: 'Próximo'
    })).toBeTruthy();
    await waitFor(async () => {
      const saved = await readData(db);
      expect(saved.attempts).toHaveLength(1);
      expect(saved.attempts[0].outcome).toBe('assisted');
      expect(saved.attempts[0].overconfident).toBe(true);
      expect(saved.attempts[0].hintsUsed).toBe(2);
    });
    fireEvent.click(screen.getByRole('checkbox', {
      name: 'A pressão caiu, e isso é detectado em segundos.'
    }));
    click('Reportar erro');
    fireEvent.input(screen.getByLabelText('O que você percebeu? (opcional)'), {
      target: {
        value: 'Conferir a formulação.'
      }
    });
    click('Enviar para meus relatórios');
    await waitFor(async () => expect((await readData(db)).reports[0]?.suspended).toBe(true));
    click('Próximo');
    await waitFor(async () => expect((await readData(db)).activeSession?.entries).toHaveLength(2));
    expect(screen.getByRole('heading', {
      name: 'Exercício'
    })).toBeTruthy();
    db.close();
  });
  it('resumes partial answers, confidence, hints, first wrong answer and a resolution without duplicating attempts', async () => {
    const db = await seed();
    const view = render(<App />);
    await screen.findByRole('button', {
      name: 'Começar'
    });
    click('Começar');
    await screen.findByRole('heading', {
      name: 'Exercício'
    });
    fireEvent.input(screen.getByLabelText(/Como você pensou/), {
      target: {
        value: 'Meu rascunho persistido'
      }
    });
    click('Frequência cardíaca: diminui');
    click('Resistência dos vasos periféricos: aumenta');
    click('Acho que sim');
    click('Conferir');
    click('Pedir uma dica 0/5');
    await waitFor(async () => {
      const saved = await readData(db);
      expect(saved.activeSession?.draft?.hintsUsed).toBe(1);
      expect(saved.activeSession?.draft?.firstAnswer).toEqual({
        fc: 'down',
        rvp: 'up'
      });
    });
    view.unmount();
    location.hash = '#home';
    const resumed = render(<App />);
    await screen.findByRole('button', {
      name: 'Continuar'
    });
    click('Continuar');
    await screen.findByRole('heading', {
      name: 'Exercício'
    });
    expect((screen.getByLabelText(/Como você pensou/) as HTMLTextAreaElement).value).toBe('Meu rascunho persistido');
    expect(screen.getByRole('button', {
      name: 'Frequência cardíaca: diminui'
    }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Dica 1')).toBeTruthy();
    expect((screen.getByRole('button', {
      name: 'Acho que sim'
    }) as HTMLButtonElement).disabled).toBe(true);
    click('Frequência cardíaca: aumenta');
    click('Conferir');
    await screen.findByRole('heading', {
      name: 'Respostas'
    });
    await waitFor(async () => expect((await readData(db)).attempts).toHaveLength(1));
    resumed.unmount();
    render(<App />);
    await screen.findByRole('heading', {
      name: 'Respostas'
    });
    expect((await readData(db)).attempts).toHaveLength(1);
    db.close();
  });
  it('give-up confirms lightly, records missed, never auto-advances; report can be reversed', async () => {
    const db = await seed();
    render(<App />);
    await screen.findByRole('button', {
      name: 'Começar'
    });
    click('Começar');
    await screen.findByRole('heading', {
      name: 'Exercício'
    });
    click('Encerrar e ver a resolução');
    expect(screen.queryByRole('heading', {
      name: 'Respostas'
    })).toBeNull();
    click('Sim, ver a resolução');
    await screen.findByRole('heading', {
      name: 'Respostas'
    });
    click('Reportar erro');
    click('Enviar para meus relatórios');
    await waitFor(async () => {
      const saved = await readData(db);
      expect(saved.attempts[0]?.outcome).toBe('missed');
      expect(saved.activeSession?.entries).toHaveLength(1);
      expect(saved.reports[0]?.suspended).toBe(true);
    });
    fireEvent.click(screen.getByRole('link', {
      name: 'Conteúdo'
    }));
    await screen.findByRole('heading', {
      name: 'Conteúdo'
    });
    click('Reativar exercício');
    await waitFor(async () => expect((await readData(db)).reports[0]?.suspended).toBe(false));
    db.close();
  });
  it('renders untrusted HTML as text and only bold as elements', () => {
    const {
      container
    } = render(<RichText text={'<img src=x onerror=alert(1)>\n\n**Seguro**'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('Seguro');
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
  });
  it('does not mark a cancelled share as backup; successful share records the time', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    vi.stubGlobal('navigator', {
      userAgent: 'test',
      canShare: () => true,
      share
    });
    const db = await seed();
    location.hash = '#backup';
    render(<App />);
    await screen.findByRole('button', {
      name: 'Exportar tudo'
    });
    click('Exportar tudo');
    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    expect((await readData(db)).settings.lastBackupAt).toBeUndefined();
    share.mockResolvedValue(undefined);
    click('Exportar tudo');
    await screen.findByText(/Backup exportado/);
    await waitFor(async () => expect((await readData(db)).settings.lastBackupAt).toBeGreaterThan(0));
    db.close();
  });
  it('marks a downloaded backup only after the student confirms saving it', async () => {
    const NativeURL = URL;
    vi.stubGlobal('URL', class extends NativeURL {
      static createObjectURL() {
        return 'blob:local-test';
      }
      static revokeObjectURL() {}
    });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const db = await seed();
    location.hash = '#backup';
    render(<App />);
    await screen.findByRole('button', {
      name: 'Exportar tudo'
    });
    click('Exportar tudo');
    await screen.findByRole('button', {
      name: 'Não consegui'
    });
    expect((await readData(db)).settings.lastBackupAt).toBeUndefined();
    click('Não consegui');
    expect((await readData(db)).settings.lastBackupAt).toBeUndefined();
    click('Exportar tudo');
    await screen.findByRole('button', {
      name: 'Sim, guardei o arquivo'
    });
    click('Sim, guardei o arquivo');
    await waitFor(async () => expect((await readData(db)).settings.lastBackupAt).toBeGreaterThan(0));
    anchorClick.mockRestore();
    db.close();
  });
  it('shows validation errors, warns about a lower version, and confirms backup replacement', async () => {
    const db = await seed();
    const original = await readData(db);
    original.packs[0].version = 2;
    await saveData(db, original);
    location.hash = '#content';
    render(<App />);
    await screen.findByRole('heading', {
      name: 'Conteúdo'
    });
    const upload = async (label: string, value: unknown) => {
      fireEvent.change(screen.getByLabelText(label), {
        target: {
          files: [{
            text: async () => JSON.stringify(value)
          }]
        }
      });
    };
    await upload('Arquivo do pacote', {});
    await screen.findByRole('alert');
    expect(screen.getByText(/formatVersion/)).toBeTruthy();
    await upload('Arquivo do pacote', dataFor().packs[0]);
    await screen.findByText(/anterior à versão instalada/);
    expect((await readData(db)).packs[0].version).toBe(2);
    click('Instalar versão anterior');
    await waitFor(async () => expect((await readData(db)).packs[0].version).toBe(1));
    fireEvent.click(screen.getByRole('link', {
      name: 'Backup'
    }));
    await screen.findByRole('heading', {
      name: 'Backup'
    });
    const restored = dataFor();
    restored.packs[0].title = 'Restaurado';
    await upload('Arquivo do backup', buildBackup(restored, 1000));
    await screen.findByText(/Substituir todos os dados atuais/);
    expect((await readData(db)).packs[0].title).toBe('Teste');
    click('Sim, restaurar e substituir');
    await screen.findByText('Backup restaurado.');
    expect((await readData(db)).packs[0].title).toBe('Restaurado');
    db.close();
  });
});
