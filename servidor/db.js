/* =========================================================
   CONEXÃO COM O POSTGRESQL (pool de conexões)
   Os dados de acesso ficam no arquivo .env (nunca no código).
   ========================================================= */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const { Pool, types } = require('pg');

// Colunas DATE voltam como texto "2026-12-10" (igual ao site usa),
// em vez de virar um Date do JavaScript com fuso horário.
types.setTypeParser(1082, (valor) => valor);

/*
  Duas formas de configurar:
  - Publicado (Neon): DATABASE_URL com o endereço completo do banco (usa SSL).
  - No computador: DB_HOST, DB_USER, DB_PASSWORD... do PostgreSQL local.
*/
const pool = new Pool(process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: true },
      max: 10
    }
  : {
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: Number(process.env.DB_PORT) || 5432,
      max: 10   // até 10 conexões abertas ao mesmo tempo
    });

// Se uma conexão parada cair (ex.: o PostgreSQL reiniciou), só avisa no
// console em vez de derrubar o servidor inteiro
pool.on('error', (erro) => console.error('Conexão com o banco caiu:', erro.message));

// Testa a conexão quando o servidor liga
if (!process.env.DATABASE_URL && !process.env.DB_PASSWORD) {
  console.error('⚠️  DB_PASSWORD está vazio no arquivo servidor/.env: coloque a senha do seu PostgreSQL.');
}
pool.query('SELECT 1')
  .then(() => console.log('Conexão com o banco bem sucedida! ✅'))
  .catch((erro) => console.error('Falha na conexão com o banco de dados! ❌', erro.message));

/*
  Para várias consultas que precisam dar certo juntas (ex.: recusar a reserva
  E registrar o e-mail). Se qualquer uma falhar, desfaz tudo (ROLLBACK).
  A conexão sempre volta para o pool no "finally".
*/
async function transacao(funcao) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await funcao(client);
    await client.query('COMMIT');
    return resultado;
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}

module.exports = { pool, transacao };
