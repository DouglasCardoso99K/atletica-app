# App da Atlética Feitiçeira

Membro vê quanto deve, copia o PIX, envia o comprovante e recebe notificação no dia 25.
Tudo em plano gratuito. **Não cadastre cartão em lugar nenhum.**

## 1. Planilha no Google
1. Na planilha de mensalidades do Claude, baixe como `.xlsx`.
2. Envie ao seu Google Drive e abra com o Planilhas Google (Arquivo > Salvar como Planilhas Google).
3. Confira os valores da aba Controle. Daqui em diante **esta é a planilha oficial**.

## 2. Firebase (plano Spark, gratuito)
1. console.firebase.google.com > Adicionar projeto (pode desligar o Google Analytics).
2. Configurações do projeto > Geral > adicionar app Web. Copie `apiKey`, `projectId`, `messagingSenderId`, `appId` para `docs/config.js`.
3. Configurações > Cloud Messaging > Certificados push da Web > Gerar. Copie a chave pública para `vapid`.
4. Configurações > Contas de serviço > Gerar nova chave privada. **Esse arquivo é senha:** não mande a ninguém nem coloque no GitHub.
5. Se o Firebase pedir upgrade para o plano Blaze, não aceite: nada aqui precisa dele.

## 3. Apps Script
1. Na planilha: Extensões > Apps Script. Cole `apps-script/Code.gs`.
2. Configurações do projeto: fuso `America/Sao_Paulo`. Em Propriedades do script, crie:
   - `CONTA_SERVICO`: o conteúdo inteiro do arquivo da chave privada
   - `PROJETO`: o `projectId`
   - `APP_URL`: o endereço do site, terminando em `/`
3. Implantar > Nova implantação > App da Web. Executar como **você**; acesso: **qualquer pessoa**.
   Copie a URL para `api` em `docs/config.js`.
4. Recarregue a planilha. Menu **Atlética App**: rode os itens 1 e 2 e autorize.

## 4. Site
No GitHub: Settings > Pages > Deploy from a branch > `main`, pasta `/docs`.
Endereço: `https://douglascardoso99k.github.io/atletica-app/` (use como `APP_URL`). O site não tem dado de membro.

## 5. Membros
Mande a cada um o link `APP_URL?c=CÓDIGO` (o código está na aba App).
- Android: abrir no Chrome > Instalar app > Ativar lembretes.
- iPhone (iOS 16.4 ou mais novo): abrir no Safari > Compartilhar > Adicionar à Tela de Início > abrir pelo ícone > digitar o código > Ativar lembretes.

## 6. APK para Android (só depois de o site estar no ar)
O projeto do APK está em `android/`. A chave de assinatura fica **fora do GitHub**: sem ela e a senha não dá para atualizar o APK.

1. Para gerar de novo, com o Android SDK instalado: `CHAVE_APK=caminho/atletica.keystore CHAVE_SENHA=... gradle :app:assembleRelease` (aumente o `versionCode` antes).
2. Para abrir sem barra de endereço, o `android/assetlinks.json` precisa estar em `https://douglascardoso99k.github.io/.well-known/assetlinks.json`.
   Isso exige um repositório público chamado `douglascardoso99k.github.io`, com um arquivo vazio `.nojekyll` na raiz.
3. Mande o `.apk` aos membros. O Android vai pedir para permitir a instalação de fonte desconhecida.

Não precisa de Google Play nem de cartão.

## Responsáveis pelas finanças
No app, o responsável vê os comprovantes a conferir e a lista de quem está devendo, com o valor de cada um.
1. Na aba **App**, escreva `SIM` na coluna Responsável da pessoa.
2. Compartilhe a planilha e a pasta "Comprovantes Atlética" com ela **como leitor**. Editor consegue abrir a chave privada do Firebase.
3. No app dela aparece "Comprovantes a conferir": abrir o arquivo, conferir o PIX no extrato, digitar o valor e Aprovar.
4. O valor entra na coluna do mês atual da aba Controle, com o nome de quem aprovou. Para desfazer, o dono da planilha corrige a célula.

Se trocar o `Code.gs` depois de publicado: Implantar > Gerenciar implantações > editar > **Nova versão**.

## Vendas e despesas
Só quem é responsável vê as abas **Vendas** e **Despesas** no app. O que for salvo vai para as abas de mesmo nome na planilha.
A aba **Caixa** calcula o dinheiro em caixa: saldo inicial + mensalidades recebidas depois dele + vendas − despesas.
Ao mudar o "Saldo inicial", atualize junto "Mensalidades já contadas" com a soma atual das colunas de mês da aba Controle.
Para corrigir um lançamento errado, o dono da planilha edita ou apaga a linha. Não renomeie os itens da coluna A da aba Caixa.

## Cuidados
- O código funciona como senha: quem o tiver vê a dívida daquela pessoa. Para trocar, apague a linha na aba App e rode o item 1.
- Comprovante enviado entra como "A conferir". Só aprove depois de ver o PIX no extrato.
- A pasta "Comprovantes Atlética" do Drive não deve ser compartilhada.
