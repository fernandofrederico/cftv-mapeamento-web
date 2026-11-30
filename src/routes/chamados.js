const express = require('express');

const { requireAuth, requireAdmin } = require('../middlewares/auth');
const { getDatabasePool } = require('../config/database');

const multer = require('multer');
const router = express.Router();
const receberArquivo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 256 },
}).single('anexo');

function receberAnexo(req, res, next) {
  receberArquivo(req, res, (erro) => {
    if (erro) return res.status(400).send('Envie um arquivo por vez, com até 3 MB.');
    if (!req.file) return next();
    const dados = req.file.buffer;
    if (dados.subarray(0, 5).toString() === '%PDF-') req.file.tipo = 'application/pdf';
    else if (dados.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) req.file.tipo = 'image/png';
    else if (dados.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) req.file.tipo = 'image/jpeg';
    else return res.status(400).send('Selecione uma foto JPG ou PNG ou um documento PDF.');
    next();
  });
}

const fs = require('node:fs');
const path = require('node:path');

async function prepararTabelaAnexos(pool) {
  try {
    await pool.query('SELECT id FROM chamados_anexos LIMIT 0');
  } catch (erro) {
    if (erro.code !== 'ER_NO_SUCH_TABLE') throw erro;
    const sql = await fs.promises.readFile(path.join(__dirname, '../../sql/013_chamados_anexos.sql'), 'utf8');
    await pool.query(sql);
  }
}

async function listarAnexos(pool, id) {
  try {
    const [linhas] = await pool.query(
      'SELECT id, nome, autor, tipo FROM chamados_anexos WHERE chamado_id = ? ORDER BY id', [id]
    );
    return linhas;
  } catch (erro) {
    if (erro.code === 'ER_NO_SUCH_TABLE') return [];
    throw erro;
  }
}

async function salvarAnexo(conexao, chamadoId, arquivo, autor) {
  const extensao = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }[arquivo.tipo];
  const base = arquivo.originalname.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} _-]/gu, '_').slice(0, 200);
  await conexao.query(
    'INSERT INTO chamados_anexos (chamado_id, nome, tipo, dados, autor) VALUES (?, ?, ?, ?, ?)',
    [chamadoId, (base || 'anexo') + '.' + extensao, arquivo.tipo, arquivo.buffer, autor]
  );
}

const RESPOSTA_STATUS = {
  aberto: 'Em aberto',
  em_andamento: 'Em andamento',
  resolvido: 'Concluído',
  cancelado: 'Cancelado',
};

const RESPOSTA_PRIORIDADE = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  urgente: 'Urgente',
};

function dataValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(valor + 'T12:00:00Z');
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
}

function rotuloEquipamentoLinha(linha) {
  if (linha.caixa_id) {
    return { chave: `caixa:${linha.caixa_id}`, label: linha.caixa_codigo || `Caixa #${linha.caixa_id}` };
  }

  if (linha.camera_id) {
    const nomeCamera = [linha.camera_numero, linha.camera_nome].filter(Boolean).join(' · ') || `câmera #${linha.camera_id}`;
    return { chave: `camera:${linha.camera_id}`, label: `${linha.camera_caixa_codigo || '—'} · ${nomeCamera}` };
  }

  return null;
}

async function buscarEquipamentosDosChamados(pool, idsChamados) {
  const mapa = new Map();

  if (idsChamados.length === 0) {
    return mapa;
  }

  const [linhas] = await pool.query(
    `SELECT ce.chamado_id, ce.caixa_id, ce.camera_id,
            caixa.codigo AS caixa_codigo,
            camera.numero AS camera_numero, camera.nome AS camera_nome,
            caixaCam.codigo AS camera_caixa_codigo
     FROM chamados_equipamentos AS ce
     LEFT JOIN caixas AS caixa ON caixa.id = ce.caixa_id
     LEFT JOIN cameras AS camera ON camera.id = ce.camera_id
     LEFT JOIN caixas AS caixaCam ON caixaCam.id = camera.caixa_id
     WHERE ce.chamado_id IN (?)`,
    [idsChamados]
  );

  linhas.forEach((linha) => {
    const item = rotuloEquipamentoLinha(linha);
    if (!item) return;

    if (!mapa.has(linha.chamado_id)) {
      mapa.set(linha.chamado_id, []);
    }
    mapa.get(linha.chamado_id).push(item);
  });

  return mapa;
}

function resumoEquipamentos(itens, equipamentoOutro) {
  const labels = itens.map((i) => i.label);
  if (equipamentoOutro) labels.push(equipamentoOutro);

  if (labels.length === 0) return 'Não especificado';
  if (labels.length <= 2) return labels.join(', ');
  return `${labels.slice(0, 2).join(', ')} e mais ${labels.length - 2}`;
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

function paraArrayDeIds(valor) {
  return []
    .concat(valor || [])
    .map(Number)
    .filter(id => Number.isSafeInteger(id) && id > 0)
    .filter((id, i, ids) => ids.indexOf(id) === i);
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

    const [chamadosBase] = await pool.query(
      `SELECT c.id, c.tipo, c.titulo, c.status, c.prioridade, c.equipamento_outro,
              c.criado_em, c.atualizado_em, DATE_FORMAT(c.data_conclusao, '%d/%m/%Y') AS data_servico
       FROM chamados AS c
       ${whereSql}
       ORDER BY (c.status = 'resolvido' OR c.status = 'cancelado'),
                (c.prioridade = 'urgente') DESC,
                c.criado_em DESC`,
      parametros
    );

    // --- Todos os chamados (sem filtro) só pra montar o ranking de recorrência ---
    const [todosBase] = await pool.query(
      `SELECT id, tipo, status, equipamento_outro FROM chamados`
    );

    const equipamentosPorChamado = await buscarEquipamentosDosChamados(
      pool,
      chamadosBase.map((c) => c.id)
    );
    const equipamentosPorChamadoTodos = await buscarEquipamentosDosChamados(
      pool,
      todosBase.map((c) => c.id)
    );

    // --- Ranking de equipamentos recorrentes ---
    const contagem = new Map();
    todosBase.forEach((c) => {
      const itens = equipamentosPorChamadoTodos.get(c.id) || [];
      itens.forEach((item) => {
        const atual = contagem.get(item.chave) || { equipamento: item.label, total: 0, consertos: 0 };
        atual.total += 1;
        if (c.tipo === 'conserto') atual.consertos += 1;
        contagem.set(item.chave, atual);
      });
    });

    const recorrentes = Array.from(contagem.values())
      .filter((item) => item.total > 1)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    const indicadores = {
      abertos: todosBase.filter((c) => c.status === 'aberto').length,
      emAndamento: todosBase.filter((c) => c.status === 'em_andamento').length,
      resolvidos: todosBase.filter((c) => c.status === 'resolvido').length,
      preventivasPendentes: todosBase.filter(
        (c) => c.tipo === 'preventiva' && c.status !== 'resolvido' && c.status !== 'cancelado'
      ).length,
    };

    const chamados = chamadosBase.map((c) => {
      const itens = equipamentosPorChamado.get(c.id) || [];
      return {
        ...c,
        equipamento: resumoEquipamentos(itens, c.equipamento_outro),
        status_rotulo: RESPOSTA_STATUS[c.status] || c.status,
        prioridade_rotulo: RESPOSTA_PRIORIDADE[c.prioridade] || c.prioridade,
      };
    });

    return res.render('chamados', {
      titulo: 'Chamados',
      usuario: req.session.usuario,
      chamados,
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

router.get('/chamados/novo', requireAuth, async (req, res, next) => {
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

router.post('/chamados', requireAuth, receberAnexo, async (req, res, next) => {
  try {
    const tipo = req.body.tipo === 'preventiva' ? 'preventiva' : 'conserto';
    const titulo = String(req.body.titulo || '').trim();
    const descricao = String(req.body.descricao || '').trim();
    const prioridade = ['baixa', 'media', 'alta', 'urgente'].includes(req.body.prioridade)
      ? req.body.prioridade
      : 'media';

    const caixaIds = paraArrayDeIds(req.body.caixa_ids);
    const cameraIds = paraArrayDeIds(req.body.camera_ids);
    const equipamentoOutro = String(req.body.equipamento_outro || '').trim() || null;

    const administrador = req.session.usuario.perfil === 'administrador';
    const dataPrevista = administrador ? req.body.data_prevista || null : null;
    if (dataPrevista && !dataValida(dataPrevista)) return res.status(400).send('Informe uma data prevista válida.');
    const responsavelNome = administrador ? String(req.body.responsavel_nome || '').trim() || null : null;

    const jaConcluido = administrador && req.body.ja_concluido === 'on';
    const solucao = jaConcluido ? String(req.body.solucao || '').trim() || null : null;
    if (jaConcluido && !dataValida(req.body.data_conclusao)) {
      return res.status(400).send('Informe a data real do serviço concluído.');
    }
    const dataConclusao = jaConcluido ? req.body.data_conclusao : null;
    const statusInicial = jaConcluido ? 'resolvido' : 'aberto';

    if (!titulo || (caixaIds.length === 0 && cameraIds.length === 0 && !equipamentoOutro)) {
      const pool = getDatabasePool();
      const { caixas, cameras } = await buscarListasDeApoio(pool);

      return res.status(400).render('chamado-novo', {
        titulo: 'Novo chamado',
        usuario: req.session.usuario,
        caixas,
        cameras,
        erro: 'Informe um título e pelo menos um equipamento (caixa, câmera ou outro).',
      });
    }

    const pool = getDatabasePool();
    const ator = req.session.usuario;

    if (req.file) await prepararTabelaAnexos(pool);
    const conexao = await pool.getConnection();
    let chamadoId;
    try {
      await conexao.beginTransaction();
      const [resultado] = await conexao.query(
        `INSERT INTO chamados
           (tipo, titulo, descricao, equipamento_outro,
            prioridade, data_prevista, responsavel_nome,
            aberto_por_nome, aberto_por_email, status, solucao, data_conclusao)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tipo, titulo, descricao, equipamentoOutro,
          prioridade, dataPrevista, responsavelNome,
          ator.nome, ator.email, statusInicial, solucao, dataConclusao,
        ]
      );

      chamadoId = resultado.insertId;

      for (const caixaId of caixaIds) {
        await conexao.query(
          'INSERT INTO chamados_equipamentos (chamado_id, caixa_id) VALUES (?, ?)',
          [chamadoId, caixaId]
        );
      }

      for (const cameraId of cameraIds) {
        await conexao.query(
          'INSERT INTO chamados_equipamentos (chamado_id, camera_id) VALUES (?, ?)',
          [chamadoId, cameraId]
        );
      }

      const totalEquipamentos = caixaIds.length + cameraIds.length + (equipamentoOutro ? 1 : 0);
      const descricaoEventoInicial = jaConcluido
        ? `Manutenção registrada já como concluída (${totalEquipamentos} equipamento(s)).${solucao ? ` Solução: ${solucao}` : ''}`
        : `Chamado aberto (${totalEquipamentos} equipamento(s)).`;

      await conexao.query(
        `INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome, autor_email)
         VALUES (?, 'criacao', ?, ?, ?)`,
        [chamadoId, descricaoEventoInicial, ator.nome, ator.email]
      );
      if (req.file) await salvarAnexo(conexao, chamadoId, req.file, ator.nome);
      await conexao.commit();
    } catch (erro) {
      await conexao.rollback();
      throw erro;
    } finally {
      conexao.release();
    }

    return res.redirect(`/chamados/${chamadoId}`);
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

    const [linhas] = await pool.query("SELECT *, DATE_FORMAT(data_conclusao, '%Y-%m-%d') AS data_servico_iso, DATE_FORMAT(data_conclusao, '%d/%m/%Y') AS data_servico_br FROM chamados WHERE id = ?", [id]);
    const chamadoBase = linhas[0];

    if (!chamadoBase) {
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

    const equipamentosMapa = await buscarEquipamentosDosChamados(pool, [id]);
    const equipamentos = equipamentosMapa.get(id) || [];

    const [historico] = await pool.query(
      `SELECT id, tipo_evento, descricao, autor_nome, criado_em
       FROM chamados_historico
       WHERE chamado_id = ?
       ORDER BY criado_em ASC, id ASC`,
      [id]
    );

    // outros chamados que compartilham QUALQUER um dos equipamentos deste
    let outrosDoEquipamento = [];
    if (equipamentos.length > 0) {
      const condicoesOr = [];
      const paramsOr = [];
      equipamentos.forEach((item) => {
        const [tipoItem, valorId] = item.chave.split(':');
        if (tipoItem === 'caixa') {
          condicoesOr.push('ce.caixa_id = ?');
          paramsOr.push(Number(valorId));
        } else if (tipoItem === 'camera') {
          condicoesOr.push('ce.camera_id = ?');
          paramsOr.push(Number(valorId));
        }
      });

      if (condicoesOr.length > 0) {
        const [linhasOutros] = await pool.query(
          `SELECT DISTINCT c.id, c.titulo, c.status, c.tipo, c.criado_em
           FROM chamados AS c
           INNER JOIN chamados_equipamentos AS ce ON ce.chamado_id = c.id
           WHERE (${condicoesOr.join(' OR ')}) AND c.id != ?
           ORDER BY c.criado_em DESC`,
          [...paramsOr, id]
        );
        outrosDoEquipamento = linhasOutros;
      }
    }

    const anexos = await listarAnexos(pool, id);
    return res.render('chamado-detalhe', {
      anexos,
      titulo: `Chamado #${chamadoBase.id}`,
      usuario: req.session.usuario,
      chamado: {
        ...chamadoBase,
        equipamentos,
        equipamento: resumoEquipamentos(equipamentos, chamadoBase.equipamento_outro),
        status_rotulo: RESPOSTA_STATUS[chamadoBase.status] || chamadoBase.status,
        prioridade_rotulo: RESPOSTA_PRIORIDADE[chamadoBase.prioridade] || chamadoBase.prioridade,
      },
      historico,
      outrosDoEquipamento,
      rotulosStatus: RESPOSTA_STATUS,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.post('/chamados/:id/data-servico', requireAdmin, async (req, res) => {
  const data = req.body.data_conclusao;
  if (!dataValida(data)) return res.status(400).send('Informe uma data válida.');
  const conexao = await getDatabasePool().getConnection();
  try {
    await conexao.beginTransaction();
    const [linhas] = await conexao.query(
      "SELECT id, status, DATE_FORMAT(data_conclusao, '%Y-%m-%d') AS anterior FROM chamados WHERE id = ? FOR UPDATE",
      [req.params.id]
    );
    const chamado = linhas[0];
    if (!chamado || chamado.status !== 'resolvido') {
      await conexao.rollback();
      return res.sendStatus(chamado ? 409 : 404);
    }
    if (chamado.anterior !== data) {
      await conexao.query('UPDATE chamados SET data_conclusao = ? WHERE id = ?', [data, chamado.id]);
      const ator = req.session.usuario;
      const evento = 'Data do serviço corrigida de ' + (chamado.anterior || 'não informada') + ' para ' + data + '.';
      await conexao.query(
        "INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome, autor_email) VALUES (?, 'edicao', ?, ?, ?)",
        [chamado.id, evento, ator.nome, ator.email]
      );
    }
    await conexao.commit();
    return res.redirect('/chamados/' + chamado.id);
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    conexao.release();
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
  let conexao;
  try {
    const id = Number(req.params.id);
    const novoStatus = req.body.status;
    const solucao = String(req.body.solucao || '').trim();
    const responsavel = String(req.body.responsavel_nome || '').trim();
    const data = req.body.data_conclusao;
    if (!Number.isSafeInteger(id) || id < 1 || !Object.hasOwn(RESPOSTA_STATUS, novoStatus)) {
      return res.status(400).send('Chamado ou status inválido.');
    }
    if (novoStatus === 'resolvido' && !dataValida(data)) return res.status(400).send('Informe a data real do serviço concluído.');
    conexao = await getDatabasePool().getConnection();
    await conexao.beginTransaction();
    const [linhas] = await conexao.query('SELECT id, status FROM chamados WHERE id = ? FOR UPDATE', [id]);
    if (!linhas[0] || ['resolvido', 'cancelado'].includes(linhas[0].status)) {
      await conexao.rollback();
      return res.sendStatus(linhas[0] ? 409 : 404);
    }
    const ator = req.session.usuario;
    const campos = ['status = ?'];
    const valores = [novoStatus];
    if (responsavel) { campos.push('responsavel_nome = ?', 'responsavel_email = ?'); valores.push(responsavel, ator.email); }
    if (novoStatus === 'resolvido') {
      campos.push('data_conclusao = ?'); valores.push(data);
      if (solucao) { campos.push('solucao = ?'); valores.push(solucao); }
    }
    valores.push(id);
    await conexao.query('UPDATE chamados SET ' + campos.join(', ') + ' WHERE id = ?', valores);
    let evento = 'Status alterado para "' + RESPOSTA_STATUS[novoStatus] + '".';
    if (novoStatus === 'resolvido') evento += ' Data do serviço: ' + data + '.' + (solucao ? ' Solução: ' + solucao : '');
    await conexao.query(
      "INSERT INTO chamados_historico (chamado_id, tipo_evento, descricao, autor_nome, autor_email) VALUES (?, 'status', ?, ?, ?)",
      [id, evento, ator.nome, ator.email]
    );
    await conexao.commit();
    return res.redirect('/chamados/' + id);
  } catch (erro) {
    if (conexao) await conexao.rollback().catch(() => {});
    return next(erro);
  } finally {
    if (conexao) conexao.release();
  }
});

router.post('/chamados/:id/anexos', requireAdmin, receberAnexo, async (req, res) => {
  if (!req.file) return res.status(400).send('Selecione um arquivo.');
  const pool = getDatabasePool();
  const [linhas] = await pool.query('SELECT id FROM chamados WHERE id = ?', [req.params.id]);
  if (!linhas.length) return res.sendStatus(404);
  await prepararTabelaAnexos(pool);
  await salvarAnexo(pool, linhas[0].id, req.file, req.session.usuario.nome);
  if (req.get('Accept') === 'application/json') return res.status(201).json({ salvo: true });
  res.redirect('/chamados/' + linhas[0].id + '#anexos');
});

router.get('/chamados/:id/anexos/:anexo/visualizar', requireAuth, async (req, res) => {
  const [rows] = await getDatabasePool().query(
    'SELECT id, chamado_id, nome, tipo FROM chamados_anexos WHERE chamado_id = ? AND id = ?',
    [req.params.id, req.params.anexo]
  );
  if (!rows.length) return res.sendStatus(404);
  const arquivo = rows[0];
  res.set('Cache-Control', 'private, no-store').render('anexo-visualizar', {
    arquivo, url: '/chamados/' + arquivo.chamado_id + '/anexos/' + arquivo.id
  });
});

router.get('/chamados/:id/anexos/:anexo', requireAuth, async (req, res) => {
  const [linhas] = await getDatabasePool().query(
    'SELECT nome, tipo, dados FROM chamados_anexos WHERE chamado_id = ? AND id = ?',
    [req.params.id, req.params.anexo]
  );
  if (!linhas.length) return res.sendStatus(404);
  const arquivo = linhas[0];
  res.set('Cache-Control', 'private, no-store');
  if (!(req.query.foto === '1' && ['image/jpeg', 'image/png'].includes(arquivo.tipo))) res.attachment(arquivo.nome);
  res.type(arquivo.tipo).send(arquivo.dados);
});

module.exports = router;
