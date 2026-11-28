# Histórico de versões do Brasa

Seguimos o versionamento semântico (MAJOR.MINOR.PATCH). A versão fica em `const BRASA_V` no index.html do site.
- PATCH (0.3.1): correção que não muda o que o usuário vê ou faz.
- MINOR (0.4.0): recurso novo que não quebra nada.
- MAJOR (1.0.0): lançamento público ou mudança que exige ação (ex.: mudar o banco de dados).
Enquanto estiver em 0.x o app está em desenvolvimento inicial. Toda mudança no schema.sql deve ser citada aqui.

## [0.5.0] - 2026-11-27
### Adicionado
- Chat da Kick dentro do Brasa (só leitura): as mensagens do chat da live aparecem junto com as do Brasa, com filtro Tudo, Kick ou Brasa. Usa os webhooks oficiais da Kick (evento chat.message.sent).
- O Worker valida a assinatura de cada aviso da Kick, limita a cerca de 6 mensagens por segundo por canal e cancela assinaturas paradas (cron).
### Observações
- Em canais muito movimentados o chat mostra uma amostra das mensagens.
- Comentar na Kick pelo Brasa ainda não é possível: virá com o login da Kick (0.6.0).
### Banco de dados e servidor
- Rodar atualizacao-0.5.0.sql no Supabase; atualizar o Worker e criar os segredos SUPABASE_URL e SUPABASE_SECRET_KEY; configurar o webhook no app da Kick. O schema.sql já inclui o SQL.

## [0.4.2] - 2026-11-27
### Corrigido
- Conta criada, mas o Perfil dizia "Não encontramos seu perfil": o app agora mostra o erro real e tenta criar o perfil sozinho (função ensure_profile).
### Banco de dados
- Rodar reparo-0.4.2.sql no Supabase: permissões de leitura explícitas, gatilho de cadastro recriado, função ensure_profile e perfis das contas que ficaram sem. O schema.sql já inclui isso.

## [0.4.1] - 2026-11-27
### Corrigido
- Biblioteca do Supabase atualizada (2.106.1) para funcionar com as novas chaves publishable.
### Segurança
- O app recusa uma Secret key (sb_secret_...) no config.js e avisa no Perfil.
### Configuração
- config.js agora vem com o projeto Supabase e a chave publishable da Brasa.

## [0.4.0] - 2026-11-25
### Adicionado
- Chat Brasa: chat por canal só com os usuários do Brasa, usando o nome, a cor, a fonte e a tag que cada um equipou. Mensagens em tempo real (Supabase Realtime), limite de 300 caracteres e 1 mensagem a cada 2 segundos.
- Tela de live com abas Chat e Sobre.
### Alterado
- A marca oficial volta a ser o ícone da chama branca no quadrado laranja, no app, na abertura do APK e no favicon.
### Corrigido
- O vídeo da live não reinicia mais a cada minuto, quando o app atualiza os dados.
### Banco de dados
- Rodar atualizacao-0.4.0.sql no Supabase (tabelas chat_messages e chat_bans). O schema.sql já inclui isso para instalações novas.

## [0.3.0] - 2026-11-25
### Adicionado
- Nova marca: fogueira em camadas com botão de play.
- Tela de live própria: barra compacta, vídeo em tela cheia na largura que fica fixo ao rolar, painel do streamer com contagem de espectadores na cor da marca, tempo de live, categoria e mais lives.
- Início com "Em destaque" e "Principais categorias ao vivo", com pôsteres de arte original gerados por categoria.
- Explorar com os pôsteres de categoria como filtro.
- Versão do app no rodapé e atualização automática por versão semântica no APK.
### Alterado
- O app consulta as 48 lives mais assistidas (antes eram 24) para montar as categorias.
### Observação
- Os avisos dentro do player (logo da Kick, "Visit KICK for HD", contador verde) são do player oficial da Kick e não podem ser alterados.

## [0.2.0]
- Contas, perfil, inventário e personalização (Supabase). Mudança no banco: schema.sql.

## [0.1.0]
- Descoberta de lives da Kick, player oficial, seguir canais.
