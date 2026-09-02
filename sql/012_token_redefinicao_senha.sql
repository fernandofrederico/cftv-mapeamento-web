SET NAMES utf8mb4;

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS token_redefinicao VARCHAR(128) NULL AFTER redefinicao_solicitada_em,
  ADD COLUMN IF NOT EXISTS token_redefinicao_expira DATETIME NULL AFTER token_redefinicao;
