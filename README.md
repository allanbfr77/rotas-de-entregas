# Rotas de Entregas

App para motoboy (feito pro Rio de Janeiro):

- **Rotas:** tira print dos endereços (WhatsApp, app de entrega), o app lê sozinho, monta a ordem que roda menos — com começo e fim escolhidos (ex.: coleta → entregas → casa) — e abre cada parada no Waze.
- **Financeiro:** ganhos por app (iFood, Uber, 99, Eu Entrego, particular), gastos, lucro do dia/semana/mês, quanto sobra por hora rodada e meta diária.
- **Docs:** guarda foto ou PDF da CNH e do documento da moto no celular, pra mostrar em tela cheia (com zoom) mesmo sem internet.
- **KM:** registra os km da jornada pelo GPS. Se o sinal cair (túnel, sem sinal, app fechado), calcula o trecho pelas ruas entre onde o sinal caiu e onde voltou.

Sem IA: a leitura do print é feita no próprio celular (Tesseract), os endereços são achados no mapa aberto (OpenStreetMap / Nominatim / Photon) e o caminho pelas ruas vem do OSRM. Todos os dados ficam guardados só no celular.

## Instalar no celular

1. Abra o link do app no Chrome (Android) ou Safari (iPhone).
2. Android: menu ⋮ → **Instalar app** / **Adicionar à tela inicial**. iPhone: Compartilhar → **Adicionar à Tela de Início**.
3. No Android, depois de instalado, o app aparece na lista do **Compartilhar** de prints do WhatsApp e da galeria.

## App Android (km em segundo plano)

O app Android conta o km também com o Waze aberto ou a tela bloqueada, até você encerrar a jornada (fica uma notificação fixa "contando km").

- Baixe o `RotasDeEntregas.apk` na página **Releases** do repositório (a mais recente) e instale. Se o Android pedir, permita instalar desta fonte.
- A cada envio pro GitHub, o GitHub monta um APK novo sozinho (aba **Actions**, workflow "App Android"). Para atualizar, instale o APK novo por cima: os dados continuam.
- Os dados do app Android ficam separados dos do site no Chrome.
- Se o km parar com a tela bloqueada, tire o app da economia de bateria: Configurações → Apps → Rotas de Entregas → Bateria → **Sem restrições**.

Montar no computador: `npm ci`, `npm run android` e depois `cd android && ./gradlew assembleRelease` (precisa do Android SDK e Java 21).

## Logos dos apps

Por padrão cada app aparece com sua cor e nome. Para usar o logo de verdade, coloque uma imagem quadrada PNG em `logos/` com estes nomes: `ifood.png`, `uber.png`, `99.png`, `euentrego.png`, `particular.png`.

## Publicar (GitHub Pages)

O site é feito de arquivos estáticos, sem build. Em Settings → Pages, escolha a branch `main`, pasta `/ (root)`.

## Limites conhecidos

- No navegador, o GPS pausa com a tela desligada ou o app em segundo plano. Quando você volta, ele calcula o trecho pelas ruas. Para contar o tempo todo, use o app Android.
- Print borrado ou endereço quebrado em várias linhas pode ser lido errado: confira na tela "Confira os endereços".
- Os serviços de mapa usados são gratuitos e públicos; para uso pessoal funcionam bem.
