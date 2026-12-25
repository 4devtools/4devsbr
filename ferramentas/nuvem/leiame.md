# Nuvem de palavras ao vivo

Página: https://4devsbr.com.br/ferramentas/nuvem/ (convite: `?sala=CODIGO`)

- `nuvem.js`: sala (PeerJS), telas do organizador e do participante.
- `nuvem-layout.js`: posição das palavras, encaixadas pelo contorno das letras. O resultado é igual para as mesmas palavras no mesmo aparelho.
- `/js/lib/qrcode.js`: QR Code (qrcode-generator 1.4.4, MIT).

## Regras

- O aparelho do organizador é o servidor da sala: confere tempo, limite por pessoa e repetição. Ele precisa ficar com a página aberta; se recarregar, a sala volta (endereço `?dono=CODIGO`; noutro navegador esse endereço entra como participante).
- "Fechar sala" desliga os participantes, mas não apaga: ela fica em "Minhas salas" (as 50 mais recentes).
- A tela da sala cabe na janela (`--alt`, calculado em `caber()`); quem rola é a coluna do lado.
- O participante só recebe a nuvem quando a sala encerra. Antes disso ela aparece só na tela do organizador.
- Espaço, vírgula e ponto e vírgula separam as palavras. De 2 a 3 palavras entre aspas contam como uma; mais de 3 é recusado.
- Palavras que mudam só em maiúsculas ou acentos somam. Palavra retirada pelo organizador fica bloqueada até apagar tudo.
- Com a sala aberta, o participante exclui as próprias palavras no ×: sai só a resposta dele e a vaga volta.
- A barra mostra o tempo restante sobre o tempo total ("+1 minuto" aumenta os dois). Sem limite de tempo, não há barra.
- O participante não manda nome; o aparelho é identificado por um código aleatório, para contar o limite.

localStorage: `nuvem-sala-CODIGO` (uma por sala do organizador) e `nuvem-pid` (código do aparelho).
