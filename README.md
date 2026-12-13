# Modularis — Simulação de Casos Clínicos (versão 5)

Arquivo atual: `modularis.html` (substitui o `simulador.html` da v1; os casos salvos na v1 continuam aparecendo).

## Como usar
1. Copie `modularis.html` para o computador (ou pen drive). Não precisa instalar nada nem de internet.
2. Abra o arquivo no **Chrome**, **Edge** ou **Firefox** (duplo clique). Essa é a **Central de controle** do instrutor.
3. Clique em **Abrir projeção**. Abre uma segunda janela: arraste-a para o projetor/segunda tela e clique nela (ou F11) para tela cheia.
   - Se o navegador bloquear, permita pop-ups para o arquivo.
   - No Windows, use "Estender" a área de trabalho (tecla Windows + P) para ter as duas telas.
4. No painel do instrutor, escolha o caso e clique em **Projetar** em cada informação que os alunos pedirem.
   - **Projetar** soma a informação ao que já está na tela; **Projetar sozinho** limpa a tela e mostra só ela.
   - **Envio rápido**: digite um texto ou escolha uma imagem do computador para projetar na hora, fora do roteiro.
   - **Limpar tela**, **Tela preta**, **A− / A+** (tamanho da letra), mostrar/ocultar identificação do paciente.
   - O quadro "O que os alunos estão vendo" é um espelho exato da projeção.
   - O "Roteiro do instrutor" e as notas em amarelo nunca são projetados.

## Linha do tempo e mapa de escolhas
- Em **Preparar casos → Linha do tempo e escolhas**, crie etapas (ex.: chegada, ECG, piora, desfecho). A 1ª é o início.
- Em cada etapa, cadastre as **decisões** possíveis e para qual etapa cada uma leva (a consequência), ou "fim do caso".
- Na aba **Dados e informações**, ligue cada informação a uma etapa (ou "qualquer momento") e marque
  **Projetar ao entrar na etapa** para que ela vá sozinha para a tela quando a turma chegar ali.
- Na central, o quadro **Linha do tempo** mostra o caminho percorrido, a etapa atual e botões com as decisões.
  Clicar numa decisão leva à etapa seguinte. Há **Voltar uma etapa**, opção de **projetar a decisão escolhida**
  e um **mapa** clicável para pular para qualquer etapa.

## Checklists
- Cada informação tem a caixa **Feito**. O contador mostra quantas já foram trabalhadas.
- O campo **Ações esperadas dos alunos** (uma por linha) vira um checklist de desempenho na central.
- **Reiniciar aula** zera linha do tempo, itens feitos e tela. Esse progresso fica salvo se a página for recarregada.

## Preparar casos
Aba **Preparar casos**: crie, edite, duplique e exclua casos. Cada caso tem identificação do paciente, cenário,
roteiro do instrutor e uma lista de informações (Anamnese, Exame físico, Exames complementares, Imagens, Evolução),
cada uma com texto, imagem opcional e nota do instrutor.

Formatação do texto:
- `Exame | Resultado | Referência` em cada linha vira tabela
- `*` no fim de um valor (ex.: `1.240 ng/L*`) destaca como alterado
- linhas começando com `- ` viram lista; `**texto**` fica em negrito

Os casos ficam salvos **no navegador daquele computador**. Para levar para outro computador
(ou fazer backup), use **Exportar** (gera um `.json`) e, no outro computador, **Importar**.
Um caso de exemplo (dor torácica / IAM com supra de ST) é criado na primeira abertura.

## Monitor multiparamétrico (novo na v3)
- Na central, quadro **Monitor multiparamétrico**: ligue o monitor e escolha como ele aparece na projeção
  (**Oculto**, **Ao lado** das informações ou **Só o monitor**). **Abrir em outra janela** mostra só o monitor,
  para uma segunda TV ou projetor (duplo clique nela para tela cheia).
- Curvas em movimento: ECG (DII), pletismografia e capnografia (ou respiração, se desligar a capnografia).
- Valores: FC, SpO₂, PA (PNI, com média), FR, temperatura e EtCO₂, com pequena variação natural.
- Ritmos: sinusal, fibrilação atrial, TV com pulso, TV sem pulso, fibrilação ventricular e assistolia; opção de supra de ST.
- **Aplicar valores** com transição (imediata, 10 s, 30 s, 1, 2 ou 5 min): os números e curvas mudam aos poucos.
  Atalhos: valores iniciais do caso, da etapa atual, normais e **PCR (FV)**.
- **Sons**: bip a cada batimento (tom mais grave quando a SpO₂ cai) e alarmes sonoros (média e alta prioridade),
  tocados pelas caixas do computador. Clique uma vez na janela do instrutor para o navegador liberar o som.
  **Silenciar alarmes 2 min** como num monitor real.
- Alarmes visuais e sonoros: FC 50–120, SpO₂ ≥ 90%, PAS 90–160, FR 10–24, Temp 35–38 °C, EtCO₂ 30–45, e ritmos de parada.
- No editor: **valores iniciais do monitor** do caso e, em cada etapa, "Mudar o monitor ao entrar nesta etapa"
  com os novos valores e o tempo de transição.

## Novidades da versão 5
- **Monitor sem interpretação**: o monitor não escreve mais o nome do ritmo nem "supra de ST"; os alarmes de arritmia viraram alarmes genéricos (ex.: "ALARME DE ECG", "FC BAIXA", "SpO₂ SEM SINAL").
- **Alarmes configuráveis**: em "⚙ Configurar alarmes" (no painel do monitor ou do ventilador) escolha o perfil
  Adulto, Pediatria (escolar), Pediatria (1–5 anos), Lactente ou Neonatal, ou ajuste cada limite. "Salvar alarmes no caso"
  guarda os limites no caso; no editor também há o perfil do caso. Os valores dos perfis são aproximados: ajuste ao seu protocolo.
- **Ventilador mecânico**: modos VCV, PCV e PSV; curvas de pressão, fluxo e volume em movimento; Ppico, platô, VTe,
  volume minuto, PEEP (com auto-PEEP), FR total, I:E e FiO₂; mecânica do paciente por complacência e resistência
  (atalhos: normal, pulmão rígido, broncoespasmo); alarmes de pressão alta, VT, volume minuto, FR, auto-PEEP e apneia.
  O caso pode começar em ventilação mecânica e cada etapa pode mudar os parâmetros.
- **Monitor e ventilador recolhíveis**: clique no título da seção para abrir ou recolher.
- **Equipamentos em outra janela** mostra monitor e ventilador (os que estiverem ligados).
- **PDF do caso**: botão "PDF do caso" na central ou "Exportar PDF" no editor. Abre a janela de impressão;
  escolha "Salvar como PDF". Inclui roteiro, ações esperadas, monitor/ventilador/alarmes, mapa, etapas, decisões e informações.

## Tela remota: controlar a projeção de outro computador (v4)
1. No computador ligado ao projetor, abra `modularis.html` → **Tela remota** → **Usar este computador como tela dos alunos**
   (ou abra `modularis.html#remota`). Aparece um código de 6 números. Clique uma vez nessa tela para liberar som e tela cheia.
2. No seu computador, abra `modularis.html` → **Tela remota**, digite o código e clique em **Conectar**.
3. Tudo o que você projetar, o monitor e as etapas aparecem na tela remota. No painel do monitor, em **Som sai**,
   escolha **Na tela remota** para os bips e alarmes saírem nas caixas da sala.

Como funciona e limitações:
- Conexão direta e criptografada entre os navegadores (WebRTC, biblioteca PeerJS embutida no arquivo).
  O serviço gratuito do PeerJS (peerjs.com) só serve para os dois computadores se encontrarem pelo código.
- **Precisa de internet nos dois computadores**; não precisam estar na mesma rede.
- Redes muito restritas podem bloquear a conexão. Nesse caso, use as duas janelas no mesmo computador.
- Imagens são enviadas uma vez só e reaproveitadas. Os relógios dos dois computadores são sincronizados
  automaticamente para o monitor ficar no compasso certo.
- Para usar um servidor de conexão próprio (por exemplo, da faculdade): `modularis.html?servidor=endereco:porta`.

## Controlar pelo celular (v6)

O mesmo arquivo vira um controle remoto quando aberto num celular: a tela se reorganiza em uma coluna, os botões ficam do tamanho do dedo e aparece uma barra fixa embaixo com **Tela, Etapas, Informações, Monitor, Ventilador e Conexão**.

1. No computador do projetor, abra o `modularis.html` normalmente e clique em **Tela remota → Usar este computador como tela dos alunos**. Aparece um código de 6 números.
2. No celular, abra o Modularis pelo endereço da internet (veja abaixo), toque em **Conexão** e digite o código. O botão fica verde quando conectar.
3. Os sons do monitor e do ventilador saem no computador do projetor (já vem assim no celular).

Detalhes:
- **Abrir pelo endereço, não pelo arquivo.** Celulares não abrem bem um arquivo HTML salvo (o iPhone não roda; no Android o salvamento de casos falha). Por isso o celular precisa de um endereço https com o Modularis publicado. O computador do projetor pode continuar usando o arquivo.
- **Casos no celular:** os casos ficam guardados em cada aparelho. Exporte o caso no computador (Preparar casos → Exportar este caso (.json)), mande o arquivo para o celular (e-mail, WhatsApp, Drive) e importe no celular em Preparar casos → Importar…
- Se a tela do celular apagar ou você trocar de app, a conexão pode cair; ao voltar para o Modularis ele reconecta sozinho. Em endereço https, o celular não apaga a tela enquanto estiver conectado.
- Para forçar o modo celular num tablet, acrescente `#celular` ao endereço; para forçar o modo computador, acrescente `?pc`.

## Por que esta arquitetura
- **Um único arquivo HTML**, sem servidor e sem instalação: funciona nos computadores da faculdade
  (onde geralmente não se pode instalar programas) e offline.
- As duas janelas conversam por `window.postMessage` (a janela de projeção é aberta pelo painel) com
  `BroadcastChannel` como segundo canal. Se o painel for recarregado, a projeção se reconecta sozinha.
- Electron (aplicativo instalável) foi descartado nesta fase: exigiria instalação e não traz ganho agora.
  Se no futuro for útil (ex.: abrir a projeção direto no segundo monitor), o mesmo código pode ser empacotado.

## Como o monitor fica sincronizado
O instrutor envia os valores-alvo, a duração da transição e o horário de referência dos batimentos e respirações.
Cada janela calcula as mesmas curvas a partir disso (mesmo relógio do computador), então projeção,
janela do monitor, prévia e bip ficam no mesmo compasso.

---

## MedEval (versão web)
App de avaliação de habilidades médicas, também disponível no navegador: https://tarryloesinne.github.io/modularis/medeval/ (código-fonte em `medeval-fonte/`).
