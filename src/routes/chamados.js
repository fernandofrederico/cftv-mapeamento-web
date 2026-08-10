const express = require('express');

const { requireAuth, requireAdmin } = require('../middlewares/auth');
const { getDatabasePool } = require('../config/database');

const router = express.Router();

const CAMPOS_LISTA = `
  c.id, c.tipo, c.titulo, c.descricao, c.status, c.prioridade,
  c.caixa_id, c.camera_id, c.equipamento_outro,
  c.data_prevista, c.data_conclusao,
  c.aberto_por_nome, c.responsavel_nome,
  c.criado_em, c.atualizado_em,
  caixa.codigo AS caixa_codigo,
  camera.numero AS camera_numero, camera.nome AS camera_nome,
  caixaDaCamera.codigo AS camera_caixa_codigo
`;

const JOINS_LISTA = `
  FROM chamados AS c
  LEFT JOIN caixas AS caixa ON caixa.id = c.caixa_id
  LEFT JOIN cameras AS camera ON camera.id = c.camera_id
  LEFT JOIN caixas AS caixaDaCamera ON caixaDaCamera.id = camera.caixa_id
`;

const RESPOSTA_STATUS = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  resolvido: 'Resolvido',
  cancelado: 'Cancelado',
};

const RESPOSTA_PRIORIDADE = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  urgente: 'Urgente',
};

function rotuloEquipamento(linha) {
  if (linha.camera_id) {
    const nomeCamera = linha.camera_numero || linha.camera_nome
      ? `${linha.camera_numero || ''} ${linha.camera_nome || ''}`.trim()
      : `câmera #${linha.camera_id}`;
    return `${linha.camera_caixa_codigo || '—'} · Câmera ${nomeCamera}`;
  }

  if (linha.caixa_id) {
    return linha.caixa_codigo || `Caixa #${linha.caixa_id}`;
  }

  return linha.equipamento_outro || 'Não especificado';
}

function chaveEquipamento(linha) {
  if (linha.camera_id) return `camera:${linha.camera_id}`;
  if (linha.caixa_id) return `caixa:${linha.caixa_id}`;
  if (linha.equipamento_outro) return `outro:${linha.equipamento_outro.trim().toLowerCase()}`;
  return 'nao-especificado';
}

async function buscarListasDeApoio(pool) {
  const [caixas] = await pool.query('SELECT id, codigo FROM caixas ORDER BY codigo');
  const [cameras] = await pool.query(`
    SELECT camera.id, camera.numero, camera.nome, caixa.codigo AS caixa_codigo
    FROM cameras AS camera
    INNER JOIN caixas AS caixa ON caixa.id = camera.caixa_id
    ORDER BY caixa.codigo, camera.porta
  `);
  return { caixas, cameras };
}

router.get('/chamados', requireAuth, async (req, res, next) => {
  try {
    const pool = getDatabasePool();

    const filtroStatus = req.query.status || '';
    const filtroTipo = req.query.tipo || '';

    const condicoes = [];
    const parametros = [];

    if (filtroStatus) {
      condicoes.push('c.status = ?');
      parametros.push(filtroStatus);
    }

    if (filtroTipo) {
      condicoes.push('c.tipo = ?');
      parametros.push(filtroTipo);
    }

    const whereSql = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

    const [chamados] = await pool.query(
      `SELECT ${CAMPOS_LISTA} ${JOINS_LISTA} ${whereSql} ORDER BY c.status = 'resolvido' OR c.status = 'cancelado', c.prioridade = 'urgente' DESC, c.criado_em DESC`,
      parametros
    );

    // --- Todos os chamados (sem filtro) só pra montar o ranking de recorrência ---
    const [todosParaRanking] = await pool.query(`SELECT ${CAMPOS_LISTA} ${JOINS_LISTA}`);

    const contagem = new Map();
    todosParaRanking.forEach((linha) => {
      const chave = chaveEquipamento(linha);
      if (chave === 'nao-especificado') return;

      const atual = contagem.get(chave) || {
        equipamento: rotuloEquipamento(linha),
        total: 0,
        consertos: 0,
      };
      atual.total += 1;
      if (linha.tipo === 'conserto') atual.consertos += 1;
      contagem.set(chave, atual);
    });

    const recorrentes = Array.from(contagem.values())
      .filter((item) => item.total > 1)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    const indicadores = {
      abertos: todosParaRanking.filter((c) => c.status === 'aberto').length,
      emAndamento: todosParaRanking.filter((c) => c.status === 'em_andamento').length,
      resolvidos: todosParaRanking.filter((c) => c.status === 'resolvido').length,
      preventivasPendentes: todosParaRanking.filter(
        (c) => c.tipo === 'preventiva' && c.status !== 'resolvido' && c.status !== 'cancelado'
      ).length,
    };

    const chamadosComRotulo = chamados.map((c) => ({
      ...c,
      equipamento: rotuloEquipamento(c),
      status_rotulo: RESPOSTA_STATUS[c.status] || c.status,
      prioridade_rotulo: RESPOSTA_PRIORIDADE[c.prioridade] || c.prioridade,
    }));

    return res.render('chamados', {
      titulo: 'Chamados',
      usuario: req.session.usuario,
      chamados: chamadosComRotulo,
      recorrentes,
      indicadores,
      filtroStatus,
      filtroTipo,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.get('/chamados/novo', requireAdmin, async (req, res, next) => {
  try {
    const pool = getDatabasePool();
    const { caixas, cameras } = await buscarListasDeApoio(pool);

    return res.render('chamado-novo', {
      titulo: 'Novo chamado',
      usuario: req.session.usuario,
      caixas,
      cameras,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.post('/chamados', requireAdmin, async (req, res, next) => {
  try {
    const tipo = req.body.tipo === 'preventiva' ? 'preventiva' : 'conserto';
    const titulo = String(req.body.titulo || '').trim();
    const descricao = String(req.body.descricao || '').trim();
    const prioridade = ['baixa', 'media', 'alta', 'urgente'].includes(req.body.prioridade)
      ? req.body.prioridade
      : 'media';

    const origemEquipamento = req.body.equipamento_tipo;
    const caixaId = origemEquipamento === 'caixa' && req.body.caixa_id
      ? Number(req.body.caixa_id)
      : null;
    const cameraId = origemEquipamento === 'camera' && req.body.camera_id
      ? Number(req.body.camera_id)
      : null;
    const equipamentoOutro = origemEquipamento === 'outro'
      ? String(req.body.equipamento_outro || '').trim()
      : null;

    const dataPrevista = req.body.data_prevista || null;
    const responsavelNome = String(req.body.responsavel_nome || '').trim() || null;

    const jaConcluido = req.body.ja_concluido === 'on';
    const solucao = jaConcluido ? String(req.body.solucao || '').trim() || null : null;
    const dataConclusao = jaConcluido
      ? (req.body.data_conclusao ? new Date(`${req.body.data_conclusao}T12:00:00`) : new Date())
      : null;
    const statusInicial = jaConcluido ? 'resolvido' : 'aberto';

    if (!titulo) {
      const pool = getDatabasePool();
      const { caixas, cameras } = await buscarListasDeApoio(pool);

      return res.status(400).render('chamado-novo', {
        titulo: 'Novo chamado',
        usuario: req.session.usuario,
        caixas,
        cameras,
        erro: 'Informe pelo menos um título para o chamado.',
      });
    }

    const pool = getDatabasePool();
    const ator = req.session.usuario;

    const [resultado] = await pool.query(
      `INSERT INTO chamados
         (tipo, titulo, descricao, caixa_id, camera_id, equipamento_outro,
          prioridade, data_prevista, responsavel_nome,
          aberto_por_nome, aberto_por_email, status, solucao, data_conclusao)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tipo, titulo, descricao, caixaId, cameraId, equipamentoOutro,
        prioridade, dataPrevista, responsavelNome,
        ator.nome, ator.email, statusInicial, solucao, dataConclusao,
      ]
    );

    const descricaoEventoInicial = jaConcluido
      ? `Manutenção registrada já como concluída.${solucao ? ` Solução: ${solucao}` : ''}`
      : 'Chamado aberto.';

    await pool.query(
      `INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome, autor_email)
       VALUES (?, 'criacao', ?, ?, ?)`,
      [resultado.insertId, descricaoEventoInicial, ator.nome, ator.email]
    );

    return res.redirect(`/chamados/${resultado.insertId}`);
  } catch (erro) {
    return next(erro);
  }
});

router.get('/chamados/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.redirect('/chamados');
    }

    const pool = getDatabasePool();

    const [linhas] = await pool.query(
      `SELECT ${CAMPOS_LISTA} ${JOINS_LISTA} WHERE c.id = ?`,
      [id]
    );

    const chamado = linhas[0];

    if (!chamado) {
      return res.status(404).render('chamados', {
        titulo: 'Chamados',
        usuario: req.session.usuario,
        chamados: [],
        recorrentes: [],
        indicadores: { abertos: 0, emAndamento: 0, resolvidos: 0, preventivasPendentes: 0 },
        filtroStatus: '',
        filtroTipo: '',
        erro: 'Chamado não encontrado.',
      });
    }

    const [historico] = await pool.query(
      `SELECT id, tipo_evento, descricao, autor_nome, criado_em
       FROM chamados_historico
       WHERE chamado_id = ?
       ORDER BY criado_em ASC, id ASC`,
      [id]
    );

    // outros chamados do mesmo equipamento, pra mostrar o historico de recorrencia
    let outrosDoEquipamento = [];
    if (chamado.caixa_id) {
      const [linhas2] = await pool.query(
        `SELECT id, titulo, status, tipo, criado_em FROM chamados
         WHERE caixa_id = ? AND id != ? ORDER BY criado_em DESC`,
        [chamado.caixa_id, id]
      );
      outrosDoEquipamento = linhas2;
    } else if (chamado.camera_id) {
      const [linhas2] = await pool.query(
        `SELECT id, titulo, status, tipo, criado_em FROM chamados
         WHERE camera_id = ? AND id != ? ORDER BY criado_em DESC`,
        [chamado.camera_id, id]
      );
      outrosDoEquipamento = linhas2;
    }

    return res.render('chamado-detalhe', {
      titulo: `Chamado #${chamado.id}`,
      usuario: req.session.usuario,
      chamado: {
        ...chamado,
        equipamento: rotuloEquipamento(chamado),
        status_rotulo: RESPOSTA_STATUS[chamado.status] || chamado.status,
        prioridade_rotulo: RESPOSTA_PRIORIDADE[chamado.prioridade] || chamado.prioridade,
      },
      historico,
      outrosDoEquipamento,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.post('/chamados/:id/comentario', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const comentario = String(req.body.comentario || '').trim();

    if (!Number.isInteger(id) || !comentario) {
      return res.redirect(`/chamados/${id}`);
    }

    const pool = getDatabasePool();
    const ator = req.session.usuario;

    await pool.query(
      `INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome, autor_email)
       VALUES (?, 'comentario', ?, ?, ?)`,
      [id, comentario, ator.nome, ator.email]
    );

    return res.redirect(`/chamados/${id}`);
  } catch (erro) {
    return next(erro);
  }
});

router.post('/chamados/:id/status', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const novoStatus = req.body.status;
    const solucao = String(req.body.solucao || '').trim();
    const responsavelNome = String(req.body.responsavel_nome || '').trim();

    if (!Number.isInteger(id) || !RESPOSTA_STATUS[novoStatus]) {
      return res.redirect(`/chamados/${id}`);
    }

    const pool = getDatabasePool();
    const ator = req.session.usuario;

    const campos = ['status = ?'];
    const valores = [novoStatus];

    if (responsavelNome) {
      campos.push('responsavel_nome = ?', 'responsavel_email = ?');
      valores.push(responsavelNome, ator.email);
    }

    if (novoStatus === 'resolvido') {
      campos.push('data_conclusao = NOW()');
      if (solucao) {
        campos.push('solucao = ?');
        valores.push(solucao);
      }
    }

    valores.push(id);

    await pool.query(`UPDATE chamados SET ${campos.join(', ')} WHERE id = ?`, valores);

    const descricaoEvento = solucao
      ? `Status alterado para "${RESPOSTA_STATUS[novoStatus]}". Solução registrada: ${solucao}`
      : `Status alterado para "${RESPOSTA_STATUS[novoStatus]}".`;

    await pool.query(
      `INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome, autor_email)
       VALUES (?, 'status', ?, ?, ?)`,
      [id, descricaoEvento, ator.nome, ator.email]
    );

    return res.redirect(`/chamados/${id}`);
  } catch (erro) {
    return next(erro);
  }
});

module.exports = router;
