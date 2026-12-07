# Agenda InPETU hub — Extensão

Sistema de **agendamento de salas e visitas guiadas** do InPETU hub, feito como projeto de extensão na UniSENAI.

O cliente escolhe um dia no calendário, uma sala e um horário e envia a solicitação. A equipe do hub analisa no painel de administração, e o cliente recebe um e-mail automático com a resposta.

- **Front-end:** HTML, CSS e JavaScript puros (sem framework).
- **Back-end:** Node.js + Express.
- **Banco de dados:** PostgreSQL.
- **E-mails:** Nodemailer (por SMTP, por exemplo pelo Brevo).

---

## Sumário

1. [Funcionalidades](#funcionalidades)
2. [Tecnologias](#tecnologias)
3. [Estrutura das pastas](#estrutura-das-pastas)
4. [Como rodar o projeto](#como-rodar-o-projeto) · [Versão publicada](#versão-publicada)
5. [Configuração do `.env`](#configuração-do-env)
6. [Envio de e-mails](#envio-de-e-mails)
7. [Super usuário e empresas parceiras](#super-usuário-e-empresas-parceiras)
8. [Regras de negócio](#regras-de-negócio)
9. [Como funciona por dentro](#como-funciona-por-dentro)
10. [Rotas da API](#rotas-da-api)
11. [Banco de dados](#banco-de-dados)
12. [Segurança](#segurança)
13. [Problemas comuns](#problemas-comuns)

---

## Funcionalidades

### Para o cliente (site principal — `index.html`)
- Calendário mensal mostrando os dias e horários livres e ocupados de cada sala.
- Solicitação de **reserva de sala** (13 espaços) ou de **visita guiada**.
- Cadastro como **pessoa física (CPF)** ou **empresa (CNPJ)**. O documento é validado pelos dígitos verificadores.
- Login, edição de "Meus dados" e lista de **minhas solicitações**.
- **Cancelar** uma solicitação ativa ou **pedir alteração** de dia, sala ou horário. A alteração passa pela análise da equipe.
- Autorização de uso dos dados (consentimento) obrigatória para enviar a solicitação.

### Para a equipe (painel — `gerenciamentoCadastro/gerenciamentoCadastro.html`)
- Abas: **Em análise**, **Pedidos de alteração**, **Confirmadas**, **Recusadas e canceladas**, **Todas**, **Usuários** e **E-mails enviados**.
- **Liberar** ou **recusar** solicitações e **cancelar** reservas confirmadas. Recusa e cancelamento exigem um motivo, que vai no e-mail.
- **Permitir** ou **recusar** pedidos de alteração.
- Fila de análise ordenada por prioridade: pedidos de empresas parceiras aparecem primeiro.
- Acompanhamento dos e-mails enviados, na fila ou com erro, com botão **Reenviar**.
- Somente quem é **super usuário** consegue abrir o painel.

### Automático (servidor)
- **E-mails** quando a solicitação é aceita, recusada, cancelada ou substituída, e quando um pedido de alteração é aprovado ou recusado.
- **Aceite automático:** pedido sem resposta em **48 horas** é aceito pelo sistema.
- **Prioridade de empresa parceira:** pode tomar o lugar de um pedido comum que ainda está em análise.

---

## Tecnologias

| Parte | Tecnologia |
|---|---|
| Front-end | HTML5, CSS3, JavaScript (ES6+), `fetch` |
| Servidor | Node.js 18+ (testado no 24), Express 5 |
| Banco | PostgreSQL 13+ (sem extensões) com a biblioteca `pg` |
| Login | `jsonwebtoken` (JWT, válido por 8h) e `bcryptjs` (hash das senhas) |
| E-mail | `nodemailer` (SMTP) |
| Configuração | `dotenv` (arquivo `.env`) |
| Desenvolvimento | `nodemon` (reinicia o servidor ao salvar) |

---

## Estrutura das pastas

```
Extensao_Agenda_InPETUHub/
├── index.html / index.css / index.js   → site do cliente (calendário, cadastro, solicitações)
├── gerenciamentoCadastro/              → painel da equipe (super usuário)
│   ├── gerenciamentoCadastro.html
│   ├── gerenciamentoCadastro.css
│   └── gerenciamentoCadastro.js
├── img/salas/                          → fotos das salas
├── banco/
│   ├── inpetu_hub.sql                  → cria TODAS as tabelas, regras e dados iniciais
│   ├── migracao_01_parceiras.sql       → só para banco antigo: empresas parceiras e aceite em 48h
│   ├── migracao_02_email_aceita.sql    → só para banco antigo: e-mail de "solicitação aceita"
│   └── migracao_03_email_alteracao_aprovada.sql → só para banco antigo: e-mail de "alteração aprovada"
└── servidor/
    ├── servidor.js           → liga o Express, as rotas e o site
    ├── db.js                 → conexão com o PostgreSQL (pool) e transações
    ├── auth.js               → login com JWT (quem está logado, se é super usuário)
    ├── erros.js              → transforma erros em mensagens claras para o site
    ├── formatar.js           → validações e formato do JSON que vai para o site
    ├── emails.js             → monta o texto de cada e-mail e coloca na fila
    ├── enviarEmails.js       → lê a fila e envia pelo SMTP (Nodemailer)
    ├── aceiteAutomatico.js   → aceita pedidos sem resposta em 48h
    ├── definirSenhaAdmin.js  → define a senha da conta principal
    ├── rotas/
    │   ├── conta.js          → cadastro, login e "meus dados"
    │   ├── reservas.js       → agenda, nova solicitação, cancelar e pedir alteração
    │   └── admin.js          → painel: liberar, recusar, cancelar, alterações e e-mails
    ├── .env.example          → modelo das configurações
    └── package.json
```

---

## Como rodar o projeto

### 1. Pré-requisitos
- [Node.js](https://nodejs.org/) 18 ou mais novo.
- [PostgreSQL](https://www.postgresql.org/download/) 13 ou mais novo, com o pgAdmin ou o `psql`.

### 2. Baixar o código
```bash
git clone https://github.com/Filomen0s/Extensao_Agenda_InPETUHub.git
cd Extensao_Agenda_InPETUHub
```

### 3. Criar o banco de dados
1. No pgAdmin, crie um banco (database) chamado `InPETUHub`, ou outro nome que você preferir.
2. Abra o **Query Tool** desse banco, carregue o arquivo `banco/inpetu_hub.sql` e execute tudo (F5).

   Pelo terminal:
   ```bash
   psql -U postgres -c "CREATE DATABASE \"InPETUHub\""
   psql -U postgres -d InPETUHub -f banco/inpetu_hub.sql
   ```

O `inpetu_hub.sql` já tem tudo: tabelas, regras, salas, horários e a conta do administrador.

> **Já tinha um banco de uma versão anterior?** Não rode o `inpetu_hub.sql` de novo. Rode só as migrações que faltam, em ordem: `migracao_01_parceiras.sql`, `migracao_02_email_aceita.sql` e `migracao_03_email_alteracao_aprovada.sql`. Elas podem ser executadas mais de uma vez sem problema.

### 4. Configurar o servidor
```bash
cd servidor
npm install
```
Copie o arquivo `.env.example` para `.env` e preencha os dados. Veja a seção [Configuração do `.env`](#configuração-do-env). O mínimo para funcionar é:
- `DB_PASSWORD`, a senha do seu PostgreSQL;
- `DB_NAME`, o nome do banco criado no passo 3;
- `JWT_SECRET`, um texto grande e aleatório.

### 5. Definir a senha do administrador
O banco cria a conta `admin@inpetuhub.com.br` **sem senha válida**. Defina a senha rodando:
```bash
npm run definir-senha-admin
```
Digite a senha nova, com pelo menos 6 caracteres.

### 6. Ligar o servidor
```bash
npm start
```
Use `npm run dev` se quiser que o servidor reinicie sozinho a cada vez que um arquivo for salvo.

Se tudo estiver certo, aparece:
```
🚀 Servidor rodando em http://localhost:3000
Conexão com o banco bem sucedida! ✅
```

### 7. Abrir o site
- Site do cliente: **http://localhost:3000**
- Painel da equipe: **http://localhost:3000/gerenciamentoCadastro/gerenciamentoCadastro.html** (entre com a conta do administrador).

> O próprio servidor entrega o site, então não precisa do Live Server. Se mesmo assim abrir o site por outra porta (Live Server, por exemplo), ele continua chamando a API em `http://localhost:3000`. Por isso o servidor precisa estar ligado.

---

## Versão publicada

| Parte | Serviço (gratuito) | Endereço |
|---|---|---|
| Site | Netlify | https://inpetu-agenda.netlify.app |
| Painel da equipe | Netlify | https://inpetu-agenda.netlify.app/gerenciamentoCadastro/gerenciamentoCadastro.html |
| Back-end (API) | Render | https://inpetu-agenda-api.onrender.com |
| Banco de dados | Neon (PostgreSQL) | — |

- **Atualizações:** a cada `git push` na branch `main`, o Netlify e o Render publicam a versão nova sozinhos.
- **Netlify:** usa o `netlify.toml`, que publica só os arquivos do site.
- **Render:** usa o `render.yaml`. Os valores secretos (`DATABASE_URL`, `SMTP_PASS`...) ficam só no painel do Render, em **Environment**.
- **Sono do servidor:** no plano gratuito, o servidor do Render **dorme depois de 15 minutos sem uso**. A primeira visita depois disso demora cerca de 50 segundos.
- **Porta de e-mail:** o plano gratuito do Render bloqueia as portas 465 e 587, por isso o e-mail usa a porta **2525** do Brevo.
- **Banco no Neon:** para rodar o servidor no computador usando o banco do Neon, coloque `DATABASE_URL=...` no `.env`. Quando essa variável existe, as variáveis `DB_*` são ignoradas.

---

## Configuração do `.env`

O arquivo `servidor/.env` guarda senhas e chaves. Ele **nunca vai para o GitHub**, porque está no `.gitignore`.

| Variável | Para que serve | Exemplo |
|---|---|---|
| `DB_HOST` | Endereço do PostgreSQL | `localhost` |
| `DB_PORT` | Porta do PostgreSQL | `5432` |
| `DB_USER` | Usuário do PostgreSQL | `postgres` |
| `DB_PASSWORD` | Senha do PostgreSQL | — |
| `DB_NAME` | Banco onde o `inpetu_hub.sql` foi executado | `InPETUHub` |
| `PORT` | Porta do servidor | `3000` |
| `JWT_SECRET` | Chave que assina os tokens de login | texto grande e aleatório |
| `SMTP_HOST` | Servidor de e-mail. **Vazio desliga o envio** | `smtp-relay.brevo.com` |
| `SMTP_PORT` | Porta do SMTP | `587` |
| `SMTP_SECURE` | `true` na porta 465, `false` na 587 | `false` |
| `SMTP_USER` | Login do SMTP | — |
| `SMTP_PASS` | Senha ou chave do SMTP | — |
| `EMAIL_REMETENTE` | Nome e e-mail que aparecem como remetente | `"InPETU hub <contato@exemplo.com>"` |
| `EMAIL_INTERVALO_SEGUNDOS` | De quanto em quanto tempo a fila de e-mails é conferida | `30` |

> Se mudar a `PORT`, mude também a constante `API` no `index.js` e no `gerenciamentoCadastro.js`.
>
> Sempre que alterar o `.env`, **reinicie o servidor** (Ctrl+C e `npm start`). Ele só lê o arquivo quando liga.

---

## Envio de e-mails

Os e-mails funcionam como uma **fila**:

1. Quando acontece algo (aceite, recusa, cancelamento...), o servidor grava o e-mail na tabela `emails` com status `pendente`.
2. O `enviarEmails.js` envia pelo SMTP na hora e confere a fila de novo a cada 30 segundos.
3. Se o envio der certo, o status vira `enviado`. Se falhar, o servidor tenta de novo. Depois de **5 tentativas** o status vira `erro`, e a equipe pode clicar em **Reenviar** no painel.
4. Com o `SMTP_HOST` vazio, nada é enviado e os e-mails esperam na fila até o envio ser configurado.

| Quando | E-mail |
|---|---|
| A equipe libera, ou o sistema aceita em 48h | "Sua solicitação foi aceita" |
| A equipe recusa | "Sua solicitação foi recusada", com o motivo |
| A equipe cancela uma reserva confirmada | "Sua reserva foi cancelada", com o motivo |
| Uma empresa parceira toma o horário | "Sua solicitação não pôde ser atendida" |
| A equipe permite um pedido de alteração | "Seu pedido de alteração foi aprovado", com o horário antigo e o novo |
| A equipe recusa um pedido de alteração | "Seu pedido de alteração foi recusado", com o motivo |

### Configurar com o Brevo (gratuito, até 300 e-mails por dia)
1. Crie uma conta em [brevo.com](https://www.brevo.com/), confirme o e-mail e verifique o telefone.
2. Entre em **SMTP e API → SMTP**. Copie o **Login**, que termina em `@smtp-brevo.com`, e clique em **Gerar chave SMTP**.
3. No `.env`:
   ```
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=o_login@smtp-brevo.com
   SMTP_PASS=a_chave_que_começa_com_xsmtpsib-
   EMAIL_REMETENTE="InPETU hub <seu_email@gmail.com>"
   ```
4. O e-mail do `EMAIL_REMETENTE` precisa estar **verificado** em **Remetentes** no Brevo.

> Com o Gmail também funciona, mas é preciso uma **senha de app** (Conta Google → Segurança → Verificação em duas etapas → Senhas de app), e nem toda conta tem essa opção.
>
> E-mails enviados de um endereço `@gmail.com` por outro serviço podem cair no **spam** do destinatário.

---

## Super usuário e empresas parceiras

Por segurança, **o site não tem nenhuma tela para dar esses acessos**. Eles só são cadastrados direto no banco, pelo Query Tool do pgAdmin.

### Super usuário (acesso ao painel)
1. A pessoa cria a conta normalmente pelo site.
2. No banco:
   ```sql
   UPDATE usuarios SET super_usuario = TRUE
    WHERE lower(email) = lower('email.da.pessoa@exemplo.com');
   ```
3. Basta a pessoa recarregar a página. O servidor confere o acesso no banco a cada pedido.

Para tirar o acesso, use `SET super_usuario = FALSE`. A conta principal (`admin@inpetuhub.com.br`) nunca perde o acesso: o banco bloqueia.

### Empresa parceira (prioridade na fila)
```sql
INSERT INTO empresas_parceiras (cnpj, nome) VALUES ('11222333000181', 'Nome da Empresa');
```
O CNPJ vai só com os números. Toda conta cadastrada com esse CNPJ passa a ter prioridade **nos pedidos novos**. Para deixar de ser parceira:
```sql
UPDATE empresas_parceiras SET ativa = FALSE WHERE cnpj = '11222333000181';
```

### Consultas úteis
```sql
SELECT id, nome, email, documento, super_usuario, principal, e_parceira(documento) AS parceira
  FROM usuarios ORDER BY id;

SELECT r.id, r.data, r.sala_id, r.horario_id, r.status, r.prioridade, r.aceita_automaticamente, r.email
  FROM reservas r ORDER BY r.data, r.hora_inicio;

SELECT id, tipo, para, status, tentativas, enviado_em, erro FROM emails ORDER BY id DESC;
```

---

## Regras de negócio

**Ciclo de uma solicitação**
```
                 ┌──> confirmada ──> cancelada (pela equipe ou pelo cliente)
em análise ──────┤      (liberada pela equipe ou aceita em 48h)
                 ├──> recusada   (pela equipe ou substituída por empresa parceira)
                 └──> cancelada  (pelo cliente)
```

- **Sem conflito de horário:** duas solicitações ativas (em análise ou confirmadas) não podem ocupar a mesma sala em horários que se cruzam. O **banco** garante isso com um gatilho, mesmo que duas pessoas cliquem ao mesmo tempo.
- **Agenda pública:** as reservas confirmadas aparecem para todos. Os pedidos em análise aparecem só como "ocupado" para os outros, e com os detalhes apenas para o dono.
- **Não dá para reservar no passado**, nem um horário de hoje que já começou.
- **Aceite automático em 48h:** se a equipe não aceitar nem recusar em 48 horas, o sistema confirma o pedido e o cliente recebe o e-mail de aceite. Pedidos de dias que já passaram não são confirmados.
- **Prioridade de empresa parceira:**
  - Os pedidos de parceiros ficam **no topo da fila** de análise. Entre parceiros, vale a ordem de quem pediu primeiro.
  - Se um parceiro pedir uma sala e horário ocupados por um **pedido comum ainda em análise**, fica com o lugar. O pedido comum é recusado na hora e o cliente recebe um e-mail.
  - Um parceiro **não** tira o lugar de outro parceiro nem de uma reserva já confirmada.
- **Pedido de alteração:** a reserva continua no horário original até a equipe permitir. Se o novo horário for ocupado nesse meio tempo, a alteração não é feita.
- **Visita guiada** só usa os horários de visita, e as salas só usam os horários de sala.

**Horários**

| Salas | Visita guiada |
|---|---|
| Manhã 08:00–12:00 | 09:00–10:00 |
| Tarde 14:00–18:00 | 10:30–11:30 |
| Noite 19:00–21:00 | 14:00–15:00 |
| Integral 08:00–18:00 | 15:30–16:30 |
| Meio período 12:00–18:00 | |

---

## Como funciona por dentro

```
 Navegador (index.html / painel)
        │  fetch + token JWT no cabeçalho Authorization
        ▼
 servidor.js (Express) ── rotas/conta.js | rotas/reservas.js | rotas/admin.js
        │                         │
        │                         ├─ grava e lê no PostgreSQL (db.js, pool + transações)
        │                         └─ coloca e-mails na fila (emails.js)
        │
        ├─ enviarEmails.js     → a cada 30s (e logo após cada ação) envia a fila pelo SMTP
        └─ aceiteAutomatico.js → a cada 1 min aceita pedidos com mais de 48h
```

- **Login:** depois de entrar, o site guarda o token no `localStorage` (`inpetuToken`) e o envia em todos os pedidos. O token vale 8 horas. O servidor sempre busca o usuário no banco, então mudanças de acesso valem na hora.
- **Validação em dobro:** o site valida os campos para dar uma resposta rápida, e o servidor e o banco validam de novo (CPF/CNPJ, e-mail, conflito de horário etc.).
- **Erros amigáveis:** o `erros.js` traduz os erros do banco (horário ocupado, e-mail já cadastrado, banco fora do ar...) em mensagens claras. O site mostra cada mensagem no campo certo.
- **Concorrência:** ações sensíveis rodam em **transação**. A troca de lugar por empresa parceira usa uma trava (`pg_advisory_xact_lock`) por sala e dia: se algo falhar, nada fica pela metade.

---

## Rotas da API

Todas as rotas começam com `/api`. 🔒 = precisa estar logado. 👑 = precisa ser super usuário.

| Método | Rota | O que faz |
|---|---|---|
| POST | `/api/cadastro` | Cria a conta e já devolve o token |
| POST | `/api/login` | Entra com e-mail e senha |
| GET | `/api/eu` 🔒 | Dados da conta logada |
| PUT | `/api/eu` 🔒 | Atualiza "Meus dados" |
| GET | `/api/agenda?inicio=AAAA-MM-DD&fim=AAAA-MM-DD` | Ocupação do período (login opcional) |
| POST | `/api/reservas` | Nova solicitação (login opcional) |
| GET | `/api/minhas-reservas` 🔒 | Solicitações do cliente |
| POST | `/api/reservas/:id/cancelar` 🔒 | Cliente cancela a própria solicitação |
| POST | `/api/reservas/:id/alteracao` 🔒 | Cliente pede alteração |
| GET | `/api/admin/reservas` 👑 | Todas as reservas (antes, roda o aceite de 48h) |
| POST | `/api/admin/reservas/:id/liberar` 👑 | Confirma e envia o e-mail de aceite |
| POST | `/api/admin/reservas/:id/recusar` 👑 | Recusa (`{ motivo }`) e envia o e-mail |
| POST | `/api/admin/reservas/:id/cancelar` 👑 | Cancela uma confirmada (`{ motivo }`) e envia o e-mail |
| POST | `/api/admin/alteracoes/:id/permitir` 👑 | Aplica o pedido de alteração e envia o e-mail |
| POST | `/api/admin/alteracoes/:id/recusar` 👑 | Recusa a alteração (`{ motivo }`) e envia o e-mail |
| GET | `/api/admin/usuarios` 👑 | Lista de usuários (somente leitura) |
| GET | `/api/admin/emails` 👑 | E-mails e situação do envio |
| POST | `/api/admin/emails/:id/reenviar` 👑 | Coloca um e-mail com erro na fila de novo |

---

## Banco de dados

O arquivo `banco/inpetu_hub.sql` é comentado parte por parte. Resumo:

| Tabela | Conteúdo |
|---|---|
| `usuarios` | Contas (pessoa ou empresa), senha com hash bcrypt, super usuário, conta principal |
| `empresas_parceiras` | CNPJs com prioridade (cadastro só pelo banco) |
| `salas` / `horarios` | Os 13 espaços, a visita guiada e as faixas de horário |
| `dias_bloqueados` | Dias em que o hub não aceita reservas |
| `reservas` | Solicitações de sala e de visita, com status, prioridade e quem analisou |
| `alteracoes_reserva` | Pedidos de alteração e as respostas |
| `emails` | Fila dos e-mails automáticos |
| `agenda_publica` (visão) | Reservas confirmadas, para mostrar a todos |

Regras garantidas pelo próprio banco, e não só pelo site:
- validação de CPF e CNPJ;
- proibição de conflito de horário;
- a prioridade de empresa parceira é definida na hora do pedido;
- a conta principal não pode perder o acesso de super usuário.

---

## Segurança

- As senhas são guardadas apenas como **hash bcrypt**. Nem o banco tem a senha original.
- O login usa **JWT** assinado com o `JWT_SECRET` e vale 8 horas.
- Todas as consultas usam **parâmetros** (`$1`, `$2`...), o que evita SQL injection.
- O servidor entrega **só os arquivos do site**: a pasta `servidor/` e o `.env` não ficam acessíveis pelo navegador.
- O `.env` e o `senha-admin.txt` estão no `.gitignore` e **não devem ir para o GitHub**.
- Super usuário e empresa parceira **só podem ser cadastrados pelo banco**.

---

## Problemas comuns

| Mensagem / sintoma | Solução |
|---|---|
| `Falta o JWT_SECRET no arquivo servidor/.env` | Crie o `.env` a partir do `.env.example` e preencha o `JWT_SECRET`. |
| "O servidor não conseguiu conectar ao banco de dados" | Confira se o PostgreSQL está ligado e se `DB_PASSWORD`, `DB_NAME` e `DB_PORT` estão certos no `.env`. |
| `relação "reservas" não existe` | O `DB_NAME` aponta para um banco onde o `inpetu_hub.sql` não foi executado. |
| `EADDRINUSE: porta 3000` | O servidor já está ligado em outro terminal. Feche esse terminal ou mude a `PORT`. |
| "Não foi possível falar com o servidor. Ele está ligado?" | Ligue o servidor com `npm start`, dentro da pasta `servidor`. |
| E-mails ficam "Na fila" | O `SMTP_HOST` está vazio ou o servidor não foi reiniciado depois de mudar o `.env`. |
| E-mail com "Erro no envio" ou `535 Authentication failed` | O `SMTP_USER` ou o `SMTP_PASS` está errado. No Brevo, use o login `@smtp-brevo.com` e a chave `xsmtpsib-...`, sem espaços. |
| O e-mail não chegou | Olhe a pasta de **spam** e confira se o remetente está verificado no Brevo. |
| Não consigo entrar como administrador | Rode `npm run definir-senha-admin` dentro da pasta `servidor`. |

---

Projeto acadêmico de extensão — **UniSENAI** · InPETU hub.
