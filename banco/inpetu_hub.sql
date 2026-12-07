/* =========================================================
   BANCO DE DADOS - InPETU hub (Agenda de reservas)
   PostgreSQL 13 ou mais novo

   ATENÇÃO: este arquivo ainda NÃO foi aplicado.
   Ele não cria o banco (database) nem conexões: só as tabelas.
   Quando for usar:
     1. Crie o banco, por exemplo:  CREATE DATABASE inpetu_hub;
     2. Conecte nele e rode este arquivo:
          psql -d inpetu_hub -f banco/inpetu_hub.sql
        (ou abra no pgAdmin > Query Tool e execute tudo)

   De onde vieram as informações (localStorage do site -> tabela):
     inpetuUsuarios  -> usuarios
     inpetuReservas  -> reservas (+ alteracoes_reserva para os pedidos de alteração)
     inpetuEmails    -> emails (fila dos e-mails automáticos)
     SALAS / HORARIOS / VISITA_GUIADA do index.js -> salas / horarios
     dias de "evento próprio" do hub -> dias_bloqueados

   O script roda dentro de uma transação: se der erro em qualquer parte,
   nada é criado pela metade.

   Não usa nenhuma extensão (nada de btree_gist ou pgcrypto): só recursos
   que já vêm no PostgreSQL. Assim funciona mesmo em computadores que
   bloqueiam as DLLs das extensões.
   ========================================================= */

-- Fecha alguma transação que ficou aberta por um erro anterior (comum no pgAdmin).
-- Se não houver nenhuma, o PostgreSQL só mostra um aviso e continua.
ROLLBACK;

BEGIN;


/* =========================================================
   1. TIPOS (os mesmos valores usados no site)
   ========================================================= */

CREATE TYPE tipo_conta AS ENUM ('pessoa', 'empresa');

CREATE TYPE tipo_solicitacao AS ENUM ('sala', 'visita');

-- RF17: status da solicitação. Toda solicitação nova começa "em-analise" (RN07)
CREATE TYPE status_reserva AS ENUM (
  'solicitada', 'em-analise', 'confirmada', 'recusada', 'cancelada', 'concluida'
);

CREATE TYPE status_alteracao AS ENUM ('pendente', 'aprovada', 'recusada');

CREATE TYPE tipo_email AS ENUM ('reserva-recusada', 'reserva-cancelada', 'alteracao-recusada',
                                'reserva-substituida',    -- pedido comum que perdeu o lugar para um parceiro
                                'reserva-aceita',         -- solicitação aceita (pela equipe ou em 48h)
                                'alteracao-aprovada');    -- pedido de alteração permitido pela equipe

CREATE TYPE status_email AS ENUM ('pendente', 'enviado', 'erro');


/* =========================================================
   2. FUNÇÕES DE VALIDAÇÃO (RNF07: CPF e CNPJ com dígitos verificadores)
   Mesma conta do cpfValido() e cnpjValido() do index.js.
   O documento é guardado só com números (sem pontos, barra e traço).
   ========================================================= */

CREATE OR REPLACE FUNCTION cpf_valido(cpf TEXT) RETURNS BOOLEAN AS $$
DECLARE
  soma INT;
  digito INT;
BEGIN
  -- 11 números, e não pode ser tudo igual (111.111.111-11 passa na conta, mas é inválido)
  IF cpf IS NULL OR cpf !~ '^\d{11}$' OR cpf = repeat(substr(cpf, 1, 1), 11) THEN
    RETURN FALSE;
  END IF;

  -- Posições 10 e 11 são os dígitos verificadores
  FOR pos IN 10..11 LOOP
    soma := 0;
    FOR i IN 1..pos - 1 LOOP
      soma := soma + substr(cpf, i, 1)::INT * (pos + 1 - i);
    END LOOP;
    digito := (soma * 10) % 11 % 10;
    IF digito <> substr(cpf, pos, 1)::INT THEN
      RETURN FALSE;
    END IF;
  END LOOP;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION cnpj_valido(cnpj TEXT) RETURNS BOOLEAN AS $$
DECLARE
  pesos INT[] := ARRAY[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  soma INT;
  resto INT;
  digito INT;
BEGIN
  IF cnpj IS NULL OR cnpj !~ '^\d{14}$' OR cnpj = repeat(substr(cnpj, 1, 1), 14) THEN
    RETURN FALSE;
  END IF;

  -- Posições 13 e 14 são os dígitos verificadores
  FOR pos IN 13..14 LOOP
    soma := 0;
    FOR i IN 1..pos - 1 LOOP
      -- 1º dígito usa os pesos a partir do 2º (5, 4, 3...); o 2º dígito usa todos
      soma := soma + substr(cnpj, i, 1)::INT * pesos[i + 14 - pos];
    END LOOP;
    resto := soma % 11;
    digito := CASE WHEN resto < 2 THEN 0 ELSE 11 - resto END;
    IF digito <> substr(cnpj, pos, 1)::INT THEN
      RETURN FALSE;
    END IF;
  END LOOP;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Atualiza a coluna "atualizado_em" sozinha em qualquer UPDATE
CREATE OR REPLACE FUNCTION marcar_atualizacao() RETURNS TRIGGER AS $$
BEGIN
  NEW.atualizado_em := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


/* =========================================================
   3. USUÁRIOS (pessoa física ou empresa)
   ========================================================= */

CREATE TABLE usuarios (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo             tipo_conta   NOT NULL,
  nome             VARCHAR(150) NOT NULL,        -- nome completo ou razão social
  documento        VARCHAR(14)  NOT NULL,        -- CPF (11) ou CNPJ (14), só números
  responsavel      VARCHAR(150),                 -- obrigatório para empresa
  email            VARCHAR(254) NOT NULL,
  ddi              VARCHAR(5)   NOT NULL DEFAULT '+55',
  telefone         VARCHAR(14)  NOT NULL,        -- só números, sem o DDI
  origem           VARCHAR(20)  NOT NULL,        -- "Como conheceu o InPETU hub?"
  senha_hash       VARCHAR(100) NOT NULL,        -- hash bcrypt (NUNCA a senha em texto)
  super_usuario    BOOLEAN      NOT NULL DEFAULT FALSE,
  principal        BOOLEAN      NOT NULL DEFAULT FALSE,  -- conta principal do hub (não perde o acesso)
  consentimento_em TIMESTAMPTZ  NOT NULL,        -- LGPD: quando autorizou o uso dos dados
  criado_em        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  atualizado_em    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT usuarios_nome_ck CHECK (length(trim(nome)) >= 3),

  -- Pessoa = CPF válido; empresa = CNPJ válido + responsável
  CONSTRAINT usuarios_documento_ck CHECK (
    (tipo = 'pessoa'  AND cpf_valido(documento)) OR
    (tipo = 'empresa' AND cnpj_valido(documento))
  ),
  CONSTRAINT usuarios_responsavel_ck CHECK (
    tipo = 'pessoa' OR length(trim(coalesce(responsavel, ''))) >= 3
  ),

  CONSTRAINT usuarios_email_ck CHECK (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),

  -- Brasil: DDD + número (10 ou 11). Outros países: 6 a 14 números
  CONSTRAINT usuarios_ddi_ck CHECK (ddi ~ '^\+\d{1,4}$'),
  CONSTRAINT usuarios_telefone_ck CHECK (
    (ddi = '+55'  AND telefone ~ '^\d{10,11}$') OR
    (ddi <> '+55' AND telefone ~ '^\d{6,14}$')
  ),

  CONSTRAINT usuarios_origem_ck CHECK (
    origem IN ('Site', 'Google', 'Instagram', 'Facebook', 'Indicação', 'Evento', 'Outro')
  ),

  -- A conta principal sempre é super usuário
  CONSTRAINT usuarios_principal_ck CHECK (NOT principal OR super_usuario)
);

-- RN02: CPF/CNPJ e e-mail não se repetem (e-mail sem diferenciar maiúsculas)
CREATE UNIQUE INDEX usuarios_documento_uq ON usuarios (documento);
CREATE UNIQUE INDEX usuarios_email_uq ON usuarios (lower(email));
-- Só pode existir uma conta principal
CREATE UNIQUE INDEX usuarios_principal_uq ON usuarios (principal) WHERE principal;

CREATE TRIGGER usuarios_atualizado_em
  BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION marcar_atualizacao();

/*
  Regras do super usuário (iguais às do site):
  - não pode alterar as próprias informações (a senha pode ser trocada pelo
    back-end, para permitir recuperação de senha);
  - a conta principal nunca perde o acesso de super usuário.
*/
CREATE OR REPLACE FUNCTION proteger_super_usuario() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.super_usuario AND
     (NEW.tipo, NEW.nome, NEW.documento, NEW.responsavel, NEW.email, NEW.ddi, NEW.telefone, NEW.origem)
     IS DISTINCT FROM
     (OLD.tipo, OLD.nome, OLD.documento, OLD.responsavel, OLD.email, OLD.ddi, OLD.telefone, OLD.origem)
  THEN
    RAISE EXCEPTION 'As informações do super usuário não podem ser alteradas.';
  END IF;

  IF OLD.principal AND (NOT NEW.principal OR NOT NEW.super_usuario) THEN
    RAISE EXCEPTION 'A conta principal não pode perder o acesso de super usuário.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER usuarios_proteger_super
  BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION proteger_super_usuario();

/*
  Empresas parceiras do InPETU: quem tem conta com um destes CNPJs tem prioridade
  na fila de pedidos. Cadastradas SÓ pelo banco (o site apenas lê esta tabela).
*/
CREATE TABLE empresas_parceiras (
  cnpj       VARCHAR(14)  PRIMARY KEY,              -- só os números
  nome       VARCHAR(150) NOT NULL,
  ativa      BOOLEAN      NOT NULL DEFAULT TRUE,     -- FALSE = deixou de ser parceira
  criado_em  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT parceiras_cnpj_ck CHECK (cnpj_valido(cnpj)),
  CONSTRAINT parceiras_nome_ck CHECK (length(trim(nome)) >= 2)
);

-- TRUE se o documento (CNPJ) for de uma empresa parceira ativa
CREATE OR REPLACE FUNCTION e_parceira(doc VARCHAR) RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM empresas_parceiras WHERE cnpj = doc AND ativa);
$$ LANGUAGE sql STABLE;


/* =========================================================
   4. SALAS E HORÁRIOS
   ========================================================= */

CREATE TABLE salas (
  id        VARCHAR(40)  PRIMARY KEY,           -- mesmo id do site (ex.: "coworking")
  nome      VARCHAR(80)  NOT NULL UNIQUE,
  imagem    VARCHAR(200) NOT NULL,
  e_visita  BOOLEAN      NOT NULL DEFAULT FALSE, -- TRUE só para a "Visita guiada" (RF15)
  ativa     BOOLEAN      NOT NULL DEFAULT TRUE   -- sala desativada não aceita reservas novas
);

CREATE TABLE horarios (
  id         VARCHAR(20) PRIMARY KEY,            -- mesmo id do site (ex.: "manha")
  inicio     TIME        NOT NULL,
  fim        TIME        NOT NULL,
  so_visita  BOOLEAN     NOT NULL DEFAULT FALSE, -- horários curtos da visita guiada

  CONSTRAINT horarios_periodo_ck CHECK (fim > inicio)
);

-- Dias em que o hub está ocupado com eventos próprios (ninguém pode reservar)
CREATE TABLE dias_bloqueados (
  data    DATE         PRIMARY KEY,
  motivo  VARCHAR(200) NOT NULL
);


/* =========================================================
   5. RESERVAS (solicitações de sala e de visita guiada)
   ========================================================= */

CREATE TABLE reservas (
  id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id             BIGINT REFERENCES usuarios (id) ON DELETE SET NULL, -- NULL = feita sem conta
  tipo                   tipo_solicitacao NOT NULL DEFAULT 'sala',  -- preenchido pelo gatilho
  status                 status_reserva   NOT NULL DEFAULT 'em-analise',
  data                   DATE        NOT NULL,
  sala_id                VARCHAR(40) NOT NULL REFERENCES salas (id),
  horario_id             VARCHAR(20) NOT NULL REFERENCES horarios (id),

  -- Copiados do horário pelo gatilho; servem para impedir horários sobrepostos
  hora_inicio            TIME NOT NULL,
  hora_fim               TIME NOT NULL,

  -- Dados do formulário (ficam guardados na reserva, mesmo se a conta mudar depois)
  nome                   VARCHAR(150) NOT NULL,
  documento              VARCHAR(14)  NOT NULL,   -- CPF ou CNPJ, só números
  email                  VARCHAR(254) NOT NULL,
  ddi                    VARCHAR(5)   NOT NULL DEFAULT '+55',
  telefone               VARCHAR(14)  NOT NULL,
  origem                 VARCHAR(20)  NOT NULL,
  tematica               TEXT         NOT NULL,
  consentimento_em       TIMESTAMPTZ  NOT NULL,   -- LGPD (RNF11)

  -- Análise feita pelo super usuário (liberar / recusar / cancelar)
  analisada_por_id       BIGINT REFERENCES usuarios (id) ON DELETE SET NULL,
  analisada_em           TIMESTAMPTZ,
  motivo                 TEXT,                    -- vai no e-mail automático
  cancelada_pelo_cliente BOOLEAN NOT NULL DEFAULT FALSE,

  -- Fila de pedidos (empresas parceiras e aceite automático)
  prioridade             BOOLEAN NOT NULL DEFAULT FALSE,  -- pedido de empresa parceira (o gatilho decide)
  aceita_automaticamente BOOLEAN NOT NULL DEFAULT FALSE,  -- ninguém respondeu em 48h: o sistema aceitou
  substituida_por_id     BIGINT REFERENCES reservas (id) ON DELETE SET NULL,  -- parceiro que ficou com o horário

  criada_em              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT reservas_nome_ck      CHECK (length(trim(nome)) >= 3),
  CONSTRAINT reservas_documento_ck CHECK (cpf_valido(documento) OR cnpj_valido(documento)),
  CONSTRAINT reservas_email_ck     CHECK (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  CONSTRAINT reservas_ddi_ck       CHECK (ddi ~ '^\+\d{1,4}$'),
  CONSTRAINT reservas_telefone_ck  CHECK (
    (ddi = '+55'  AND telefone ~ '^\d{10,11}$') OR
    (ddi <> '+55' AND telefone ~ '^\d{6,14}$')
  ),
  CONSTRAINT reservas_origem_ck CHECK (
    origem IN ('Site', 'Google', 'Instagram', 'Facebook', 'Indicação', 'Evento', 'Outro')
  ),
  CONSTRAINT reservas_tematica_ck CHECK (length(trim(tematica)) >= 10),

  -- Recusa e cancelamento feito pela equipe precisam de motivo (vai no e-mail)
  CONSTRAINT reservas_motivo_ck CHECK (
    status NOT IN ('recusada', 'cancelada')
    OR cancelada_pelo_cliente
    OR length(trim(coalesce(motivo, ''))) >= 5
  ),
  CONSTRAINT reservas_cliente_ck CHECK (NOT cancelada_pelo_cliente OR status = 'cancelada')
);

-- Usado para achar rápido as reservas de uma sala em um dia
CREATE INDEX reservas_sala_data_idx ON reservas (sala_id, data);
CREATE INDEX reservas_data_idx    ON reservas (data);
CREATE INDEX reservas_usuario_idx ON reservas (usuario_id);
CREATE INDEX reservas_status_idx  ON reservas (status);

-- Fila de pedidos em análise: parceiros primeiro, depois por ordem de chegada
CREATE INDEX reservas_fila_idx ON reservas (prioridade DESC, criada_em)
  WHERE status IN ('solicitada', 'em-analise');

CREATE TRIGGER reservas_atualizado_em
  BEFORE UPDATE ON reservas
  FOR EACH ROW EXECUTE FUNCTION marcar_atualizacao();

/*
  Antes de gravar uma reserva:
  - copia o início/fim do horário escolhido;
  - define o tipo (sala ou visita) pela sala;
  - confere se o horário combina com a sala (visita usa os horários de visita);
  - não deixa reservar no passado, em dia bloqueado ou em sala desativada.
*/
CREATE OR REPLACE FUNCTION preparar_reserva() RETURNS TRIGGER AS $$
DECLARE
  h horarios%ROWTYPE;
  s salas%ROWTYPE;
BEGIN
  SELECT * INTO h FROM horarios WHERE id = NEW.horario_id;
  SELECT * INTO s FROM salas    WHERE id = NEW.sala_id;

  IF h.id IS NULL OR s.id IS NULL THEN
    RAISE EXCEPTION 'Sala ou horário inexistente.';
  END IF;

  IF h.so_visita <> s.e_visita THEN
    RAISE EXCEPTION 'O horário % - % não pode ser usado em "%".', h.inicio, h.fim, s.nome;
  END IF;

  NEW.hora_inicio := h.inicio;
  NEW.hora_fim    := h.fim;
  NEW.tipo        := CASE WHEN s.e_visita THEN 'visita' ELSE 'sala' END;

  -- Só confere data/sala quando a reserva é nova ou muda de lugar (pedido de alteração)
  IF TG_OP = 'INSERT'
     OR NEW.data    IS DISTINCT FROM OLD.data
     OR NEW.sala_id IS DISTINCT FROM OLD.sala_id THEN

    IF NEW.data < CURRENT_DATE THEN
      RAISE EXCEPTION 'Não é possível reservar um dia que já passou.';
    END IF;

    IF EXISTS (SELECT 1 FROM dias_bloqueados WHERE data = NEW.data) THEN
      RAISE EXCEPTION 'O hub está fechado para eventos próprios em %.', to_char(NEW.data, 'DD/MM/YYYY');
    END IF;

    IF NOT s.ativa THEN
      RAISE EXCEPTION 'A sala "%" não está aceitando reservas.', s.nome;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reservas_preparar
  BEFORE INSERT OR UPDATE OF data, sala_id, horario_id ON reservas
  FOR EACH ROW EXECUTE FUNCTION preparar_reserva();

/*
  A prioridade é decidida pelo banco no momento do pedido, olhando o CNPJ
  da CONTA que pediu (não o que foi digitado no formulário).
  O nome "reservas_prioridade" roda depois do "reservas_preparar" e antes
  do "reservas_sem_conflito" (ordem alfabética).
*/
CREATE OR REPLACE FUNCTION definir_prioridade() RETURNS TRIGGER AS $$
BEGIN
  NEW.prioridade := COALESCE(
    (SELECT e_parceira(u.documento) FROM usuarios u WHERE u.id = NEW.usuario_id),
    FALSE
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reservas_prioridade
  BEFORE INSERT ON reservas
  FOR EACH ROW EXECUTE FUNCTION definir_prioridade();

/*
  RN06: a mesma sala não pode ter duas reservas ativas em horários que se cruzam
  (ex.: 08:00-18:00 bate com 14:00-18:00; 08:00-12:00 NÃO bate com 12:00-18:00).
  Recusadas e canceladas liberam o horário.

  A "trava" (pg_advisory_xact_lock) faz duas pessoas reservando a mesma sala
  no mesmo dia, ao mesmo tempo, esperarem uma pela outra: só a primeira consegue.
  A trava se solta sozinha no fim da transação.
*/
CREATE OR REPLACE FUNCTION impedir_conflito_reserva() RETURNS TRIGGER AS $$
BEGIN
  -- Reserva recusada/cancelada/concluída não ocupa horário
  IF NEW.status NOT IN ('solicitada', 'em-analise', 'confirmada') THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(NEW.sala_id || '|' || NEW.data::TEXT));

  IF EXISTS (
    SELECT 1
      FROM reservas r
     WHERE r.sala_id = NEW.sala_id
       AND r.data = NEW.data
       AND r.id <> NEW.id
       AND r.status IN ('solicitada', 'em-analise', 'confirmada')
       AND r.hora_inicio < NEW.hora_fim     -- os dois horários se cruzam
       AND NEW.hora_inicio < r.hora_fim
  ) THEN
    RAISE EXCEPTION 'Esse horário já está reservado para esta sala.'
      USING ERRCODE = 'exclusion_violation';   -- código 23P01, o back-end pode testar por ele
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- O nome começa com "reservas_s" para rodar DEPOIS do "reservas_preparar"
-- (o PostgreSQL executa os gatilhos em ordem alfabética), quando hora_inicio/hora_fim já estão preenchidos.
CREATE TRIGGER reservas_sem_conflito
  BEFORE INSERT OR UPDATE OF data, sala_id, horario_id, status ON reservas
  FOR EACH ROW EXECUTE FUNCTION impedir_conflito_reserva();


/* =========================================================
   6. PEDIDOS DE ALTERAÇÃO
   O cliente pede (com motivo), o super usuário permite ou recusa.
   Fica o histórico de todos os pedidos de cada reserva.
   ========================================================= */

CREATE TABLE alteracoes_reserva (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reserva_id           BIGINT NOT NULL REFERENCES reservas (id) ON DELETE CASCADE,
  status               status_alteracao NOT NULL DEFAULT 'pendente',

  -- Onde a reserva estava quando o pedido foi feito
  data_anterior        DATE        NOT NULL,
  sala_anterior_id     VARCHAR(40) NOT NULL REFERENCES salas (id),
  horario_anterior_id  VARCHAR(20) NOT NULL REFERENCES horarios (id),

  -- Para onde o cliente quer mudar
  nova_data            DATE        NOT NULL,
  nova_sala_id         VARCHAR(40) NOT NULL REFERENCES salas (id),
  novo_horario_id      VARCHAR(20) NOT NULL REFERENCES horarios (id),

  motivo               TEXT NOT NULL,          -- motivo do cliente (obrigatório)
  resposta             TEXT,                   -- motivo da recusa (vai no e-mail)
  respondida_por_id    BIGINT REFERENCES usuarios (id) ON DELETE SET NULL,
  pedida_em            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  respondida_em        TIMESTAMPTZ,

  CONSTRAINT alteracoes_motivo_ck   CHECK (length(trim(motivo)) >= 10),
  CONSTRAINT alteracoes_resposta_ck CHECK (
    status <> 'recusada' OR length(trim(coalesce(resposta, ''))) >= 5
  ),
  -- Pendente ainda não foi respondido; aprovado/recusado precisa ter a data da resposta
  CONSTRAINT alteracoes_resposta_data_ck CHECK ((status = 'pendente') = (respondida_em IS NULL)),
  -- O novo horário precisa ser diferente do atual
  CONSTRAINT alteracoes_diferente_ck CHECK (
    (nova_data, nova_sala_id, novo_horario_id) <> (data_anterior, sala_anterior_id, horario_anterior_id)
  )
);

-- Cada reserva só pode ter um pedido pendente por vez
CREATE UNIQUE INDEX alteracoes_uma_pendente_uq ON alteracoes_reserva (reserva_id) WHERE status = 'pendente';
CREATE INDEX alteracoes_status_idx ON alteracoes_reserva (status);


/* =========================================================
   7. E-MAILS AUTOMÁTICOS
   Funciona como uma fila: o back-end grava aqui com status "pendente"
   e um serviço de envio (ex.: Nodemailer) manda e marca como "enviado".
   ========================================================= */

CREATE TABLE emails (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reserva_id    BIGINT REFERENCES reservas (id) ON DELETE SET NULL,
  alteracao_id  BIGINT REFERENCES alteracoes_reserva (id) ON DELETE SET NULL,
  tipo          tipo_email   NOT NULL,
  para          VARCHAR(254) NOT NULL,
  assunto       VARCHAR(200) NOT NULL,
  corpo         TEXT         NOT NULL,
  status        status_email NOT NULL DEFAULT 'pendente',
  tentativas    INT          NOT NULL DEFAULT 0,
  erro          TEXT,                         -- mensagem do último erro de envio
  criado_em     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  enviado_em    TIMESTAMPTZ,

  CONSTRAINT emails_para_ck CHECK (para ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  CONSTRAINT emails_enviado_ck CHECK (status <> 'enviado' OR enviado_em IS NOT NULL)
);

CREATE INDEX emails_pendentes_idx ON emails (criado_em) WHERE status = 'pendente';


/* =========================================================
   8. VISÃO DA AGENDA PÚBLICA
   Só reservas confirmadas aparecem para todos (com o nome de quem reservou).
   As "em análise" só aparecem para o dono: ver a consulta de exemplo no fim.
   ========================================================= */

CREATE VIEW agenda_publica AS
SELECT r.data,
       r.sala_id,
       s.nome    AS sala,
       r.hora_inicio,
       r.hora_fim,
       r.nome    AS reservado_por,
       r.status
  FROM reservas r
  JOIN salas s ON s.id = r.sala_id
 WHERE r.status = 'confirmada';


/* =========================================================
   9. DADOS INICIAIS
   ========================================================= */

INSERT INTO salas (id, nome, imagem, e_visita) VALUES
  ('auditorio',           'Auditório',                   'img/salas/auditorio.png',           FALSE),
  ('sala-reuniao',        'Sala de Reunião',             'img/salas/sala-reuniao.png',        FALSE),
  ('coworking',           'Coworking',                   'img/salas/coworking.png',           FALSE),
  ('sala-reuniao-1',      'Sala de Reunião 1',           'img/salas/sala-reuniao-1.png',      FALSE),
  ('sala-reuniao-2',      'Sala de Reunião 2',           'img/salas/sala-reuniao-2.png',      FALSE),
  ('sala-pre-incubacao',  'Sala de Pré-Incubação',       'img/salas/sala-pre-incubacao.png',  FALSE),
  ('espaco-convivencia',  'Espaço de Convivência',       'img/salas/espaco-convivencia.png',  FALSE),
  ('sala-maker-via',      'Sala Maker VIA',              'img/salas/sala-maker-via.png',      FALSE),
  ('sala-via-hub',        'Sala VIA hub',                'img/salas/sala-via-hub.png',        FALSE),
  ('estudio-via',         'Estúdio VIA',                 'img/salas/estudio-via.png',         FALSE),
  ('lounge-via',          'Lounge VIA',                  'img/salas/lounge-via.png',          FALSE),
  ('distrito-inovacao-1', 'Sala Distrito de Inovação 1', 'img/salas/distrito-inovacao-1.png', FALSE),
  ('distrito-inovacao-2', 'Sala Distrito de Inovação 2', 'img/salas/distrito-inovacao-2.png', FALSE),
  ('visita-guiada',       'Visita guiada',               'img/salas/espaco-convivencia.png',  TRUE);

INSERT INTO horarios (id, inicio, fim, so_visita) VALUES
  ('manha',    '08:00', '12:00', FALSE),
  ('tarde',    '14:00', '18:00', FALSE),
  ('noite',    '19:00', '21:00', FALSE),
  ('integral', '08:00', '18:00', FALSE),
  ('meio',     '12:00', '18:00', FALSE),
  ('visita-1', '09:00', '10:00', TRUE),
  ('visita-2', '10:30', '11:30', TRUE),
  ('visita-3', '14:00', '15:00', TRUE),
  ('visita-4', '15:30', '16:30', TRUE);

/*
  Super usuário principal (o mesmo do protótipo: admin@inpetuhub.com.br).
  A senha NÃO fica neste arquivo: o valor abaixo não é um hash bcrypt válido,
  então ninguém consegue entrar com essa conta até o back-end definir a senha
  (ver "Definir a senha do administrador" nas consultas de exemplo, no fim).
*/
INSERT INTO usuarios (tipo, nome, responsavel, documento, email, ddi, telefone, origem,
                      senha_hash, super_usuario, principal, consentimento_em)
VALUES ('empresa', 'InPETU hub', 'Administrador', '11222333000181', 'admin@inpetuhub.com.br',
        '+55', '4837210000', 'Outro',
        'SENHA-NAO-DEFINIDA', TRUE, TRUE, NOW());

COMMIT;


/* =========================================================
   10. CONSULTAS DE EXEMPLO PARA O BACK-END (não são executadas)
   Use sempre parâmetros ($1, $2...) no código, nunca junte o texto
   digitado pelo usuário no SQL: isso evita SQL injection.
   ========================================================= */

/* --- Cadastrar super usuário (SÓ PELO BANCO: o site não tem essa opção) ---
   Rode no pgAdmin (Query Tool do banco InPETUHub), trocando o e-mail:
   1) A pessoa cria a conta normalmente no site (assim a senha dela fica certa).
   2) Dê o acesso:
UPDATE usuarios SET super_usuario = TRUE
 WHERE lower(email) = lower('email.da.pessoa@exemplo.com');

   Tirar o acesso (a conta principal nunca perde, o gatilho bloqueia):
UPDATE usuarios SET super_usuario = FALSE
 WHERE lower(email) = lower('email.da.pessoa@exemplo.com');

   Ver quem é super usuário:
SELECT id, nome, email, principal FROM usuarios WHERE super_usuario;

   Depois do UPDATE, a pessoa só precisa recarregar a página: o servidor
   confere o acesso no banco a cada pedido.
*/

/* --- Cadastrar empresa parceira (SÓ PELO BANCO) ---
   Contas cadastradas com este CNPJ passam a ter prioridade nos pedidos novos.
INSERT INTO empresas_parceiras (cnpj, nome) VALUES ('11222333000181', 'Nome da Empresa');

   Deixar de ser parceira:
UPDATE empresas_parceiras SET ativa = FALSE WHERE cnpj = '11222333000181';
*/

/* --- Definir a senha do administrador (rodar UMA vez pelo back-end) ---
   No Node: const hash = await bcrypt.hash(senhaEscolhida, 10);
UPDATE usuarios SET senha_hash = $1 WHERE principal;
*/

/* --- Criar conta (o back-end gera o senha_hash com bcrypt) ---
INSERT INTO usuarios (tipo, nome, documento, responsavel, email, ddi, telefone, origem,
                      senha_hash, consentimento_em)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
RETURNING id, tipo, nome, email, super_usuario;
*/

/* --- Login: busca pelo e-mail e compara a senha com bcrypt no back-end ---
SELECT id, nome, responsavel, tipo, senha_hash, super_usuario
  FROM usuarios
 WHERE lower(email) = lower($1);
*/

/* --- Meus dados (o gatilho bloqueia se for super usuário) ---
UPDATE usuarios
   SET tipo = $2, nome = $3, documento = $4, responsavel = $5,
       email = $6, ddi = $7, telefone = $8, origem = $9
 WHERE id = $1;
*/

/* --- Nova reserva (status começa "em-analise") ---
INSERT INTO reservas (usuario_id, data, sala_id, horario_id, nome, documento, email,
                      ddi, telefone, origem, tematica, consentimento_em)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
RETURNING id, status;
-- Se o horário já estiver ocupado, o banco devolve o erro 23P01
-- (gatilho "reservas_sem_conflito"): mostre "Esse horário acabou de ser reservado".
*/

/* --- Agenda de um dia: confirmadas para todos + as "em análise" de quem está logado ($2) ---
SELECT r.id, r.sala_id, s.nome AS sala, r.hora_inicio, r.hora_fim, r.nome, r.status
  FROM reservas r
  JOIN salas s ON s.id = r.sala_id
 WHERE r.data = $1
   AND (r.status = 'confirmada'
        OR (r.status IN ('solicitada', 'em-analise') AND r.usuario_id = $2))
 ORDER BY s.nome, r.hora_inicio;
*/

/* --- Horários ocupados de uma sala em um dia (para desabilitar no formulário) ---
SELECT horario_id, hora_inicio, hora_fim
  FROM reservas
 WHERE data = $1 AND sala_id = $2
   AND status IN ('solicitada', 'em-analise', 'confirmada');
*/

/* --- Minhas solicitações ---
SELECT r.*, a.status AS alteracao_status, a.nova_data, a.nova_sala_id, a.novo_horario_id, a.resposta
  FROM reservas r
  LEFT JOIN alteracoes_reserva a ON a.reserva_id = r.id
       AND a.id = (SELECT max(id) FROM alteracoes_reserva WHERE reserva_id = r.id)
 WHERE r.usuario_id = $1
 ORDER BY r.data DESC, r.hora_inicio DESC;
*/

/* --- Super usuário: liberar ---
UPDATE reservas
   SET status = 'confirmada', analisada_por_id = $2, analisada_em = NOW()
 WHERE id = $1 AND status IN ('solicitada', 'em-analise');
*/

/* --- Super usuário: recusar (ou cancelar) + e-mail automático, tudo junto ---
BEGIN;
UPDATE reservas
   SET status = 'recusada',            -- ou 'cancelada' (quando já estava confirmada)
       analisada_por_id = $2, analisada_em = NOW(), motivo = $3
 WHERE id = $1;
INSERT INTO emails (reserva_id, tipo, para, assunto, corpo)
VALUES ($1, 'reserva-recusada', $4, $5, $6);   -- ou 'reserva-cancelada'
COMMIT;
*/

/* --- Cliente: cancelar a própria solicitação ---
UPDATE reservas
   SET status = 'cancelada', cancelada_pelo_cliente = TRUE,
       analisada_por_id = $2, analisada_em = NOW()
 WHERE id = $1 AND usuario_id = $2
   AND status IN ('solicitada', 'em-analise', 'confirmada');
*/

/* --- Cliente: pedir alteração ---
INSERT INTO alteracoes_reserva (reserva_id, data_anterior, sala_anterior_id, horario_anterior_id,
                                nova_data, nova_sala_id, novo_horario_id, motivo)
SELECT r.id, r.data, r.sala_id, r.horario_id, $3, $4, $5, $6
  FROM reservas r
 WHERE r.id = $1 AND r.usuario_id = $2
   AND r.status IN ('solicitada', 'em-analise', 'confirmada');
*/

/* --- Super usuário: permitir alteração (move a reserva; o banco confere o conflito) ---
BEGIN;
UPDATE reservas r
   SET data = a.nova_data, sala_id = a.nova_sala_id, horario_id = a.novo_horario_id
  FROM alteracoes_reserva a
 WHERE a.id = $1 AND a.status = 'pendente' AND r.id = a.reserva_id;
UPDATE alteracoes_reserva
   SET status = 'aprovada', respondida_por_id = $2, respondida_em = NOW()
 WHERE id = $1;
COMMIT;
-- Se o novo horário já estiver ocupado, o primeiro UPDATE falha e nada muda.
*/

/* --- Super usuário: recusar alteração + e-mail ---
BEGIN;
UPDATE alteracoes_reserva
   SET status = 'recusada', resposta = $3, respondida_por_id = $2, respondida_em = NOW()
 WHERE id = $1 AND status = 'pendente';
INSERT INTO emails (reserva_id, alteracao_id, tipo, para, assunto, corpo)
SELECT a.reserva_id, a.id, 'alteracao-recusada', r.email, $4, $5
  FROM alteracoes_reserva a JOIN reservas r ON r.id = a.reserva_id
 WHERE a.id = $1;
COMMIT;
*/

/* --- Serviço de e-mail: pegar os pendentes e marcar o resultado ---
SELECT id, para, assunto, corpo FROM emails WHERE status = 'pendente' ORDER BY criado_em LIMIT 20;
UPDATE emails SET status = 'enviado', enviado_em = NOW(), tentativas = tentativas + 1 WHERE id = $1;
UPDATE emails SET status = 'erro', erro = $2, tentativas = tentativas + 1 WHERE id = $1;
*/

/* --- Marcar como concluídas as reservas confirmadas que já passaram (rodar 1x por dia) ---
UPDATE reservas SET status = 'concluida'
 WHERE status = 'confirmada' AND data < CURRENT_DATE;
*/
