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

### Preparar o teste externo

Use apenas o [Sandbox do Asaas](https://docs.asaas.com/docs/sandbox). Neste exercício uma subconta fictícia representa o técnico e emite o Pix. A conta principal representa o Instalei. Habilite o split e a Conta Escrow no ambiente de teste e configure a garantia da emissora antes do pagamento. Esta integração não ativa produtos bancários.

Guarde os quatro valores nos segredos das Edge Functions. Nunca os coloque no navegador, no repositório ou em uma mensagem.

| Segredo | Origem |
| --- | --- |
| `ASAAS_SANDBOX_MAIN_API_KEY` | Chave da conta principal de teste, com acesso à própria carteira, consulta de subconta e configuração da garantia, e encerramento manual |
| `ASAAS_SANDBOX_API_KEY` | Chave distinta da subconta de teste, com acesso à carteira, cliente, Pix, estornos, simulação e leitura da garantia |
| `ASAAS_SANDBOX_ACCOUNT_ID` | ID da subconta emissora cadastrada na conta principal |
| `ASAAS_SANDBOX_CUSTOMER_ID` | ID de um cliente fictício ativo da subconta |

No painel restrito, escolha **Verificar conexão sem gerar cobrança**. A verificação faz apenas leituras, compara as carteiras, valida o vínculo do técnico e verifica o cliente e o prazo de 1 a 45 dias. A checagem se repete antes da criação e da simulação do pagamento. O Asaas ainda pode recusar o split ou o estorno. Uma consulta bem-sucedida não atesta permissões de escrita nem saldo para estorno.

### Conferir os três cenários

Cada operador pode abrir um caso por cenário. Os dados do teste ficam separados das ordens e transações de produção.

| Cenário de R$ 620 | Valor para o cliente | Valor bruto de serviço |
| --- | ---: | ---: |
| Entrega aceita | R$ 0 | R$ 620 |
| Cancelamento antes da visita | R$ 620 | R$ 0 |
| Falta de peça após diagnóstico aprovado e realizado | R$ 520 | R$ 100 |

A comissão fictícia é de 10% sobre o valor líquido informado pelo Asaas. A carteira de destino vem da conta principal. A simulação local ignora as tarifas. No sandbox, o estorno reverte proporcionalmente a comissão do split original, com arredondamento em centavos. As tarifas continuam a cargo da emissora neste exercício. Confira o saldo disponível e se o provedor aceita estorno com garantia ativa. Uma recusa não autoriza liberação prévia.

Gere o QR Pix, simule o pagamento e consulte o resultado. O servidor confere referência, pagador, valor, carteira, divisão, recebimento e garantia. Para os casos com devolução, solicite o estorno, simule a confirmação se estiver pendente e confira a devolução do participante. Só libere o saldo restante de uma garantia ativa após as verificações. A subconta consulta a cobrança. A conta principal encerra a garantia. O teste do marketplace também usa a chave da conta principal para encerrar a garantia e mantém as suas próprias regras de entrega.

As mensagens de prazo são exibidas ao consultar o teste e usam dias de calendário de São Paulo. Não há envio automático de alertas. Uma contestação não suspende a expiração. Se uma ação ficar sem resposta, use **Consultar situação** antes de qualquer intervenção. A reserva da operação impede repetir uma solicitação ambígua. Uma liberação inesperada exige revisão. Confira o extrato de ambas as contas antes de considerar o repasse homologado.

Referências do Asaas para [split com garantia](https://docs.asaas.com/docs/split-para-contas-com-conta-escrow), [estorno](https://docs.asaas.com/reference/estornar-cobranca) e [consulta de estornos](https://docs.asaas.com/reference/listar-estornos-de-uma-cobranca).
