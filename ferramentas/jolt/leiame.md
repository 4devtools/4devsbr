# JOLT Transform

Página: https://4devsbr.com.br/ferramentas/jolt/

Reimplementação em JavaScript da biblioteca Java [JOLT](https://github.com/bazaarvoice/jolt) (versão 0.1.8, a mesma linha usada pelo conector JOLT V2 da Digibee). Tudo roda no navegador: a spec e o JSON não saem da máquina.

## Arquivos

- `jolt.js`: motor, sem dependências. Funciona no navegador (`window.Jolt`) e no Node (`require`).
  - `Jolt.transform(specTexto, entradaTexto, opcoes)` devolve `{ output, text, steps }`.
  - `Jolt.chainr(spec)` monta a cadeia. `transform(input, contexto, aoPasso)` chama `aoPasso` depois de cada operação.
  - `Jolt.parse` / `Jolt.stringify` leem e escrevem JSON. Os comentários `//` e `/* */` são aceitos, como no Jackson.
- `jolt-ui.js`: interface. Inclui editores (Ace, com textarea de reserva), abas, transformação ao digitar, passo a passo, exemplos, link de compartilhamento, arquivos e download.
- `exemplos.js`: exemplos do seletor (`window.JOLT_EXEMPLOS`). Também podem ser abertos pelo endereço, por exemplo `#inception` ou `#textos`.
- `jolt.css`: estilos da página (complementa `/css/site.css`).

## Operações

`shift`, `default`, `remove`, `cardinality`, `sort`, `modify-overwrite-beta`, `modify-default-beta` e `modify-define-beta`, com todas as funções do Modifier (`toUpper`, `concat`, `split`, `divideAndRound`, `squashNulls`, `recursivelySquashNulls`, `firstElement`, `size` etc.).

## Fidelidade ao Java

O motor segue o código-fonte da biblioteca. Isso inclui os detalhes que mudam a saída:

- Tipos numéricos: Integer, Long (`JLong`), Double (`JDouble`) e BigInteger. Por exemplo, `toDouble` de `5` resulta em `5.0`, e números grandes viram notação `1.5E7` em `toString`.
- `toString` de listas e mapas no formato do Java (`[a, b]`, `{k=v}`).
- `split` com a semântica de `String.split` e regex Java.
- Ordem de chaves de `LinkedHashMap`, e a ordem de `HashMap`/`HashSet` onde o Java usa (calculada pelo `hashCode`).
- Mensagens e tipos de erro, incluindo o encapsulamento do Chainr (`... at index:N.`).
- Comportamentos estranhos que o Java também tem, por exemplo o NPE do `cardinality` com duas chaves calculadas.

Diferença conhecida: no `default`, quando várias chaves com curinga se aplicam, o Java escolhe a ordem pelo *identity hash* dos objetos, que muda a cada execução da JVM. Nesses casos o resultado tem as mesmas chaves e valores, mas a ordem pode ser outra.

## Como foi testado

Testes diferenciais contra os jars oficiais (`jolt-core` e `json-utils` 0.1.8), com um programa Java que roda o Chainr e compara a saída com a do `jolt.js`:

- 211 casos dos testes oficiais da biblioteca: todos iguais, exceto 4 com a diferença de ordem do `default` descrita acima.
- 72 casos extras de funções e situações de borda: todos iguais.
- 9000 specs e entradas geradas ao acaso: só aparece a mesma diferença de ordem do `default`, e os tipos de erro batem.
- Os 14 exemplos da página: todos iguais.

## Armazenamento no navegador

- `jolt-tabs`: abas abertas (nome, entrada e spec).
- `jolt-prefs`: transformar ao digitar, ordenar a saída e visão escolhida (resultado ou passo a passo).

## Link de compartilhamento

O conteúdo da aba vai no próprio endereço. `#z=` traz o JSON compactado com `deflate-raw` em base64url. `#j=` traz o JSON sem compressão, usado quando o navegador não tem `CompressionStream`. Nada é enviado a um servidor.
