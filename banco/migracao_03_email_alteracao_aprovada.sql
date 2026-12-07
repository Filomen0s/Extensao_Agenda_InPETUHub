/* =========================================================
   MIGRAÇÃO 03 - E-MAIL QUANDO A ALTERAÇÃO É APROVADA
   Rode UMA vez no banco que já existe (InPETUHub), no Query Tool do pgAdmin.
   Pode rodar de novo sem problema (não duplica nada).
   Quem for criar o banco do zero usa só o inpetu_hub.sql, que já tem isto.

   O cliente recebe um e-mail automático quando a equipe permite
   o pedido de alteração (novo dia, sala ou horário).
   ========================================================= */

-- Fecha alguma transação que tenha ficado aberta no pgAdmin
ROLLBACK;

-- Novo tipo de e-mail (precisa ficar fora do BEGIN/COMMIT)
ALTER TYPE tipo_email ADD VALUE IF NOT EXISTS 'alteracao-aprovada';
