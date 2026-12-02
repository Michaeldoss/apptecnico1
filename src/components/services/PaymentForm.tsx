import { Button } from '@/components/ui/button';

export interface PaymentFormProps {
  onSubmit: (method: string) => void;
}

export default function PaymentForm({ onSubmit }: PaymentFormProps) {
  return (
    <div className="space-y-4">
      <p>
        Você escolhe a forma de pagamento no ambiente do Mercado Pago. O Instalei atualiza o pedido depois da
        confirmação do provedor.
      </p>
      <Button type="button" className="w-full" onClick={() => onSubmit('checkout')}>
        Continuar para o Mercado Pago
      </Button>
    </div>
  );
}
