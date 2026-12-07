/* =========================================================
   MIGRAÇÃO 02 - E-MAIL QUANDO A SOLICITAÇÃO É ACEITA
   Rode UMA vez no banco que já existe (InPETUHub), no Query Tool do pgAdmin.
   Pode rodar de novo sem problema (não duplica nada).
   Quem for criar o banco do zero usa só o inpetu_hub.sql, que já tem isto.

   O cliente recebe um e-mail automático quando a solicitação é aceita,
   tanto pela equipe (botão Liberar) quanto pelo sistema (sem resposta em 48h).
   ========================================================= */

-- Fecha alguma transação que tenha ficado aberta no pgAdmin
ROLLBACK;

-- Novo tipo de e-mail (precisa ficar fora do BEGIN/COMMIT)
ALTER TYPE tipo_email ADD VALUE IF NOT EXISTS 'reserva-aceita';
