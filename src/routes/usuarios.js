const express = require('express');
const bcrypt = require('bcryptjs');

const { requireAdmin } = require('../middlewares/auth');
const { getDatabasePool } = require('../config/database');

const router = express.Router();

router.get('/usuarios', requireAdmin, async (req, res, next) => {
  try {
    const pool = getDatabasePool();

    const [usuarios] = await pool.query(`
      SELECT id, nome, email, perfil, ativo, criado_em, redefinicao_solicitada_em
      FROM usuarios
      ORDER BY (redefinicao_solicitada_em IS NULL), redefinicao_solicitada_em DESC, nome
    `);

    return res.render('usuarios', {
      titulo: 'Usuários',
      usuario: req.session.usuario,
      usuarios,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.post('/usuarios', requireAdmin, async (req, res, next) => {
  try {
    const nome = String(req.body.nome || '').trim();
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const senha = String(req.body.senha || '');
    const confirmarSenha = String(req.body.confirmar_senha || '');
    const perfil = req.body.perfil === 'administrador'
      ? 'administrador'
      : 'usuario';

    const pool = getDatabasePool();

    if (!nome || !email || senha.length < 6) {
      const [usuarios] = await pool.query(`
        SELECT id, nome, email, perfil, ativo, criado_em
        FROM usuarios
        ORDER BY nome
      `);

      return res.status(400).render('usuarios', {
        titulo: 'Usuários',
        usuario: req.session.usuario,
        usuarios,
        erro: 'Preencha nome, e-mail e uma senha com pelo menos 6 caracteres.',
      });
    }

    if (senha !== confirmarSenha) {
      const [usuarios] = await pool.query(`
        SELECT id, nome, email, perfil, ativo, criado_em
        FROM usuarios
        ORDER BY nome
      `);

      return res.status(400).render('usuarios', {
        titulo: 'Usuários',
        usuario: req.session.usuario,
        usuarios,
        erro: 'A confirmação não bate com a senha.',
      });
    }

    const senhaHash = await bcrypt.hash(senha, 12);

    await pool.query(
      `INSERT INTO usuarios (nome, email, senha_hash, perfil)
       VALUES (?, ?, ?, ?)`,
      [nome, email, senhaHash, perfil]
    );

    return res.redirect('/usuarios');
  } catch (erro) {
    if (erro && erro.code === 'ER_DUP_ENTRY') {
      const pool = getDatabasePool();
      const [usuarios] = await pool.query(`
        SELECT id, nome, email, perfil, ativo, criado_em
        FROM usuarios
        ORDER BY nome
      `);

      return res.status(400).render('usuarios', {
        titulo: 'Usuários',
        usuario: req.session.usuario,
        usuarios,
        erro: 'Já existe um usuário com esse e-mail.',
      });
    }

    return next(erro);
  }
});

router.post(
  '/usuarios/:id/perfil',
  requireAdmin,
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const perfil = req.body.perfil === 'administrador'
        ? 'administrador'
        : 'usuario';

      if (!Number.isInteger(id)) {
        return res.redirect('/usuarios');
      }

      const pool = getDatabasePool();
      await pool.query(
        'UPDATE usuarios SET perfil = ? WHERE id = ?',
        [perfil, id]
      );

      return res.redirect('/usuarios');
    } catch (erro) {
      return next(erro);
    }
  }
);

router.post(
  '/usuarios/:id/ativo',
  requireAdmin,
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const ativo = req.body.ativo === '1' ? 1 : 0;

      if (!Number.isInteger(id)) {
        return res.redirect('/usuarios');
      }

      const pool = getDatabasePool();
      await pool.query(
        'UPDATE usuarios SET ativo = ? WHERE id = ?',
        [ativo, id]
      );

      return res.redirect('/usuarios');
    } catch (erro) {
      return next(erro);
    }
  }
);

router.post(
  '/usuarios/:id/excluir',
  requireAdmin,
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);

      if (!Number.isInteger(id)) {
        return res.redirect('/usuarios');
      }

      const pool = getDatabasePool();
      await pool.query('DELETE FROM usuarios WHERE id = ?', [id]);

      return res.redirect('/usuarios');
    } catch (erro) {
      return next(erro);
    }
  }
);

router.post(
  '/usuarios/:id/redefinir-senha',
  requireAdmin,
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const senhaNova = String(req.body.senha_nova || '');
      const confirmarSenhaNova = String(req.body.confirmar_senha_nova || '');

      if (!Number.isInteger(id)) {
        return res.redirect('/usuarios');
      }

      const pool = getDatabasePool();

      if (senhaNova.length < 6 || senhaNova !== confirmarSenhaNova) {
        const [usuarios] = await pool.query(`
          SELECT id, nome, email, perfil, ativo, criado_em, redefinicao_solicitada_em
          FROM usuarios
          ORDER BY (redefinicao_solicitada_em IS NULL), redefinicao_solicitada_em DESC, nome
        `);

        return res.status(400).render('usuarios', {
          titulo: 'Usuários',
          usuario: req.session.usuario,
          usuarios,
          erro: 'A nova senha precisa ter 6+ caracteres e a confirmação precisa bater.',
        });
      }

      const novoHash = await bcrypt.hash(senhaNova, 12);

      await pool.query(
        `UPDATE usuarios
         SET senha_hash = ?, redefinicao_solicitada_em = NULL
         WHERE id = ?`,
        [novoHash, id]
      );

      return res.redirect('/usuarios');
    } catch (erro) {
      return next(erro);
    }
  }
);

module.exports = router;
