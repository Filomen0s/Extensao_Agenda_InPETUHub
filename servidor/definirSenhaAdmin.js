/* =========================================================
   DEFINIR A SENHA DO ADMINISTRADOR (rodar uma vez)
   O banco cria a conta admin@inpetuhub.com.br sem senha válida.
   Rode:  npm run definir-senha-admin   e digite a senha nova.
   ========================================================= */

const readline = require('readline');
const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const leitor = readline.createInterface({ input: process.stdin, output: process.stdout });

leitor.question('Nova senha do administrador (mínimo 6 caracteres): ', async (senha) => {
  leitor.close();

  try {
    if (senha.length < 6) {
      console.log('A senha precisa ter pelo menos 6 caracteres. Nada foi alterado.');
      return;
    }

    const senhaHash = await bcrypt.hash(senha, 10);
    const { rows } = await pool.query(
      'UPDATE usuarios SET senha_hash = $1 WHERE principal RETURNING email',
      [senhaHash]
    );

    if (rows.length === 0) {
      console.log('Não achei a conta principal. Você rodou o banco/inpetu_hub.sql?');
    } else {
      console.log(`Senha definida! Entre no site com ${rows[0].email} e a senha que você digitou.`);
    }
  } catch (erro) {
    console.error('Não foi possível definir a senha:', erro.message);
  } finally {
    await pool.end();
  }
});
