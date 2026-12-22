# Formato do pacote de conteúdo (versão 1)

Um pacote é um arquivo `.json` (UTF-8) que o app importa. É o contrato entre quem cria
o conteúdo (no computador) e o app.

```ts
interface Pack {
  formatVersion: 1;
  id: string;            // estável entre versões; [a-z0-9-]+
  title: string;
  version: number;       // inteiro >= 1; aumenta a cada nova edição
  demo?: boolean;        // true: exemplo, dispensa fontes; o app mostra o aviso
  sources: Source[];
  propositions: Proposition[];
  exercises: Exercise[];
}
interface Source { id: string; title: string; kind: 'livro' | 'slides' | 'site' | 'outro'; url?: string }
interface Proposition {
  id: string;            // estável: o progresso é guardado por este id
  text: string;          // uma afirmação precisa, com condição de validade
  topic: string;         // ex.: "Fisiologia cardiovascular"
  dependsOn: string[];   // ids de proposições do mesmo pacote; sem ciclos
}
interface Exercise {
  id: string;            // estável
  targets: string[];     // proposições exercitadas; a primeira é a principal
  mode: 'recall' | 'discrimination' | 'composition';
  difficulty: 1 | 2 | 3;
  cueClass: string;      // tipo de situação; muda a pista, não só os números
  statement: string;     // nunca anuncia a proposição nem o método
  fields: Field[];       // >= 1
  reasoningSteps: string[]; // >= 1; lista para ela comparar com o próprio raciocínio
  hints: string[];       // 1 a 6, da menos à mais reveladora
  mistakes: Mistake[];   // pode ser vazio
  solution: string;
  evidence: Evidence[];  // >= 1 se o pacote não for demo
}
type Field =
  | { id: string; label: string; type: 'direction'; answer: 'up' | 'down' | 'same' }
  | { id: string; label: string; type: 'choice'; options: Option[]; answer: string }
  | { id: string; label: string; type: 'multi'; options: Option[]; answer: string[] }
  | { id: string; label: string; type: 'text'; accepted: string[] };
interface Option { value: string; label: string }
interface Mistake {
  when: Record<string, string>; // idDoCampo -> valor marcado (direction/choice); todos precisam bater
  kind: 'cue-miss' | 'discrimination' | 'execution' | 'structural';
  feedback: string;             // aponta o erro sem entregar a resposta
}
interface Evidence { sourceId: string; page: string; quote: string } // trecho literal
```

## Regras
- Ids únicos dentro de cada lista; toda referência precisa existir; `dependsOn` sem ciclos.
- `answer` precisa existir em `options`; valores de `options` são únicos; `when` só cita campos
  `direction`/`choice` com valores possíveis, e nunca pode coincidir com a resposta certa em todos os campos citados.
- `composition` tem pelo menos 2 `targets`.
- Fora de demo, cada exercício tem `evidence`, e cada `quote` precisa existir na página citada
  do texto extraído da fonte. O validador do computador confere isso; o app confere só a estrutura.
- Textos aceitam parágrafos (linha em branco) e `**negrito**`. Nada de HTML.

## Texto extraído das fontes
`conteudo/fontes/<sourceId>.txt`, com um marcador por página: `=== p. 12 ===`.
A comparação ignora diferenças de espaço, quebras de linha e hifenização de fim de linha.
A pasta `conteudo/` não vai para o repositório nem para a hospedagem.
