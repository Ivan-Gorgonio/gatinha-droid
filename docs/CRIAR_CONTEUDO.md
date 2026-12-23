# Como criar um pacote de exercícios

Roteiro para o Claude (ou outra IA) gerar conteúdo a partir de um material.
Pedido típico: "crie exercícios de <tema> a partir de <arquivo>".
Formato do arquivo: [FORMATO_PACOTE.md](FORMATO_PACOTE.md).

## Antes de começar
- Use só material que a pessoa pode usar: slides com aval do professor, livros próprios ou
  da biblioteca (respeitando as regras da plataforma), fontes com licença aberta. Na dúvida, pergunte.
- **O que não estiver no material não entra.** Não complete lacunas com conhecimento próprio;
  liste-as no fim.

## Passos
1. **Extrair o texto:** `python tools/extract_source.py <arquivo> <idDaFonte>`.
   Se avisar que o arquivo é escaneado, faça OCR antes. Não gere itens de texto ilegível.
2. **Escolher o recorte:** um tema por pacote, de 5 a 12 proposições.
3. **Escrever as proposições:** uma afirmação por item, com a condição em que vale e do que depende.
   Guarde trecho e página de cada uma.
4. **Criar os exercícios.** Por proposição:
   - pelo menos 3 de `recall`, com `cueClass` diferentes (dois para demonstrar, um para o reteste);
   - pelo menos 1 de `discrimination`, contra o que se confunde com ela;
   - no pacote, alguns de `composition`, juntando 2 ou mais proposições.
5. **Resolver e atacar cada exercício** (lista abaixo). Descarte o que não passar.
6. **Validar:** `npm run pack:check -- conteudo/pacotes/<id>.json`. Corrija todos os erros.
7. **Segunda leitura, partindo do zero:** para cada item, leia só o trecho citado e responda:
   ele sustenta mesmo o gabarito? O validador só prova que o trecho existe. Se não sustenta, apague o item.
8. **Entregar** o `.json`, com um resumo: quantos itens, o que foi descartado e o que o material não cobre.

## Como deve ser um exercício
- Uma situação que exija perceber qual ideia usar. O enunciado nunca diz o conceito nem o método.
- Prefira prever consequências ("o que sobe, desce ou não muda?") a pedir definições.
- Nos níveis 1 e 2, curto: poucas decisões importantes, conta simples, nenhum dado inútil.
- Diga em relação a quê e em que momento ("minutos depois, em relação ao repouso").
  Em fisiologia, a resposta muda com o tempo.
- Mudar a situação é mudar a pista, não só os números.
- Variações úteis: dar o resultado e pedir a causa; dois casos quase iguais; tirar uma condição e perguntar o que falha.
- Em discriminação, o par precisa ter pelo menos uma resposta diferente.
- Diagnóstico de doença só se o material tratar dela; no ciclo básico, pergunte pelo mecanismo.

## Dificuldade: misture os níveis
A sessão alterna um exercício no nível dela com um difícil. O pacote precisa ter os três:

| Nível | O que é | Tamanho do enunciado |
|---|---|---|
| 1 | Uma ideia, uma decisão. Usado depois de um erro. | até 40 palavras |
| 2 | Uma ideia em situação menos óbvia, ou dois casos quase iguais. | 25 a 60 palavras |
| 3 | **Caso clínico**: juntar dados, separar causa de resposta, notar o que engana. | 45 a 130 palavras |

Meta por pacote: cerca de 20% no nível 1, 40% no nível 2 e 40% no nível 3.

Um caso clínico de nível 3 tem:
- idade, queixa, tempo de evolução, exame físico e exames com valor de referência;
- 3 a 5 perguntas, com pelo menos uma sobre o **mecanismo** e uma do tipo "e se?" (tratamento, mudança de condição);
- pelo menos um dado que engana ou que não ajuda a separar as hipóteses;
- dificuldade que vem do raciocínio, nunca de conta trabalhosa, sigla sem explicação ou doença que o material não cobre.

Confira a coerência dos números (por exemplo, pH, CO₂ e bicarbonato entre si).

Em múltipla escolha, cada opção errada é um engano plausível e a posição da certa varia.

## Anatomia com figuras
Três formatos, misturados: **tocar na estrutura** (`point`), **nomear a marcada** (`figure.marker` + campo `text`)
e **múltipla escolha**. Nos níveis 2 e 3, a figura serve ao raciocínio: "qual nervo foi lesado?", nunca só "onde fica X?".

- Figura sem nomes escritos nas estruturas; o texto alternativo também não entrega respostas.
- Use só desenho próprio, imagem de licença livre ou figura do material dela. Registre autor, fonte e licença em `credit`.
  Livros comerciais (Sobotta, Moore, Kenhub) não entram em pacote publicado no site.
- As opções de toque incluem as confusões reais: vizinhas, mesma função, lado oposto.
- Confira cada ponto **por cima da imagem**, em tela de celular, antes de entregar.
- Em caso clínico, pergunte pelo que foi **poupado**: é o que localiza a lesão.

## Dicas (até 6, uma ideia por dica)
1. Onde olhar no enunciado.
2. Que padrão há ali.
3. Que família de ideias serve.
4. O nome da ideia.
5. Como aplicá-la.
6. A etapa resolvida.

As 3 primeiras não podem citar o conceito: do 4º nível em diante o app conta como "a rever".

## Erros previstos
Cada `mistake` corresponde a um raciocínio errado que alguém teria de verdade. O texto aponta
o ponto a rever, de preferência com uma pergunta, sem entregar a resposta.

## Lista de checagem por exercício
- [ ] Resolvi sem olhar o gabarito e cheguei ao mesmo resultado.
- [ ] Não dá para acertar sem usar a proposição-alvo.
- [ ] Só há uma resposta defensável; as condições necessárias estão no enunciado.
- [ ] Nada exige conhecimento fora do material.
- [ ] O trecho citado sustenta a resposta.
- [ ] Enunciado e dicas iniciais não entregam o conceito.

## Atualizar um pacote
Mantenha o `id` do pacote, das proposições e dos exercícios, e aumente `version`: o progresso é preservado.
Se um exercício mudar de sentido, dê um `id` novo. Trate primeiro os itens reportados no app.
