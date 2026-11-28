// Correção documental do atendimento de 14/11/2026. O histórico impede reaplicação.
module.exports = async function corrigirDataTotem(getPool) {
  const db = await getPool().getConnection();
  const evento = 'Data do serviço corrigida de 28/11/2026 para 14/11/2026 conforme relatório técnico do totem.';
  try {
    await db.beginTransaction();
    const [rows] = await db.query(
      `SELECT id FROM chamados WHERE id = 3 AND status = 'resolvido'
       AND titulo = 'Reparo de áudio do interfone do totem de visitantes'
       AND DATE(criado_em) = '2026-11-28' AND DATE(data_conclusao) = '2026-11-28' FOR UPDATE`
    );
    if (rows.length) {
      const [historico] = await db.query('SELECT id FROM chamados_historico WHERE chamado_id = 3 AND descricao = ?', [evento]);
      if (!historico.length) {
        await db.query("UPDATE chamados SET data_conclusao = '2026-11-14' WHERE id = 3");
        await db.query("INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome) VALUES (3, 'edicao', ?, 'Sistema')", [evento]);
      }
    }
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
};
