# Validação operacional

## Antes da publicação
- Executar npm run check:config no ambiente autorizado, sem copiar credenciais. SESSION_SECRET deve ser aleatório, ter ao menos 32 bytes e não ser o exemplo. Alterar o segredo invalida sessões existentes.
- Configurar APP_BASE_URL com a origem HTTPS oficial. Links de recuperação emitidos antes desta atualização deixam de ser válidos; solicitar novos links.
- Em homologação, usar contas e dados de teste para validar login, redefinição por e-mail, expiração, uso único, permissões de chamados, JPG/PNG/PDF e visualizador. Registrar a data real ao concluir manutenção.
- Executar npm test. Não publicar com regressões.
- Verificar compatibilidade da integração Hostinger/GitHub antes de restringir a visibilidade do repositório. Nunca versionar dados reais, relatórios, backups ou segredos.

## Auditoria de cadastros
Executar npm run audit:cadastros em ambiente com acesso autorizado ao banco. A rotina usa transação somente leitura. Não altera câmeras, caixas, imagens, coordenadas ou diagrama. Por padrão apresenta contagens; com -- --detalhes, IDs internos para conferência local. Não publicar a saída detalhada. A comparação com a tabela original exige a fonte de referência; divergências não são corrigidas automaticamente.

## Backup
Preferir backups do provedor com cópia externa protegida. Alternativamente, instalar mysqldump ou mariadb-dump no ambiente autorizado, definir BACKUP_DIR como pasta absoluta privada, fora da aplicação e do diretório público, com permissão 0700; definir MYSQLDUMP_BIN quando necessário. Executar npm run backup:db no diretório da aplicação com as variáveis MySQL existentes. O arquivo SQL compactado tem permissão 0600; credenciais não passam na linha de comando. Arquivos parciais são descartados em falha.

Agendar diariamente pelo painel ou cron autorizado, monitorar falhas, definir retenção e cópia externa criptografada. Não apagar backups automaticamente sem política aprovada. Validar gzip -t e restaurar em banco isolado, nunca no banco de produção; conferir tabelas, anexos e totais. Agendamento e restauração reais dependem de acesso à hospedagem.
