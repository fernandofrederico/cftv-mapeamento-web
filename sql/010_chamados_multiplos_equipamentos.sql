SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS chamados_equipamentos (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    chamado_id INT UNSIGNED NOT NULL,
    caixa_id INT UNSIGNED NULL,
    camera_id INT UNSIGNED NULL,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    KEY idx_chamados_equip_chamado (chamado_id),
    KEY idx_chamados_equip_caixa (caixa_id),
    KEY idx_chamados_equip_camera (camera_id),

    CONSTRAINT fk_chamados_equip_chamado
        FOREIGN KEY (chamado_id) REFERENCES chamados (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_chamados_equip_caixa
        FOREIGN KEY (caixa_id) REFERENCES caixas (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_chamados_equip_camera
        FOREIGN KEY (camera_id) REFERENCES cameras (id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Migra os chamados que já existiam (com um único equipamento) para a tabela nova
INSERT INTO chamados_equipamentos (chamado_id, caixa_id, camera_id)
SELECT id, caixa_id, camera_id
FROM chamados
WHERE (caixa_id IS NOT NULL OR camera_id IS NOT NULL)
  AND id NOT IN (SELECT DISTINCT chamado_id FROM chamados_equipamentos);
