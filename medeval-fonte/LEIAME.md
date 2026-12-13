# MedEval — Avaliação de Habilidades Médicas (Android) · versão 6

Projeto do Figma Make (React + Vite + Tailwind) empacotado com **Capacitor** como app Android.

## Como gerar o app
**No seu computador** (Node 20+, Java 21, Android Studio):
```bash
./setup.sh              # instala, compila e cria a pasta android/
npm run android:open    # Android Studio → ▶ Run
npm run android:apk     # ou APK direto: android/app/build/outputs/apk/debug/app-debug.apk
```
**Sem instalar nada:** suba a pasta para um repositório no GitHub → aba *Actions* → *Build APK* → *Run workflow* → baixe o APK em *Artifacts*.

## Envio do relatório do aluno
Na aba **Relatório**, cada aluno avaliado tem dois botões:
- **Enviar por e-mail** — abre o app de e-mail (Gmail etc.) já com destinatário, assunto e o relatório completo no corpo (notas, média e observações). Exige e-mail válido cadastrado em *Gerenciar* (ou coluna "Email" na planilha importada).
- **Compartilhar PDF** — gera o PDF e abre o menu de compartilhar do Android. Escolha o Gmail para **anexar** o PDF (nesse caminho o destinatário precisa ser digitado, pois o menu do Android não permite pré-preencher).

## Novidades da versão 6
- **Login na abertura**: o app sempre abre na tela de login do professor (a sessão não é mais lembrada ao fechar o app).
- **Configurações** (antes "Gerenciar"): agora fica no rodapé fixo do menu lateral (canto inferior esquerdo), com o nome do professor logado. No celular, abra o menu pelo ☰ na aba Avaliar.
- **Abas de Configurações em grade** (2 colunas no celular, 3 no tablet/PC) em vez de uma única linha.
- **Alunos organizados** por turma → grupo → ordem alfabética (português) em Configurações, no menu lateral, no relatório e na ordem de deslizar entre ffichas.

## Novidades da versão 5
- **Login de professores**: cada professor tem usuário e senha (guardada com hash PBKDF2) e **seus próprios dados** (alunos, critérios, notas, presença, atividades, modelo de e-mail). Troca em *Gerenciar → Conta → Sair / trocar de professor*. Os dados já existentes de versões anteriores passam para o primeiro professor cadastrado. O nome do professor aparece no PDF e no e-mail (`{professor}`). Tudo fica só neste aparelho e **não há recuperação de senha**; a proteção impede o uso casual, mas não substitui criptografia do aparelho.
- **Atividades expansíveis**: toque no título para abrir/fechar a lista de grupos.
- **Deslizar entre fichas**: na aba Avaliar, deslize para o lado (ou use ‹ ›) para ir ao aluno anterior/próximo **do mesmo grupo**. Rascunhos não se perdem.
- **Notas calculadas** (*Gerenciar → Notas*): crie "Nota Formativa" (5 campos) e "Nota Formativa Internato" (7 campos) ou uma nota personalizada. Os critérios são distribuídos igualmente (20 critérios → 5 campos de 4; → 7 campos: 3,3,3,3,3,3,2), e você pode mover critérios entre campos tocando nas etiquetas. Nota do campo = média dos critérios avaliados; nota final = média dos campos; escala 0–5 ou 0–10 (média × 2). Aparece na ficha, no relatório, no PDF, no e-mail (`{notas_calculadas}`) e na planilha ("Nota: …", ignorada na importação).
- **Relatórios na largura do celular**: sem rolagem lateral; estatísticas em linha própria e botões em grade.

## Novidades da versão 4
- **Presença** (aba Avaliar): marque Presente/Ausente por data. Tocar de novo no mesmo botão desfaz o registro.
- **Relatório** agrupado por turma → grupo, com frequência (%) no período escolhido (De/Até). A frequência também entra no PDF, no e-mail (`{frequencia}`) e na planilha exportada (coluna "Frequência (%)", ignorada na importação).
- **Atividades**: cadastre atividades e marque quais grupos já as concluíram.
- **Configurações** (ícone de engrenagem) e **Modelo de e-mail** com botão "Salvar modelo".
- Tudo é salvo no aparelho (alunos, critérios, avaliações, presença, atividades e modelo de e-mail).
- Se o app ficar aberto de um dia para o outro, a data da presença acompanha o dia atual (só se ainda estava em "hoje").

## Importar alunos com notas (XLSX/CSV)
Em **Gerenciar → Alunos → Importar**, a planilha precisa de uma coluna **Nome**. Opcionais: `Email`, `Turma`, `Grupo`, `Observações` e **uma coluna por critério** com notas de 1 a 5 (aceita `4`, `4,0`, `4/5`).
- Alunos novos são criados; alunos já existentes (mesmo nome, sem diferenciar acento/maiúscula) recebem as notas e o e-mail, se faltavam.
- Notas da planilha **substituem** as do app nos critérios preenchidos; células vazias não apagam nada. Observação só é substituída se vier preenchida.
- Coluna com nome de critério já cadastrado usa esse critério. Coluna nova só com valores de 1 a 5 vira um critério novo. A aba "Critérios" (se existir) também é lida. A coluna "Média" é ignorada (o app recalcula).
- A planilha exportada pelo próprio app pode ser reimportada sem perda.

## Paleta de cores
#595A94 (principal) · #9EB5E7 · #CD5E2A (destaque) · #E49F65. As notas 1→5 vão do laranja ao índigo; tons mais escuros derivados foram usados nos textos para manter a leitura.

## Modelo de e-mail
Em **Gerenciar → Modelo de e-mail** dá para editar assunto e mensagem com os campos `{nome}`, `{primeiro_nome}`, `{turma}`, `{grupo}`, `{notas}`, `{media}` e `{observacoes}`. O modelo fica salvo no aparelho.

## Adaptações para Android (além do que veio do Figma)
- Dados salvos no aparelho (alunos, critérios, avaliações e rascunhos).
- Exportar alunos/critérios em XLSX e PDF via menu de compartilhar (no navegador o download direto não funciona dentro do app).
- Importar XLSX/CSV pelo seletor de arquivos (CSV em UTF-8, com acentos).
- PDF com várias páginas quando há muitos critérios ou observações longas.
- Avisos na tela (e-mail inválido, falha ao ler planilha etc.), botão "voltar" do Android, barra de status, fontes embutidas (offline).
- `scripts/patch-android.mjs`: ajusta teclado, permissão para abrir apps de e-mail e barra de status no Android 15+.

## Ajustes comuns
- Nome/ID: `capacitor.config.ts` (defina o `appId` antes de `cap add android`).
- Ícone: Android Studio → *File > New > Image Asset*.
- Play Store: *Build > Generate Signed Bundle* (AAB assinado).

## Versão web (GitHub Pages)
O app também roda no navegador, sem instalar: **https://tarryloesinne.github.io/modularis/medeval/**
- Para atualizar o site: `npm install && npm run build` e copie o conteúdo de `dist/` para a pasta `medeval/` na raiz do repositório.
- No navegador os dados ficam salvos no próprio navegador daquele aparelho (não são compartilhados com o app Android nem entre aparelhos).
- No celular, use "Adicionar à tela inicial" para abrir como um app.
- (A pasta `github-workflows-android/` é o workflow de gerar APK; foi renomeada para não rodar neste repositório.)
