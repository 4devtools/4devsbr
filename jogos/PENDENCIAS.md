# Pendências dos jogos

- [x] Usar o conteúdo das publicações do blog (4devsbr.blogspot.com) também nas páginas de jogos do site
      (texto de apresentação/regras em cada jogo e na página /jogos/), para reaproveitar o conteúdo.
- [ ] Definir os títulos das publicações do blog.
- [x] Trilha e Wall Go migrados para o kit comum (com o botão “Esse apelido é meu!”).
- [x] “Como jogar” durante a partida (regrasNoJogo no kit) ligado em todos os jogos, com o howto de cada um revisado.
- [x] Aplicativo instalável “Jogos de Tabuleiro” (página /jogos/) e seletor “🎲 Jogos” dentro dos jogos.
- [x] Velha de Totens: regras revistas com o usuário (altura 3, colocar até 3 de uma vez, N+2 totens, movimento para casa vizinha, empate com duas linhas, botões Confirmar/Cancelar).
- [x] Xadrez (fase 1): regras completas, motor próprio em Web Worker (5 níveis), livro de aberturas com nomes,
      dica/desfazer contra o computador, relógio de partida, Abandonar/Propor empate e ranking resumido no kit.
- [x] Publicar as novas regras do Firestore (`jogos/firestore.rules`: `resumo/ranking` e `resumo/partidas`) no console (conferido: o console está igual ao repositório).
- [x] Xadrez fase 2: análise depois da partida (barra de avaliação, ?? ? ?! !) e rating Elo.
- [x] Xadrez fase 3: desafio do dia (problemas de mate com ranking) e variantes (960, três xeques, rei da colina, handicap).
- [ ] Publicar as regras do Firestore atualizadas (`jogos/firestore.rules`: `r` no ranking e `desafio/{dia}`) no console.
- [ ] Se o online crescer: servidor PeerJS próprio (e TURN) em vez do servidor público gratuito.
- [x] Lista de jogos concluída: Damas, Ludo, Jogo da Velha, Velha de Totens, Quatro em Linha, Reversi, Batalha Naval,
      Pontinhos, Mancala, Gamão e Hex.
- [x] Apelido protegido com e-mail e senha (Firebase Authentication), recuperar senha, apagar conta e dados.
- [x] Console do Firebase configurado (regras, domínio, modelos de e-mail com a URL de ação).
- [x] Bloqueio (corrida com barreiras, 2 a 4 jogadores, computador em 3 níveis, tabuleiro girado online).
- [x] Tangram: sozinho (com recordes), corrida online, corrida contra o computador e revezamento no mesmo celular. Cooperativo e por equipe ficaram de fora (ver `jogos/tangram/leiame.md`).
- [x] Módulo comum de corrida (`comum/corrida.js`), com o Tangram migrado para ele.
- [x] Resta Um: 11 desafios (cruz e triângulos), sozinho com dica, corrida online, contra o computador e revezamento.
- [ ] Sudoku e quebra-cabeças deslizantes (números, imagem, Klotski, engarrafamento) sobre o módulo de corrida.
