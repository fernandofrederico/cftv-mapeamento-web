SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS chamados (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    tipo ENUM('conserto', 'preventiva') NOT NULL DEFAULT 'conserto',
    titulo VARCHAR(255) NOT NULL,
    descricao TEXT NULL,

    caixa_id INT UNSIGNED NULL,
    camera_id INT UNSIGNED NULL,
    equipamento_outro VARCHAR(255) NULL,

    status ENUM('aberto', 'em_andamento', 'resolvido', 'cancelado') NOT NULL DEFAULT 'aberto',
    prioridade ENUM('baixa', 'media', 'alta', 'urgente') NOT NULL DEFAULT 'media',

    data_prevista DATE NULL,
    data_conclusao DATETIME NULL,
    solucao TEXT NULL,

    aberto_por_nome VARCHAR(255) NULL,
    aberto_por_email VARCHAR(255) NULL,
    responsavel_nome VARCHAR(255) NULL,
    responsavel_email VARCHAR(255) NULL,

    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    KEY idx_chamados_caixa (caixa_id),
    KEY idx_chamados_camera (camera_id),
    KEY idx_chamados_status (status),
    KEY idx_chamados_tipo (tipo),

    CONSTRAINT fk_chamados_caixa
        FOREIGN KEY (caixa_id) REFERENCES caixas (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_chamados_camera
        FOREIGN KEY (camera_id) REFERENCES cameras (id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chamados_historico (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    chamado_id INT UNSIGNED NOT NULL,
    tipo_evento ENUM('criacao', 'comentario', 'status', 'edicao') NOT NULL DEFAULT 'comentario',
    descricao TEXT NOT NULL,
    autor_nome VARCHAR(255) NULL,
    autor_email VARCHAR(255) NULL,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    KEY idx_historico_chamado (chamado_id),

    CONSTRAINT fk_historico_chamado
        FOREIGN KEY (chamado_id) REFERENCES chamados (id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
