# Core-Orça — documentação do sistema

**Versão desta entrega:** V062 — manutenção geral e avisos programados  
**Aplicação:** sistema web multiempresa para gestão de serviços, orçamentos, ordens de serviço e rotinas administrativas.

## 1. Visão geral

O Core-Orça é uma aplicação web construída em HTML, CSS e JavaScript, com autenticação, banco de dados e serviços de backend fornecidos pelo Supabase. O sistema trabalha com empresas e usuários vinculados, separação de permissões por perfil, módulos comerciais e validação de licença.

A aplicação principal é carregada por `index.html`, com a lógica geral em `app.js` e estilos em `style.css`. Funcionalidades específicas são organizadas em arquivos JavaScript próprios.

## 2. Módulos e funcionalidades presentes nesta base

- **Painel/Dashboard:** indicadores e notificações operacionais.
- **Clientes:** cadastro e consulta de clientes.
- **Materiais e serviços:** catálogo da empresa, materiais, serviços e listas de materiais.
- **Estoque:** movimentações, níveis mínimos e reposição.
- **Orçamentos:** criação, edição e acompanhamento de propostas.
- **Ordens de Serviço (OS):** cadastro e acompanhamento das ordens e seus itens.
- **Agenda:** compromissos vinculados às atividades.
- **Financeiro:** lançamentos, recebimentos e controles financeiros.
- **Recibos e cobranças:** emissão/gestão de recibos, parcelas e preparação de mensagens de cobrança.
- **Notas fiscais:** interface de programação e integração fiscal, com lógica em `fiscal.js`, `notas-fiscais.mjs` e `nfse-integracao.mjs`; operações efetivas dependem da configuração do backend, certificado e ambiente fiscal.
- **Levantamento em obra:** registros, pontos, modelos e informações de campo, em `levantamento.js`.
- **Esquema vertical:** interface de organização de instalações elétricas e elementos vinculados a obras.
- **Usuários, cargos e permissões:** administração dos usuários vinculados à empresa e seus acessos.
- **Empresas e licenças:** painel exclusivo do Administrador da Plataforma.
- **Banco de Dados Padrão:** consulta e gestão do catálogo padrão pelo Administrador da Plataforma.
- **Assinatura de OS:** `assinar-os.html` implementa a página pública de aceite/assinatura por link. A aplicação principal mantém o fluxo de assinatura presencial e a solicitação de assinatura por link existentes na base.

> A disponibilidade de cada módulo pode depender de tabelas, funções RPC, políticas RLS, buckets e Edge Functions já configurados no projeto Supabase. A presença de uma tela no repositório, por si só, não comprova que a integração de produção esteja ativa.

## 3. Arquitetura e arquivos principais

| Arquivo/pasta | Responsabilidade |
|---|---|
| `index.html` | Estrutura da aplicação, navegação e telas. |
| `app.js` | Autenticação, contexto do usuário, permissões, navegação e regras gerais. |
| `style.css` | Estilos e componentes visuais. |
| `fiscal.js` | Interface e chamadas do módulo fiscal. |
| `nfse-integracao.mjs` / `notas-fiscais.mjs` | Integração auxiliar do fluxo de NFS-e. |
| `levantamento.js` | Levantamento em obra. |
| `assinar-os.html` | Página de assinatura eletrônica da OS por link. |
| `fiscal-worker/` | Scripts auxiliares, diagnósticos, testes e artefatos do fluxo fiscal. |
| `.github/workflows/` | Workflows automatizados de diagnóstico e tarefas fiscais. |
| `sql/SQL_MANUTENCAO_GERAL_V062.sql` | Migração SQL da manutenção geral e dos avisos. |

## 4. Autenticação, empresas e permissões

- O login utiliza Supabase Auth por e-mail e senha.
- O contexto do usuário é consultado por `core_orca_context()` e, para usuários de empresa, pelo vínculo em `empresa_usuarios`.
- O Administrador da Plataforma é identificado pelo campo `is_platform_admin` retornado pelo contexto do backend.
- Usuários de empresa possuem vínculo empresarial e tipo/perfil; permissões adicionais podem ser carregadas por funções RPC.
- A aplicação utiliza funções RPC para validar sessão única, transferir uma sessão entre dispositivos e validar licença da empresa.
- A chave presente no frontend é a chave pública/anon do Supabase. Chaves secretas ou `service_role` não devem ser colocadas no navegador.

## 5. Manutenção geral — V062

A nova seção fica no painel **Empresas e Licenças**, acessível ao Administrador da Plataforma.

### Ativar e desativar

- **Ativar manutenção geral:** solicita confirmação, permite informar a mensagem exibida e grava o estado global no banco.
- **Desativar manutenção:** solicita confirmação e libera novamente a entrada na aplicação.
- O Administrador da Plataforma continua com acesso ao painel durante a manutenção.
- Usuários comuns consultam o estado antes de entrar. Sessões abertas verificam novamente a cada 15 segundos e passam para a tela de manutenção quando o bloqueio estiver ativo.
- A tela de manutenção possui ação para consultar novamente o estado.

### Avisos programados

O administrador pode cadastrar título, mensagem, início, término opcional e antecedência de exibição (0 a 720 horas). O aviso aparece para usuários de empresas dentro da janela configurada. **Cadastrar um aviso não ativa automaticamente a manutenção geral.**

### Estrutura SQL adicionada

A migração cria: `core_orca_maintenance_state`, `core_orca_maintenance_notices` e `core_orca_maintenance_log`. As operações administrativas são executadas por RPCs que validam o contexto de Administrador da Plataforma no servidor.

RPCs utilizadas pelo frontend:

- `core_orca_maintenance_status`
- `core_orca_set_maintenance`
- `core_orca_list_maintenance_notices`
- `core_orca_save_maintenance_notice`
- `core_orca_delete_maintenance_notice`

### Limite de segurança importante

Nesta entrega, a manutenção impede o uso da **interface da aplicação** e retira usuários de sessões abertas da experiência normal após a verificação periódica. A migração protege as tabelas de controle da manutenção e restringe as operações administrativas por RPC.

Ela **não adiciona automaticamente políticas de bloqueio às demais tabelas de negócio**. Portanto, não deve ser interpretada como bloqueio de chamadas diretas à API REST por um usuário autenticado que tente contornar a interface. Para garantir bloqueio também no nível de API/banco, é necessário revisar o esquema completo e as políticas RLS de todas as tabelas, views, RPCs e Storage do projeto, sem quebrar o isolamento multiempresa. O ZIP recebido não continha esse inventário completo.

## 6. Instalação da V062

1. Faça backup do repositório e do banco antes de atualizar.
2. No Supabase SQL Editor, selecione o projeto correto e execute **todo** o arquivo `sql/SQL_MANUTENCAO_GERAL_V062.sql`.
3. Publique/substitua no repositório os arquivos desta entrega: `app.js`, `index.html`, `style.css` e a pasta/arquivo `sql/SQL_MANUTENCAO_GERAL_V062.sql`.
4. Faça atualização forçada do navegador (Ctrl+F5) para evitar cache antigo.
5. Entre com uma conta que já seja Administrador da Plataforma e abra **Empresas e Licenças**.
6. Confirme que o estado inicial aparece como **Sistema disponível**.
7. Cadastre um aviso futuro e confira se ele aparece na lista.
8. Em horário controlado, teste a ativação com um usuário de empresa em outra sessão/dispositivo. Confirme que a tela de manutenção aparece em até 15 segundos.
9. Desative a manutenção e confirme que o usuário consegue entrar novamente.

## 7. Testes e estado desta entrega

- Foi feita verificação sintática de `app.js` com Node.js.
- O pacote foi conferido quanto à presença dos arquivos e à integridade do ZIP.
- Não foi executado o SQL no Supabase, nem houve publicação no GitHub.
- Não foi realizado teste de navegador autenticado nem teste de ponta a ponta no projeto Supabase.
- A função `core_orca_context()` precisa existir e retornar um objeto com `is_platform_admin`, conforme já utilizado pela aplicação.

## 8. Recomendações operacionais

- Testar primeiro em ambiente de homologação.
- Não ativar a manutenção geral sem uma janela de comunicação aos usuários.
- Manter backup do banco e dos arquivos antes de cada atualização.
- Não compartilhar chaves secretas, certificados ou senhas em arquivos do frontend ou no repositório.
- Antes de anunciar a manutenção como bloqueio absoluto, concluir a auditoria e a cobertura das políticas RLS das tabelas e endpoints de negócio.
