# ArranqueIA v5 · consultoria

Atualiza por cima da v4/v3 sem migração manual: as tabelas novas são criadas sozinhas quando o servidor sobe.

- Tela **Consultoria**: diagnóstico das cinco frentes com nota, plano de ação e encontros (guia em `docs/guia-consultoria.md`).
- **Visão geral** com a faixa da consultoria.
- Menu em grupos (Consultoria, Atendimento com IA, Loja) e acesso de administrador renomeado para "Consultor ArranqueIA".
- Celular: Consultoria entra na barra de baixo para o dono; a tela se ajusta sem cortar.
- Painel v4 continua: tema escuro, conversa no celular sem estourar a tela, valores grandes resumidos no Marketing.
- Manual de marca v2 em `docs/marca`.

Como atualizar no Railway: substitua os arquivos do repositório pelos desta pasta e faça o deploy. O Dockerfile já roda o build do painel e do servidor.
