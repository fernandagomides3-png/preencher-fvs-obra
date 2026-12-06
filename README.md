# FVSBot — Fichas de Verificação de Serviços por conversa

Sistema web para preencher **Fichas de Verificação de Serviços (FVS)** de obra por meio de um
assistente de IA que aceita **texto e áudio**. O assistente interpreta as respostas, mas quem decide
o que é gravado é o servidor: nenhuma aprovação é inferida de silêncio, de resposta genérica não
perguntada ou de medição fora da tolerância.

Obra piloto carregada automaticamente: **1 torre, 10 pavimentos, 3 apartamentos por pavimento
(101 a 1003)** e os serviços **FVS.09E V02 – Revestimento de parede** (11 critérios) e
**FVS.13 V02 – Instalação de bancadas** (5 critérios), com metodologia e tolerância transcritas das
fichas de referência.

## Funcionalidades

- **Nova FVS por conversa** — o chat é a página inicial (`/`), sem formulário: a IA pergunta o
  serviço, o apartamento e o responsável que não forem informados (a conversa é gravada na
  primeira mensagem e passa a ter endereço próprio, `/conversa/[id]`); perguntas sobre os critérios pendentes; resumo do que foi registrado e do que **não**
  foi registrado; progresso da ficha.
- **Áudio**: gravação no navegador (até 3 min, 32 kbps), transcrição em pt-BR no servidor, texto transcrito
  editável antes do envio.
- **Quatro status por critério**: Aprovado, Reprovado, Não avaliado, Não aplicável. Pendente = sem
  classificação.
- **Revisão e encerramento**: tela de revisão, confirmação explícita, bloqueio enquanto houver
  critério pendente (Não avaliado explícito é permitido).
- **Edição de ficha finalizada**: altera a própria ficha (sem criar reinspeção), exige motivo e
  código de edição, registra histórico de alterações e guarda versões (snapshot) da ficha.
- **Uma ficha por apartamento × serviço** (restrição no banco; retomar a conversa reabre a mesma
  ficha).
- **Dashboard** (`/painel`): indicadores, situação de execução (Não iniciado / Em andamento / Finalizado),
  resultado das finalizadas (reprovação prevalece), gráficos e tabela apartamento × serviço, filtros.
- **Histórico e pesquisa** (`/fichas`), **Apartamentos**, **Serviços e critérios**.
- **PDF A4** de cada ficha e **relatórios consolidados** por obra, torre, pavimento, apartamento e
  serviço (tela + PDF).
- **Configurações**: estado das integrações, política de dados (LGPD) e administração protegida por
  token (cadastrar obra, torre, apartamento, serviço e critério; ativar/desativar critério).

Cores fixas de situação/resultado: cinza (não iniciado), amarelo (em andamento), verde (aprovado),
laranja (com não avaliados), vermelho (com reprovação) — sempre acompanhadas de ícone e texto.

## Arquitetura

| Camada | Tecnologia |
|---|---|
| Web e API | Next.js 16 (App Router, React 19, TypeScript), rotas em `src/app/api` |
| Banco | PostgreSQL via Drizzle ORM (`src/db/schema.ts`, migrações em `drizzle/`). Sem `DATABASE_URL`, usa PGlite (Postgres embarcado em disco) |
| IA | Anthropic Claude (`@anthropic-ai/sdk`), saída estruturada validada por Zod (`src/server/ia.ts`) |
| Transcrição | API de transcrição da OpenAI (`gpt-4o-transcribe`, idioma pt) (`src/server/transcricao.ts`) |
| PDF | pdfkit, gerado no servidor (`src/server/pdf.ts`) |
| Testes | Vitest com banco PGlite em memória (`tests/`) |

Regras de negócio puras ficam em `src/lib/dominio.ts`; a escrita no banco, em `src/server/fichas.ts`.
A IA **propõe** atualizações; `validarAtualizacoes` só aceita uma proposta quando:

- o critério pertence ao serviço da ficha e a confiança é alta;
- a evidência citada está na fala do usuário;
- respostas genéricas ("tudo certo") valem apenas para os critérios perguntados na mensagem anterior;
- "não se aplica" / "não avaliei" foram ditos explicitamente;
- medições citadas estão na fala e são comparadas com a tolerância cadastrada (nunca com uma inventada).

Tudo o que é recusado aparece na resposta como "Não registrei".

## Executar localmente

Requisitos: Node.js 20.9 ou superior.

```bash
npm install
cp .env.example .env.local     # preencha as chaves (opcional para navegar)
npm run dev                    # http://localhost:3000
```

Sem `DATABASE_URL`, o banco é criado em `.data/pglite` com a obra piloto. Sem `ANTHROPIC_API_KEY` /
`OPENAI_API_KEY` o sistema funciona (dashboard, revisão manual, PDFs, relatórios), mas o chat e o
áudio respondem com erro claro de "não configurado" — nenhuma resposta é simulada.

Credenciais:

- **Claude**: crie uma chave em https://console.anthropic.com e defina `ANTHROPIC_API_KEY`.
- **Transcrição**: crie uma chave em https://platform.openai.com e defina `OPENAI_API_KEY`.
  (A API da Anthropic não faz reconhecimento de voz; por isso há um segundo provedor.)

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm test` | Testes automatizados (Vitest) |
| `npm run typecheck` | Verificação de tipos |
| `npm run lint` | ESLint |
| `npm run db:setup` | Aplica migrações e carga inicial no banco de `DATABASE_URL` (idempotente) |
| `npm run vercel-build` | `db:setup` + `next build` (usado automaticamente pela Vercel) |
| `npm run db:generate` | Gera nova migração após alterar `src/db/schema.ts` |

## Variáveis de ambiente

Todas estão documentadas em [`.env.example`](.env.example). Resumo:

| Variável | Obrigatória | Função |
|---|---|---|
| `DATABASE_URL` (ou `POSTGRES_URL`) | Em produção | PostgreSQL externo |
| `DATABASE_SSL`, `DATABASE_POOL_MAX` | Não | TLS (`true` / `no-verify` / `false`) e pool |
| `PGLITE_DIR`, `AUTO_MIGRATE` | Não | Banco embarcado local; migração automática |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Para o chat | IA (padrão `claude-opus-5-5`) |
| `OPENAI_API_KEY`, `TRANSCRIPTION_MODEL`, `TRANSCRIPTION_API_URL` | Para áudio | Transcrição |
| `ADMIN_TOKEN` | Para administração | Protege cadastros e também permite editar fichas |
| `EDIT_ACCESS_CODE` | Recomendado | Código para editar fichas finalizadas |
| `ALLOWED_ORIGINS` | Não | Origens extras aceitas em escritas |
| `STORE_AUDIO`, `AUDIO_RETENTION_DAYS`, `AUDIO_MAX_BYTES` | Não | Retenção e limite de áudio |
| `RATE_LIMIT_*_PER_MIN` | Não | Limites por IP |
| `APP_TIMEZONE` | Não | Fuso das datas (padrão `America/Sao_Paulo`) |

As chaves são lidas apenas no servidor e nunca chegam ao navegador.

## Publicação na Vercel (deploy automático pelo GitHub)

A configuração já está no repositório:

- [`vercel.json`](vercel.json): framework Next.js, comando de build `npm run vercel-build` e
  Fluid compute ligado (necessário para o tempo máximo de 300 s da rota de mensagens).
- `npm run vercel-build` = `db:setup` (aplica migrações e carga inicial, idempotente, pela
  conexão sem pooling quando existir) **e depois** `next build`.
  - Sem banco configurado: o build segue com um **aviso** no log; o site mostra uma página
    explicando que falta o banco até você configurá-lo e fazer *Redeploy*.
  - Com banco configurado, mas inacessível: o build **falha** e o log mostra a causa provável
    em português (endereço, senha, certificado, permissão...), em linhas iniciadas por `[db:setup]`.

### Passo a passo

1. **Banco de dados (obrigatório, externo)** — no projeto da Vercel, aba **Storage** → crie um
   banco **Neon** (Postgres) pelo Marketplace e conecte ao projeto; a Vercel cadastra a URL
   automaticamente (`DATABASE_URL`, ou `POSTGRES_URL`, que também é aceita). Alternativa: crie o
   banco direto no Neon/Supabase e cadastre `DATABASE_URL` à mão, usando a URL **com pooling**
   (no Neon, o host com `-pooler`).
   - Região: escolha o banco em São Paulo (`sa-east-1`) e a região das funções da Vercel também
     em São Paulo (`gru1`, em Settings → Functions), para reduzir a latência.
2. **Variáveis de ambiente** — Settings → Environment Variables (marque *Production* e, se for
   usar, *Preview*):
   - `ANTHROPIC_API_KEY` (IA), `OPENAI_API_KEY` (transcrição)
   - `ADMIN_TOKEN` e `EDIT_ACCESS_CODE` (valores longos e aleatórios)
   - opcionais: ver [`.env.example`](.env.example). **Não** defina `PGLITE_DIR` na Vercel.
3. **Deploy** — com o repositório já conectado, cada push na branch `main` publica em produção;
   outras branches e pull requests geram deploys de *preview*. Alterou uma variável? Faça
   *Redeploy* para que ela passe a valer.
   Se o build falhar, abra o deploy na Vercel → **Build Logs** e procure as linhas `[db:setup]`
   (problema no banco) ou o primeiro `Error` / `Type error` (problema no build do Next.js).
4. **Conferência** — abra `https://<seu-domínio>/api/saude`. Deve responder
   `{"banco":true,"bancoExterno":true,"ia":true,"transcricao":true}`. Depois confira a página
   **Configurações** do sistema.

### O que fica onde

| Dado | Armazenamento |
|---|---|
| Obras, fichas, respostas, histórico, versões, conversas, transcrições | PostgreSQL externo (persistente) |
| Áudio | Por padrão **não é guardado** (só a transcrição). Com `STORE_AUDIO=true`, fica no próprio PostgreSQL e é apagado após `AUDIO_RETENTION_DAYS` |
| PDFs (fichas e relatórios) | Gerados sob demanda a cada download, a partir do banco; nada é gravado em disco |

Nada depende do sistema de arquivos temporário das funções da Vercel. Sem banco externo, o
sistema se recusa a iniciar na Vercel (o banco embutido PGlite é usado só em desenvolvimento).

### Limites da Vercel considerados

- **Corpo da requisição até 4,5 MB**: o navegador grava a 32 kbps (3 min ≈ 0,7 MB) e o servidor
  aceita até 4 MB (`AUDIO_MAX_BYTES`).
- **Tempo da função**: mensagens com IA até 300 s (a chamada à IA tem no máximo 2 tentativas de
  120 s); transcrição até 120 s.
- **Conexões com o banco**: pool pequeno por instância, com fechamento de conexões ociosas
  (`attachDatabasePool`) — use a URL com pooling do provedor.
- **Limite de requisições**: o limitador do sistema é em memória, por instância (proteção básica).
  Para um limite global, configure regras de *rate limiting* no **Firewall** da Vercel.
- **Deploys de preview** executam as migrações no banco configurado para *Preview*. Use um banco
  (ou *branch* do Neon) separado para preview, para não alterar o banco de produção ao testar.
- **Plano**: o plano Hobby da Vercel é para uso não comercial; para uso pela empresa, avalie o
  plano Pro.
- O microfone só funciona em **HTTPS** (a Vercel já serve em HTTPS).

### Outros provedores

Também roda em qualquer serviço Node (Render, Railway...): build `npm run build`, start
`npm start`, `DATABASE_URL` definida e `npm run db:setup` uma vez (ou `AUTO_MIGRATE=true`).

## Segurança e LGPD

- Acesso público sem login; o nome do responsável é obrigatório, mas **não é autenticação**.
  Edição de fichas finalizadas exige `EDIT_ACCESS_CODE` (ou `ADMIN_TOKEN`); administração exige
  `ADMIN_TOKEN`.
- Escritas só são aceitas da própria origem; validação de entrada com Zod; limites de tamanho de
  corpo e de áudio; limites de requisições por IP; cabeçalhos de segurança (CSP, frame-ancestors,
  `Permissions-Policy` restringindo o microfone ao próprio site).
- Áudio: por padrão **só a transcrição** é salva; com `STORE_AUDIO=true`, os arquivos são apagados
  após `AUDIO_RETENTION_DAYS`. O áudio e o texto são enviados aos provedores de IA e de transcrição
  para processamento — informe os usuários e verifique os termos de tratamento de dados desses
  provedores.
- Nomes de responsáveis ficam no banco para rastreabilidade; o histórico de alterações registra quem
  alterou, quando e por quê.

## Testes

```bash
npm test
```

O fluxo [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda tipos, lint e testes a cada
push e pull request no GitHub (independente do deploy da Vercel).

Cobrem regras de domínio (respostas genéricas, sinais explícitos, medições e tolerâncias), carga
inicial, não duplicação de fichas (inclusive concorrente), bloqueio de encerramento com pendências,
reprovação e não avaliado, edição com versões e conflito de versão, fluxo da conversa com um
interpretador roteirizado (somente nos testes), dashboard, relatórios e PDFs.
