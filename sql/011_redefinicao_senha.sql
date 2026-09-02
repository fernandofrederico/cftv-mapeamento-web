SET NAMES utf8mb4;

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS redefinicao_solicitada_em DATETIME NULL AFTER ativo;
