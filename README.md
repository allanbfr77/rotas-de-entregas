# Rotas de Entregas

App para motoboy (feito pro Rio de Janeiro):

- **Rotas:** tira print dos endereços (WhatsApp, app de entrega), o app lê sozinho, monta a ordem que roda menos — com começo e fim escolhidos (ex.: coleta → entregas → casa) — e abre cada parada no Waze.
- **Financeiro:** ganhos por app (iFood, Uber, 99, Eu Entrego, particular), gastos, lucro do dia/semana/mês, quanto sobra por hora rodada e meta diária.
- **KM:** registra os km da jornada pelo GPS. Se o sinal cair (túnel, sem sinal, app fechado), calcula o trecho pelas ruas entre onde o sinal caiu e onde voltou.

Sem IA: a leitura do print é feita no próprio celular (Tesseract), os endereços são achados no mapa aberto (OpenStreetMap / Nominatim / Photon) e o caminho pelas ruas vem do OSRM. Todos os dados ficam guardados só no celular.

## Instalar no celular

1. Abra o link do app no Chrome (Android) ou Safari (iPhone).
2. Android: menu ⋮ → **Instalar app** / **Adicionar à tela inicial**. iPhone: Compartilhar → **Adicionar à Tela de Início**.
3. No Android, depois de instalado, o app aparece na lista do **Compartilhar** de prints do WhatsApp e da galeria.

## Logos dos apps

Por padrão cada app aparece com sua cor e nome. Para usar o logo de verdade, coloque uma imagem quadrada PNG em `logos/` com estes nomes: `ifood.png`, `uber.png`, `99.png`, `euentrego.png`, `particular.png`.

## Publicar (GitHub Pages)

Arquivos estáticos, sem build. Em Settings → Pages, escolha a branch `main`, pasta `/ (root)`.

## Limites conhecidos

- O navegador pode pausar o GPS com a tela desligada ou o app em segundo plano. O app cobre isso: quando volta, calcula o trecho pelas ruas. Para mais precisão, marque "Manter a tela ligada".
- Print borrado ou endereço quebrado em várias linhas pode ser lido errado: confira na tela "Confira os endereços".
- Os serviços de mapa usados são gratuitos e públicos; para uso pessoal funcionam bem.
