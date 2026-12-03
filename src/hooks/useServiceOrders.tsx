import { useState, useEffect } from 'react';
import { ServiceOrder, ServiceOrderStatus } from '@/types/service-order';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';

export const useServiceOrders = () => {
  const [serviceOrders, setServiceOrders] = useState<ServiceOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const [filters, setFilters] = useState({
    status: '' as ServiceOrderStatus | '',
    search: '',
    dateRange: {
      start: '',
      end: ''
    }
  });

  const fetchServiceOrders = async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('*')
        .eq('tecnico_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const contacts=await supabase.from('contatos_dos_atendimentos').select('cliente_id,nome,telefone');
      if (contacts.error) throw contacts.error;
      const byId=new Map(contacts.data.map(c=>[c.cliente_id,c]));
      // Transformar dados do Supabase para o formato ServiceOrder
      const transformedOrders: ServiceOrder[] = (data || []).map((order: any) => ({
        id: order.id,
        number: `OS-${order.id.slice(0, 8)}`,
        status: order.status || 'aberta',
        createdAt: order.created_at,
        updatedAt: order.updated_at,
        completedAt: order.data_conclusao,
        acceptedAt: order.aceite_final_em,
        stageVersion: order.versao_etapa,
        client: {
          name: byId.get(order.cliente_id)?.nome || '',
          document: '',
          phone: byId.get(order.cliente_id)?.telefone || '',
          email: undefined,
          address: {
            street: order.endereco_servico || '',
            number: '',
            complement: undefined,
            neighborhood: '',
            city: '',
            state: '',
            zipCode: ''
          }
        },
        equipment: order.titulo || '',
        serialNumber: order.descricao || '',
        reportedProblem: order.descricao || '',
        technician: 'Técnico',
        attendant: 'Atendente',
        items: [],
        subtotal: order.valor_servico || 0,
        discount: 0,
        total: order.valor_total || 0,
        paymentCondition: 'À vista',
        servicesPerformed: '',
        observations: '',
        attachments: [],
        history: []
      }));

      setServiceOrders(transformedOrders);
    } catch (error: any) {
      console.error('Erro ao carregar ordens:', error);
      toast.error('Erro ao carregar ordens de serviço');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchServiceOrders();
  }, [user]);

  const shareViaWhatsApp = (order: ServiceOrder) => {
    const message = `*Ordem de Serviço ${order.number}*\n\n` +
      `Cliente: ${order.client.name}\n` +
      `Equipamento: ${order.equipment}\n` +
      `Problema: ${order.reportedProblem}\n` +
      `Valor Total: R$ ${order.total.toFixed(2)}\n\n` +
      `Status: ${order.status}`;
    
    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/${order.client.phone.replace(/\D/g, '')}?text=${encodedMessage}`;
    window.open(whatsappUrl, '_blank');
  };

  const shareViaEmail = (order: ServiceOrder) => {
    const subject = `Ordem de Serviço ${order.number}`;
    const body = `Prezado(a) ${order.client.name},\n\n` +
      `Segue os detalhes da ordem de serviço:\n\n` +
      `Número: ${order.number}\n` +
      `Equipamento: ${order.equipment}\n` +
      `Problema Relatado: ${order.reportedProblem}\n` +
      `Valor Total: R$ ${order.total.toFixed(2)}\n\n` +
      `Atenciosamente,\n` +
      `Equipe Técnica`;
    
    const mailtoUrl = `mailto:${order.client.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailtoUrl;
  };

  const filteredOrders = serviceOrders.filter(order => {
    if (filters.status && order.status !== filters.status) return false;
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      return (
        order.number.toLowerCase().includes(searchLower) ||
        order.client.name.toLowerCase().includes(searchLower) ||
        order.equipment.toLowerCase().includes(searchLower)
      );
    }
    return true;
  });

  return {
    serviceOrders: filteredOrders,
    loading,
    filters,
    setFilters,
    shareViaWhatsApp,
    shareViaEmail,
    refreshOrders: fetchServiceOrders
  };
};
