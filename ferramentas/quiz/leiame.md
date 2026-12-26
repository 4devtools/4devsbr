# Quiz ao vivo

Página: https://4devsbr.com.br/ferramentas/quiz/ (convite: `?sala=CODIGO`)

- `regras.js`: confere o quiz, pontua e classifica. Sem tela nem rede; no Node, `require` devolve as funções.
- Arquivos: "Abrir arquivo" aceita o `.json` baixado do editor (quiz completo) e um `.txt` escrito à mão (`deTexto()`; só título, perguntas, tempo e pontos). O modelo é o `<pre id="modelo">` do `index.html`, usado também para baixar e copiar.
- `sala.js`: conexão (PeerJS). Só transporta mensagens.
- `quiz.js`: editor, tela do anfitrião e tela do convidado.

## Regras

- O aparelho do anfitrião é o servidor: marca o tempo, corrige e guarda. Ele precisa ficar com a página aberta; se recarregar (`?dono=CODIGO`), a sala volta de onde parou.
- **A resposta certa só vai para o convidado depois que a pergunta fecha** (no ritmo livre, depois que o quiz encerra). O placar também não conta a pergunta aberta, porque a tela costuma estar projetada.
- Ritmo "todos juntos": tempo por pergunta, sem voltar. Ritmo livre: tempo total, vai e volta, e a pessoa entrega.
- Trocar a resposta é opção do quiz; vale o tempo da última. Sem troca, no "todos juntos", a pergunta fecha sozinha quando todos os conectados respondem.
- Rapidez (só no "todos juntos"): de 100% a 50% dos pontos. Mais de uma certa: só pontua quem marca todas as certas e nenhuma errada. Pergunta de 0 ponto não soma, mas conta nos acertos (e no desempate).
- Empate: mais acertos, depois menos tempo.
- O convidado é reconhecido por um código aleatório, que nunca vai para os outros convidados. Duas abas no mesmo navegador contam como duas pessoas.

localStorage: `quiz-q-ID` (cada quiz), `quiz-sala-CODIGO` (até 30 salas, com o resultado), `quiz-eu` (nome e carinha) e `quiz-id`.
