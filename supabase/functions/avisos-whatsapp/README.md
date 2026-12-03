# Avisos de atendimento pelo WhatsApp

O sino funciona assim que as migrações estão aplicadas. Para habilitar o canal externo, configure um remetente do Instalei na WhatsApp Business Platform. Os dados abaixo pertencem ao projeto Supabase do Instalei e devem ser armazenados em **Edge Function Secrets**.

| Nome | Valor |
| --- | --- |
| INST_AWA_NUMERO | Número público do remetente com código do país e DDD, apenas dígitos |
| INST_AWA_PHONE_ID | Phone Number ID do mesmo número na Meta |
| INST_AWA_TOKEN | Token de sistema com permissão de envio para esse número |
| INST_AWA_APP_SECRET | App Secret do aplicativo da Meta vinculado ao número |
| INST_AWA_VERIFY_TOKEN | Segredo escolhido para verificar a inscrição do webhook |
| INST_AWA_TEMPLATE | Nome do modelo de utilidade aprovado em pt_BR |
| INST_AWA_GRAPH_VERSION | Opcional. Versão da Graph API, padrão v25.0 |

1. No WhatsApp Manager, prepare o modelo em português do Brasil com **uma variável posicional no corpo** e um botão **URL dinâmica**. Exemplo de corpo: “Atualização do seu chamado no Instalei: {{1}}. Abra o atendimento para ver os detalhes.” Exemplo da variável: “O cliente aprovou o orçamento”. Para o botão **Abrir atendimento**, use o endereço oficial do site seguido de `/{{1}}`, por exemplo `https://instalei-doss.vercel.app/{{1}}`. A função envia no sufixo a rota relativa do aviso.
2. Cadastre o webhook `https://zvokljetwvykcpolyqgp.supabase.co/functions/v1/avisos-whatsapp` na conta WhatsApp Business do remetente. Use o mesmo verify token e assine o campo `messages`. O webhook valida a assinatura do aplicativo e o identificador do número em cada evento.
3. Ative o canal na interface depois da aprovação do modelo e da inscrição do webhook, preenchendo `INST_AWA_TEMPLATE` por último. Faça um teste com duas contas de teste e um número de telefone autorizado.
4. Cada participante abre **Avisos → Ativar no meu WhatsApp** e envia a mensagem de confirmação. Pode desligar os avisos no painel ou responder **SAIR** ao número oficial. Textos livres enviados no WhatsApp não entram na conversa do chamado.

O agendador consulta a fila a cada minuto. Mensagens de chat têm espera inicial de 45 segundos e os avisos do mesmo chamado são agrupados. Avisos já lidos, vencidos ou de uma inscrição desativada são descartados antes da reserva. O identificador do aviso acompanha o envio e o recibo assinado. Na tabela privada `instalei_private.envios_wa`, `aceito` sinaliza aceite pela Meta, `entregue` e `lido` dependem de recibos. Um timeout tem estado `incerto` e não dispara reenvio automático.
