# Trilha

Jogo de Trilha (moinho / *nine men's morris*) para duas pessoas, cada uma no seu celular.

- Acesse `/jogos/trilha/` (o endereço antigo `/trilha/` redireciona para cá) e toque em **Criar sala**. Compartilhe o link ou o código de 5 letras.
- O outro jogador abre o link (ou digita o código e toca em **Entrar na sala**).
- Também há o modo **Jogar no mesmo celular**.

Também há o modo **contra o computador** (fácil, médio e difícil).

Usa o kit comum (`../comum/kit.js`): sala online com PeerJS, mesmo celular, computador, cronômetro, ranking e o
botão **“Esse apelido é meu!”**. A página só tem as regras, o computador e o desenho do tabuleiro.
As cores trocam a cada partida: quem começa fica com as brancas (`brancas` = lugar das brancas).

## Firestore (jogadores, histórico e placar)

Projeto Firebase `many-data-mrf-202612`, banco `(default)`, login anônimo. As jogadas continuam indo direto entre
os celulares (PeerJS); o Firestore só guarda:

```
jogos/trilha/jogadores/{uid}   apelido, avatar, pontos, vitorias, empates, derrotas, partidas, cpuVitorias, cpuDerrotas, cpu.{nivel}
jogos/trilha/partidas/{id}     modo, nivel, jogadores, uids, vencedores, lances, hist, brancas, regras, inicio, fim, duracaoSeg
                               (partidas antigas: vencedor, placar)
jogos/trilha/salas/{CODIGO}    jogadores, uids, regras, vitorias, partidas, expiraEm
```

`hist` usa notação compacta: `p5` colocou no ponto 5, `m3-4` moveu de 3 para 4, `r9` removeu a peça do ponto 9.
As regras de segurança estão em `../firestore.rules` (valem para todos os jogos) (colar em Firestore → Regras). Para apagar salas antigas
automaticamente, crie uma política de TTL no grupo de coleções `salas`, campo `expiraEm`.
