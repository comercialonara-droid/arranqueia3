# ArranqueIA v6 · gestão completa da loja

A ArranqueIA passa a fazer o que um sistema de loja de veículos faz (no modelo do AutoCerto), com a IA de atendimento no WhatsApp dentro. Tudo fica separado por loja, como antes.

## O que entrou

| Módulo | Onde fica no painel | O que faz |
|---|---|---|
| Fila de atendimento | Atendimento com IA › Fila de atendimento | A IA qualifica o lead e entrega ao **vendedor da vez**. Ele tem um prazo para assumir (padrão: 5 min). Se perder o prazo, o lead passa para o próximo e ele vai para o fim da fila. Depois de 3 repasses, o lead vai para o dono. Lead que chega pelo site entra na mesma fila. O vendedor recebe no WhatsApp um link "Assumir". Responder o cliente pelo painel também conta como assumir. |
| Vendas e contratos | Gestão da loja › Vendas e contratos | Ao registrar a venda, o sistema: tira o carro do estoque, do site e dos portais; lança a receita e a comissão no financeiro; põe o carro da troca no estoque com o custo de compra; move o lead para Vendido; e gera o contrato de compra e venda pronto para imprimir. |
| Notas fiscais | Gestão da loja › Notas fiscais | NF-e de saída (pela venda) e de entrada (pela compra do usado de pessoa física). Guarda o DANFE e o XML, consulta a SEFAZ e cancela com justificativa. A emissão é pela API da Focus NFe. |
| Financeiro | Gestão da loja › Financeiro | Contas a pagar e a receber (com repetição mensal), fluxo de caixa, DRE do mês, lucro por veículo e conciliação bancária por arquivo .ofx. |
| Painel do estoque e portais | Gestão da loja › Painel e portais | Idade de cada carro, parados há mais de 60 dias, preço contra a FIPE, placa, chassi e Renavam, custos de cada carro e liga/desliga para os portais. |
| Avaliação de usados | Gestão da loja › Avaliação de usados | Vistoria no celular: checklist de 15 itens, fotos pela câmera, consulta à tabela FIPE, custos previstos, valor sugerido para pagar, assinatura do cliente com o dedo, termo de avaliação e botão "Comprar para o estoque". |
| Site da loja | Gestão da loja › Site da loja | Site automático no padrão do site da Salles Car, ligado ao estoque, com prévia, domínio próprio, cor e logo da loja. |

### Na fila, quem é o vendedor da vez

- Quem está "Na fila" há mais tempo sem receber lead é o próximo.
- Recebeu um lead, vai para o fim da fila.
- Voltar da pausa mantém o lugar. Sair e entrar de novo vai para o fim.
- O gerente pode reordenar a fila, mudar o status de qualquer vendedor e mandar um lead para alguém específico.
- Se ninguém estiver na fila, o sistema usa o rodízio antigo (quem tem "Recebe leads" marcado em Equipe). Se ainda assim não houver ninguém, o lead fica esperando e vai para o primeiro que entrar.

### O site automático

- **Endereço:** cada loja já tem o site em `https://SEU-SERVIDOR/loja/<slug-da-loja>`.
- **Domínio próprio:** em Site da loja › Domínio próprio, informe o domínio da loja.
  1. Crie um registro CNAME `www` apontando para o endereço do servidor.
  2. Adicione o domínio em Railway › Settings › Domains para ter HTTPS.
  3. O mesmo servidor atende o painel e todos os sites: ele reconhece a loja pelo domínio.
- **Páginas:**
  - início, com busca, categorias, destaques, condições, depoimentos e mapa;
  - catálogos separados de carros, motos e bikes, cada um com filtros;
  - página de cada veículo, com galeria e ficha;
  - sitemap.xml e robots.txt.
- **O que aparece:** só veículos com preço e com status disponível ou reservado.
- **Contato:**
  - O botão de WhatsApp leva o código do carro (`ref.`). Assim a IA sabe de qual carro o cliente está falando.
  - O formulário "Quero este veículo" cria o lead, que vai direto para a fila.
- **Pixel da Meta:** configurável.
- **Por que não é o código da Salles Car:** o design é o mesmo (fundo escuro, Saira condensada em itálico, preço na "placa" inclinada), mas o site é gerado pelo próprio servidor da ArranqueIA. Assim não é preciso publicar um projeto Next.js e um Firebase para cada loja, e o estoque é o mesmo que a IA usa.

### Portais e catálogo da Meta

- **Feeds de cada loja:**
  - Feed XML do estoque: `/feed/<slug>/estoque.xml`
  - Catálogo automotivo da Meta (Facebook e Instagram): `/feed/<slug>/meta.csv`
- Carro vendido, reservado, sem preço ou com "anunciar nos portais" desligado sai dos feeds.
- Para publicar na Webmotors, OLX, iCarros, Mobiauto e Mercado Livre, a loja ativa a importação por feed no plano dela com cada portal.

## Ligar a NF-e de verdade

Enquanto não houver token configurado, as notas ficam em **modo demonstração**: ganham número e chave fictícios, o DANFE sai marcado "SEM VALOR FISCAL" e nada vai para a SEFAZ.

1. Crie a conta da loja em https://focusnfe.com.br e envie o **certificado digital A1** da loja por lá.
2. Em Notas fiscais › Configurar emissão:
   - preencha CNPJ, inscrição estadual, razão social, endereço e regime tributário;
   - cole o token da Focus NFe.
3. Comece em **Homologação** e emita uma nota de teste.
4. Revise com o contador da loja os padrões: CFOP 5102 na venda e 1102 na entrada, CSOSN 102, NCM 87032310. Os padrões estão em Configurar emissão. Veículo usado costuma ter regras próprias de ICMS em cada estado.
5. Depois mude para **Produção**.

O token fica guardado criptografado (a mesma chave dos dados pessoais). Placa, chassi, Renavam e km entram sozinhos nas informações complementares da nota.

## O que ainda não está no sistema

- **Renave:** a transferência eletrônica de veículo exige credenciamento da loja no SERPRO e certificado digital. Fica para a próxima etapa, quando a loja tiver o credenciamento.
- **Placa preenchendo os dados do carro (Senatran):** depende de uma API paga de consulta veicular. Hoje a avaliação busca pela tabela FIPE (marca › modelo › ano).
- **Publicação direta por API nos portais:** hoje a entrega é pelo feed, o formato que os planos lojistas dos portais aceitam.
- **App nativo:** o painel e a avaliação funcionam no navegador do celular (dá para "Adicionar à tela de início").

## Técnico

- **Tabelas novas** (criadas sozinhas na primeira subida, sem perder dados): `loja_config`, `fila_vendedores`, `fila_atribuicoes`, `veiculo_custos`, `vendas`, `lancamentos`, `notas_fiscais` e `avaliacoes`.
- **Colunas novas em `vehicles`:** `placa`, `chassi`, `renavam`, `entrada_em`, `anunciar_portais` e `vendido_em`.
- **Código do servidor:**
  - módulos novos em `server/src/loja/`: fila, financeiro, nfe, avaliacao, documentos e api;
  - site em `server/src/site/`;
  - fontes do site em `server/assets/site/`, já copiadas pelo Dockerfile.
- **Agendador:**
  - a fila confere os prazos a cada 30 s;
  - as notas em processamento são consultadas a cada 60 s.
- **Consultas externas:**
  - FIPE pela API pública da Parallelum, com cache de 12 h;
  - CEP pelo ViaCEP, direto do navegador.
- **Testes:** `npm test` roda os testes (6 novos em `server/test/loja.test.ts`).
- **Dados de demonstração:** `DATA_DIR=... npx tsx server/src/scripts/demo-gestao.ts`.
