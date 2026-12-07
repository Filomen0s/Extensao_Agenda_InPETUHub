/* =========================================================
   MIGRAÇÃO 01 - EMPRESAS PARCEIRAS, PRIORIDADE E ACEITE EM 48H
   Rode UMA vez no banco que já existe (InPETUHub), no Query Tool do pgAdmin.
   Pode rodar de novo sem problema (não duplica nada).
   Quem for criar o banco do zero usa só o inpetu_hub.sql, que já tem tudo isto.

   Regras:
   - Conta cadastrada com o CNPJ de uma empresa parceira tem prioridade:
     os pedidos dela ficam no topo da fila (entre parceiros, quem pediu primeiro).
   - Se um parceiro pedir a mesma sala e horário de um pedido comum ainda
     em análise, fica com o lugar; o pedido comum é recusado com e-mail.
     Parceiro não tira o lugar de outro parceiro nem de reserva já confirmada.
   - Pedido que ninguém aceitar ou recusar em 48h é aceito pelo sistema
     (quem faz isso é o servidor Node, a cada minuto).
   ========================================================= */

-- Fecha alguma transação que tenha ficado aberta no pgAdmin
ROLLBACK;

-- Novo tipo de e-mail (precisa ficar fora do BEGIN/COMMIT)
ALTER TYPE tipo_email ADD VALUE IF NOT EXISTS 'reserva-substituida';

BEGIN;

-- Empresas parceiras: cadastradas SÓ pelo banco (o site apenas lê)
CREATE TABLE IF NOT EXISTS empresas_parceiras (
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

ALTER TABLE reservas
  ADD COLUMN IF NOT EXISTS prioridade             BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS aceita_automaticamente BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS substituida_por_id     BIGINT REFERENCES reservas (id) ON DELETE SET NULL;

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

DROP TRIGGER IF EXISTS reservas_prioridade ON reservas;
CREATE TRIGGER reservas_prioridade
  BEFORE INSERT ON reservas
  FOR EACH ROW EXECUTE FUNCTION definir_prioridade();

-- Fila de pedidos em análise: parceiros primeiro, depois por ordem de chegada
CREATE INDEX IF NOT EXISTS reservas_fila_idx
  ON reservas (prioridade DESC, criada_em)
  WHERE status IN ('solicitada', 'em-analise');

COMMIT;


/* --- Cadastrar uma empresa parceira (CNPJ só com números) ---
INSERT INTO empresas_parceiras (cnpj, nome) VALUES ('11222333000181', 'Nome da Empresa');

   Deixar de ser parceira (os pedidos novos perdem a prioridade):
UPDATE empresas_parceiras SET ativa = FALSE WHERE cnpj = '11222333000181';

   Ver as parceiras e quantas contas cada uma tem:
SELECT p.cnpj, p.nome, p.ativa, count(u.id) AS contas
  FROM empresas_parceiras p
  LEFT JOIN usuarios u ON u.documento = p.cnpj
 GROUP BY p.cnpj
 ORDER BY p.nome;
*/
