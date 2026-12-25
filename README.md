# Marcador de truco

Marcador de truco brasileiro para **um celular só**, em 1x1 ou duplas. É um app web instalável (PWA): abre pelo navegador, ganha ícone na tela inicial e funciona **sem internet**.

- Registro de cada mão em dois toques (Ganhamos/Perdemos, depois 1, 3, 6, 9 ou 12).
- Mão de onze e mão de ferro, partidas até 12, 15, 24 ou 30.
- Lista de duplas ou jogadores, "quem vence fica", ranking da sessão e resumo de todas as sessões.
- Placar grande com o histórico de cada partida, ajuste de placar e mão para continuar uma partida já em andamento.
- Botões de som para provocar (gato, truco, galope, facão, chororô), com opção de usar áudio gravado por vocês.
- Backup: salvar, compartilhar e restaurar um arquivo com todos os dados.

## Onde ficam os dados

Tudo fica **só no celular de cada um**, dentro do navegador (`localStorage` para o jogo e `IndexedDB` para os áudios gravados). Nada vai para servidor nenhum, e este repositório não guarda nomes nem partidas.

Se alguém limpar os dados do navegador, desinstalar o app ou trocar de celular, o histórico some. Por isso existe o **backup** em Ajustes:

- **Salvar backup**: baixa um arquivo `truco-backup-AAAA-MM-DD-HHMM.json` (fica em Downloads).
- **Compartilhar backup**: abre o menu de compartilhar do Android (Drive, WhatsApp para você mesmo etc.), quando o aparelho permite.
- **Restaurar um backup**: escolhe o arquivo, mostra o resumo e pede confirmação antes de substituir o que está no celular. Dá para salvar o atual antes, no mesmo passo.

> **Atenção:** o arquivo de backup tem os nomes dos jogadores. Não coloque backups neste repositório, porque ele é público.

## Publicar no GitHub Pages (uma vez)

Faça pelo computador: o envio de arquivos do GitHub no celular não aceita pastas.

1. Entre em [github.com](https://github.com) com a sua conta.
2. Clique em **New repository**. Dê um nome curto, por exemplo `truco`, deixe **Public** (o GitHub Pages gratuito exige repositório público) e clique em **Create repository**.
3. Na página do repositório vazio, clique no link **uploading an existing file**.
4. Descompacte o `truco-pwa.zip` e arraste **o conteúdo** da pasta (os arquivos `index.html`, `sw.js`, `manifest.webmanifest`, `engine.js`, `README.md`, `CREDITOS.md` e as pastas `fonts`, `icons`, `sons`) para a área de envio. O `index.html` precisa ficar na raiz do repositório, não dentro de outra pasta.
5. Clique em **Commit changes**.
6. Vá em **Settings > Pages**. Em **Build and deployment**, escolha **Source: Deploy from a branch**, **Branch: main** e a pasta **/ (root)**. Clique em **Save**.
7. Espere um ou dois minutos e recarregue a página de Settings > Pages. O endereço aparece no topo, no formato `https://SEU-USUARIO.github.io/truco/`.

O arquivo vazio `.nojekyll` é opcional. Se ele vier junto, o GitHub publica um pouco mais rápido.

## Instalar no celular (cada jogador)

Mande o endereço no WhatsApp. Cada um:

- **Android (Chrome):** abre o link, toca no menu **⋮** e escolhe **Instalar app** (ou **Adicionar à tela inicial**). O botão **Instalar o app neste celular** também aparece em Ajustes quando o Chrome oferece.
- **iPhone (Safari):** abre o link, toca em **Compartilhar** e escolhe **Adicionar à Tela de Início**.

Depois de aberto uma vez com internet, o app funciona offline.

## Publicar uma versão nova

1. Troque o valor de `VERSION` no começo do `sw.js` (por exemplo `2026-12-26.1`). **Sem isso, os celulares não percebem a mudança.**
2. Envie os arquivos alterados para o repositório (Add file > Upload files > Commit changes).
3. Na próxima vez que alguém abrir o app com internet, aparece **"Nova versão do app. Toque para atualizar"**. Os dados não se perdem na atualização.

Se criar um arquivo novo (um som, por exemplo), inclua o caminho dele na lista `FILES` do `sw.js`.

## Estrutura

| Arquivo | O que faz |
| --- | --- |
| `index.html` | Tela, armazenamento, sons, backup e registro do service worker |
| `engine.js` | Regras e pontuação, sem tela (estado = repetir os eventos desde o começo) |
| `sw.js` | Service worker: guarda os arquivos para funcionar offline e cuida das versões |
| `manifest.webmanifest` | Nome, ícones e cores do app instalado |
| `fonts/`, `icons/`, `sons/` | Fontes, ícones e sons que vão junto com o app |
| `CREDITOS.md` | Licenças dos sons e das fontes |

## Testar no computador

O service worker só funciona em `https` ou em `localhost`. Para abrir localmente, rode na pasta do app:

```
npx serve .
```

e abra `http://localhost:3000`.
