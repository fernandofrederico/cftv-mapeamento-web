const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { criarToken, hashToken, linkRedefinicao, escaparHtml } = require('../security/password-reset');

const {
  requireAuth,
  requireGuest,
} = require('../middlewares/auth');

const {
  getRuntimeConfig,
} = require('../config/runtime-config');

const { getDatabasePool } = require('../config/database');
const { enviarEmail } = require('../config/mailer');

const router = express.Router();
const limiteRecuperacao = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false });

router.get('/login', requireGuest, (req, res) => {
  res.render('login', {
    titulo: 'Entrar',
    erro: null,
    sucesso: null,
  });
});

router.post('/login', requireGuest, limiteLogin, async (req, res, next) => {
  try {
    const identificador = String(
      req.body.identificador || req.body.email || ''
    ).trim();
    const identificadorMinusculo = identificador.toLowerCase();

    const senha = String(req.body.senha || '');

    const emailAdministrador = String(
      process.env.ADMIN_EMAIL || ''
    )
      .trim()
      .toLowerCase();

    const runtimeConfig = getRuntimeConfig();
    const senhaHash = runtimeConfig.adminPasswordHash;

    const identificadorCorretoAdmin =
      Boolean(identificadorMinusculo) &&
      Boolean(emailAdministrador) &&
      (identificadorMinusculo === emailAdministrador ||
        identificadorMinusculo === 'administrador');

    const hashValido =
      /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(senhaHash);

    let senhaCorreta = false;

    if (senha && identificadorCorretoAdmin && hashValido) {
      senhaCorreta = await bcrypt.compare(senha, senhaHash);
    }

    if (identificadorCorretoAdmin && senhaCorreta) {
      return autenticarSessao(req, res, next, {
        id: 1,
        nome: 'Administrador',
        email: emailAdministrador,
        perfil: 'administrador',
        origemAmbiente: true,
      });
    }

    // Não é o admin de ambiente — tenta na tabela de usuários, por e-mail ou nome.
    if (identificadorMinusculo && senha) {
      const pool = getDatabasePool();

      const [linhas] = await pool.query(
        `SELECT id, nome, email, senha_hash, perfil
         FROM usuarios
         WHERE (LOWER(email) = ? OR LOWER(nome) = ?) AND ativo = 1
         LIMIT 1`,
        [identificadorMinusculo, identificadorMinusculo]
      );

      const usuario = linhas[0];

      if (usuario) {
        const senhaValida = await bcrypt.compare(
          senha,
          usuario.senha_hash
        );

        if (senhaValida) {
          return autenticarSessao(req, res, next, {
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            perfil: usuario.perfil,
            origemAmbiente: false,
          });
        }
      }
    }

    return res.status(401).render('login', {
      titulo: 'Entrar',
      erro: 'Nome/e-mail ou senha inválidos.',
      sucesso: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

function autenticarSessao(req, res, next, dadosUsuario) {
  req.session.regenerate((erro) => {
    if (erro) {
      return next(erro);
    }

    req.session.usuario = dadosUsuario;

    return req.session.save((erroSalvar) => {
      if (erroSalvar) {
        return next(erroSalvar);
      }

      return res.redirect('/dashboard');
    });
  });
}

router.post('/logout', requireAuth, (req, res, next) => {
  req.session.destroy((erro) => {
    if (erro) {
      return next(erro);
    }

    res.clearCookie('cftv.sid');
    return res.redirect('/login');
  });
});

router.get('/esqueci-senha', requireGuest, (req, res) => {
  res.render('esqueci-senha', {
    titulo: 'Esqueci minha senha',
    mensagem: null,
    erro: null,
  });
});

router.post('/esqueci-senha', requireGuest, limiteRecuperacao, async (req, res, next) => {
  try {
    const identificador = String(req.body.identificador || '').trim().toLowerCase();
    const mensagemGenerica =
      'Se existir uma conta com esse nome ou e-mail, enviamos um link de redefinição para o e-mail cadastrado. Confira também a caixa de spam.';

    if (identificador) {
      const pool = getDatabasePool();

      const [linhas] = await pool.query(
        `SELECT id, nome, email FROM usuarios
         WHERE (LOWER(email) = ? OR LOWER(nome) = ?) AND ativo = 1
         LIMIT 1`,
        [identificador, identificador]
      );

      const usuario = linhas[0];

      if (usuario) {
        const token = criarToken();
        const tokenHash = hashToken(token);
        const link = linkRedefinicao(token);

        await pool.query(
          `UPDATE usuarios
           SET redefinicao_solicitada_em = NOW(),
               token_redefinicao = ?,
               token_redefinicao_expira = DATE_ADD(NOW(), INTERVAL 1 HOUR)
           WHERE id = ?`,
          [tokenHash, usuario.id]
        );

        try {
          await enviarEmail({
            para: usuario.email,
            assunto: 'Redefinição de senha — CFTV Mapeamento',
            html: `
              <p>Olá, ${escaparHtml(usuario.nome)}.</p>
              <p>Recebemos um pedido para redefinir sua senha no sistema de mapeamento de CFTV.</p>
              <p><a href="${link}">Clique aqui para escolher uma nova senha</a></p>
              <p>Esse link expira em 1 hora. Se você não pediu essa redefinição, pode ignorar este e-mail.</p>
            `,
            texto: `Acesse o link para redefinir sua senha: ${link} (expira em 1 hora)`,
          });
        } catch (erroEmail) {
          console.error('Falha ao enviar e-mail de redefinição:', erroEmail.code || 'SMTP');
          await pool.query(
            'UPDATE usuarios SET token_redefinicao = NULL, token_redefinicao_expira = NULL, redefinicao_solicitada_em = NULL WHERE id = ? AND token_redefinicao = ?',
            [usuario.id, tokenHash]
          ).catch(() => console.error('Falha ao invalidar solicitação.'));
        }
      }
    }

    return res.render('esqueci-senha', {
      titulo: 'Esqueci minha senha',
      mensagem: mensagemGenerica,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.get('/redefinir-senha/:token', requireGuest, async (req, res, next) => {
  try {
    const pool = getDatabasePool();
    const { token } = req.params;

    const [linhas] = await pool.query(
      `SELECT id FROM usuarios
       WHERE token_redefinicao = ? AND token_redefinicao_expira > NOW() AND ativo = 1`,
      [hashToken(token)]
    );

    if (!linhas[0]) {
      return res.status(400).render('redefinir-senha', {
        titulo: 'Redefinir senha',
        token: null,
        erro: 'Esse link é inválido ou já expirou. Peça um novo em "Esqueceu a senha?".',
      });
    }

    return res.render('redefinir-senha', {
      titulo: 'Redefinir senha',
      token,
      erro: null,
    });
  } catch (erro) {
    return next(erro);
  }
});

router.post('/redefinir-senha/:token', requireGuest, async (req, res, next) => {
  try {
    const pool = getDatabasePool();
    const { token } = req.params;
    const senhaNova = String(req.body.senha_nova || '');
    const confirmarSenhaNova = String(req.body.confirmar_senha_nova || '');

    const [linhas] = await pool.query(
      `SELECT id FROM usuarios
       WHERE token_redefinicao = ? AND token_redefinicao_expira > NOW() AND ativo = 1`,
      [hashToken(token)]
    );

    const usuario = linhas[0];

    if (!usuario) {
      return res.status(400).render('redefinir-senha', {
        titulo: 'Redefinir senha',
        token: null,
        erro: 'Esse link é inválido ou já expirou. Peça um novo em "Esqueceu a senha?".',
      });
    }

    if (senhaNova.length < 6 || Buffer.byteLength(senhaNova, 'utf8') > 72 || senhaNova !== confirmarSenhaNova) {
      return res.status(400).render('redefinir-senha', {
        titulo: 'Redefinir senha',
        token,
        erro: 'A senha precisa ter ao menos 6 caracteres, no máximo 72 bytes, e a confirmação precisa coincidir.',
      });
    }

    const novoHash = await bcrypt.hash(senhaNova, 12);

    const [resultado] = await pool.query(
      `UPDATE usuarios SET senha_hash = ?, redefinicao_solicitada_em = NULL,
         token_redefinicao = NULL, token_redefinicao_expira = NULL
       WHERE id = ? AND token_redefinicao = ? AND token_redefinicao_expira > NOW() AND ativo = 1`,
      [novoHash, usuario.id, hashToken(token)]
    );
    if (resultado.affectedRows !== 1) {
      return res.status(400).render('redefinir-senha', {
        titulo: 'Redefinir senha', token: null,
        erro: 'Esse link é inválido ou já expirou. Peça um novo em "Esqueceu a senha?".',
      });
    }

    return res.render('login', {
      titulo: 'Entrar',
      erro: null,
      sucesso: 'Senha redefinida com sucesso! Já pode entrar com a senha nova.',
    });
  } catch (erro) {
    return next(erro);
  }
});

module.exports = router;
