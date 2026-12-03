# Contratação de assistência técnica

O mesmo protocolo acompanha a busca do profissional, o orçamento, a visita, a entrega e a decisão sobre o pagamento. O cliente seleciona o técnico por equipamento, especialidade, mapa ou histórico. O técnico recebe o pedido em Chamados recebidos. Cada participante encontra a conversa, o histórico e os documentos no atendimento.

| Evento | Quem registra | Efeito |
| --- | --- | --- |
| Pedido com técnico ou atribuição posterior | Cliente | O técnico recebe o chamado no painel |
| Proposta enviada | Técnico | Cliente pode aceitar ou recusar dentro da validade |
| Orçamento aprovado | Cliente | A OS registra o valor e cria uma contratação única com os dois participantes |
| Taxa separada de visita ou diagnóstico | Técnico e cliente | O aceite registra a parcela que poderá ser devida se o serviço encerrar por falta de peças |
| Visita, chegada e diagnóstico | Técnico | Horário e relato passam a integrar o histórico |
| Início ou retomada da manutenção | Técnico | Exige orçamento aprovado. Quando há cobrança protegida iniciada, exige retenção confirmada |
| Entrega para conferência | Técnico | O cliente pode consultar o relato, fotos e documentos e decidir |
| Revisão, espera ou retorno | Participantes conforme a etapa | O chamado continua aberto. O valor retido aguarda decisão |
| Aceite da entrega | Cliente | A ordem encerra e a retenção conciliada gera instrução de repasse |
| Cancelamento antes do atendimento | Cliente ou técnico | A retenção conciliada gera instrução de devolução integral |
| Falta de peças com encerramento | Técnico | A devolução desconta somente a taxa aprovada separadamente e executada |
| Cancelamento depois da execução ou pagamentos divergentes | Participantes e conciliação | O destino financeiro segue para revisão |

## Integração com o provedor

O serviço que se comunica com o provedor roda no servidor. As contas e os comprovantes de conciliação ficam em tabelas privadas. As operações abaixo são acessíveis apenas ao integrador do servidor.

1. Após validar a identidade e a capacidade de retenção da conta do técnico no provedor, registre o vínculo com `vincular_recebedor_protegido_os`.
2. Ao iniciar o checkout, autentique o cliente e passe seu identificador de sessão e a OS a `preparar_cobranca_protegida_os`. Use a chave da contratação para idempotência no provedor. Obtenha o valor e o destino da resposta. A conta do recebedor fica fixada naquela cobrança.
3. Autentique a notificação do provedor, consulte a transação na API dele e confira sua referência e a garantia ativa antes de chamar `conciliar_custodia_os`. Uma aprovação de cartão ou um Pix recebido isoladamente não comprovam custódia. O banco confere moeda, valor, conta e identificação do recebimento. Notificações repetidas são idempotentes.
4. Consulte `liquidacoes_pendentes_os`. Antes de movimentar valores, confira a instrução atual e o saldo protegido no provedor. Cada perna usa uma chave idempotente estável formada por contratação e operação. Em timeout, reconcilie a mesma chave antes de repetir. Uma divergência exige revisão.
5. Após confirmar a operação na API do provedor, use `confirmar_liquidacao_os` com comprovante e valor efetivo. Uma devolução parcial com taxa exige confirmação das duas pernas aplicáveis. A liberação ao saldo do recebedor e a transferência bancária podem ter datas diferentes.

## Disponibilidade

O checkout bancário de serviços continua desativado até haver provedor habilitado para o prazo do atendimento, cadastro do recebedor, credenciais e validação em homologação. A integração de produtos, a assinatura e a carteira têm fluxos independentes. O código de contratação e a suíte de testes não acessam contas de produção para simular uma movimentação.

Os testes em `tests/service-tracking.test.mjs` exercitam as migrações em PostgreSQL local. Eles cobrem eventos repetidos, confirmação tardia, divergência de valor ou recebedor, entrega contestada, retorno, encerramento e comprovantes financeiros.

## Piloto de Pix com garantia do Asaas

Em `/pagamentos/teste-pix`, qualquer pessoa pode experimentar os três desfechos localmente. O segundo painel usa a função `asaas-pix-teste`, exclusiva de operadores do piloto e administradores autenticados. A simulação do navegador nunca acessa o provedor.

O piloto externo requer uma subconta de **sandbox** com Conta Escrow habilitada e um cliente fictício registrado nela. Configure `ASAAS_SANDBOX_API_KEY` e `ASAAS_SANDBOX_CUSTOMER_ID` nos secrets das Edge Functions. Use a chave da subconta no formato atual de homologação. O servidor aceita exclusivamente o endereço de sandbox do Asaas. Os três testes usam identificadores próprios e não leem nem gravam ordens, transações ou saldos de produção.

Cada cenário gera um QR Pix e permite simular o recebimento. Antes de estornar ou liberar, a função verifica o pagamento pelo ID, a referência, o pagador, os R$ 620, a garantia ativa e a data de expiração. Confirme o estorno pela API de simulação e consulte o estado do estorno antes da liberação de eventual saldo. A parcela do técnico é bruta. As tarifas e a disponibilidade de saldo para devolução devem ser conferidas na conta de teste.

O Asaas pode encerrar uma garantia na expiração. O painel mostra a data e encaminha uma liberação inesperada para revisão. Uma resposta ambígua impede repetir automaticamente a movimentação. Use “Consultar situação” para reconciliar com o provedor. Antes de lançar cobrança real, valide saldo para estorno, tarifas, prazo máximo de atendimento e tratamento de garantia próxima do vencimento.
