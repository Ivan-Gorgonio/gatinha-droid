# Gatinha Droid

PWA de estudo individual, sem conta, servidor ou IA. Interface em português brasileiro.

```sh
npm run dev
npm run build
npm run preview
npm test
npm run pack:check -- src/demo/demo-pack.json
npm run icons
python tools/extract_source.py minha-fonte.pdf fonte-id --out conteudo/fontes
```

O build em `dist/` pode ser servido por HTTPS em uma pasta ou subpasta. O service worker é gerado no build; o modo de desenvolvimento não instala cache offline. Instalação e persistência precisam de HTTPS (ou localhost). Não há dependências externas em tempo de execução além dos arquivos distribuídos.

- `src/core/`: motor puro, contrato, correção, seleção, sessões e backup.
- `src/storage/`: IndexedDB; tentativas anexadas, progresso sempre derivado. A restauração validada é a única operação que substitui o histórico.
- `src/ui/`: telas Preact, renderização segura, claro/escuro e retomada.
- `tools/`: validação com citações, extração, ícones e fonte do service worker.
- `tests/`: motor, conteúdo, armazenamento, backup, interface, extração sintética e cache offline.

Decisões explícitas da v1:

- A sessão alterna: posições pares recebem um exercício de nível 3 (casos), as outras seguem o nível dela. Depois de um erro, o próximo não é difícil. Casos ainda não vistos vêm primeiro.
- Ideias novas começam no nível 2. Exercícios vistos nos últimos 3 dias ficam para depois quando há alternativa.
- “Pistas recentes” são as duas últimas tentativas daquela ideia, em qualquer modo.
- Um erro remove a demonstração do modo; um novo acerto pode restaurá-la com os exercícios distintos já acertados no histórico.
- O primeiro acerto sem ajuda começa no estágio 0, inclusive depois de tentativas com ajuda. Um reteste após erro não avança na mesma sessão, mesmo que ela seja retomada em outro dia; a data de retorno do erro permanece.
- Depois de dois erros consecutivos, a próxima seleção evita todos os exercícios que exercitam aquela ideia. Se só restar essa ideia, a sessão continua com ela em vez de terminar.
- Encerrar antes da primeira submissão registra confiança “Chutei”, sem excesso de confiança.
- A sessão guarda uma cópia dos pacotes para sobreviver a atualizações ou remoções de conteúdo.
- Web Share cancelado não registra backup. Downloads pedem confirmação de que o arquivo foi guardado, pois o navegador não expõe o cancelamento do salvamento.

Os testes de extração criam seus próprios arquivos em pasta temporária. Não usam PDFs da raiz. O contrato em `docs/FORMATO_PACOTE.md` e o pacote de demonstração são preservados.
