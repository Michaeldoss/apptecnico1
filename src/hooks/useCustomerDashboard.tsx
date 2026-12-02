interface CustomerStats {
  totalPaid: number;
  pendingPayments: number;
  weeklyGrowth: number;
  favoredTechnician: {
    name: string;
    amount: number;
  };
  monthlyOperatingCosts: number;
  averageCallCost: number;
}

interface CustomerServiceMetrics {
  activeServices: number;
  pendingQuotes: number;
  completedThisMonth: number;
  totalSpent: number;
  averageResponseTime: string;
  equipmentCount: number;
  emergencyCalls: number;
  preventiveMaintenance: number;
}

interface ServiceOrder {
  id: string;
  number: string;
  date: string;
  technician: string;
  status: 'aberta' | 'em_andamento' | 'concluida' | 'cancelada';
  problem: string;
  solution?: string;
  parts: string[];
  cost: number;
}

interface Equipment {
  id: number;
  type: string;
  brand: string;
  model: string;
  status: 'active' | 'maintenance' | 'inactive';
  location: string;
  lastMaintenance: string;
  totalCost: number;
  partsUsed: number;
  laborHours: number;
  mostUsedPart: string;
  image?: string;
  serialNumber: string;
  purchaseDate: string;
  serviceOrders: ServiceOrder[];
}

interface FinancialBreakdown {
  category: string;
  amount: number;
  percentage: number;
  trend: 'up' | 'down' | 'stable';
}

interface MostUsedPart {
  name: string;
  quantity: number;
  totalCost: number;
  equipment: string;
  lastUsed: string;
}

export const useCustomerDashboard = () => {
  const equipment: Equipment[] = [];
  const stats: CustomerStats = {
    totalPaid: 0,
    pendingPayments: 0,
    weeklyGrowth: 0,
    favoredTechnician: {
      name: 'Nenhum técnico ainda',
      amount: 0
    },
    monthlyOperatingCosts: 0,
    averageCallCost: 0
  };

  const serviceMetrics: CustomerServiceMetrics = {
    activeServices: 0,
    pendingQuotes: 0,
    completedThisMonth: 0,
    totalSpent: 0,
    averageResponseTime: '--',
    equipmentCount: 0,
    emergencyCalls: 0,
    preventiveMaintenance: 0
  };

  const weeklyPayments = [
    { week: 'Sem 1', payments: 0 },
    { week: 'Sem 2', payments: 0 },
    { week: 'Sem 3', payments: 0 },
    { week: 'Sem 4', payments: 0 }
  ];

  const financialBreakdown: FinancialBreakdown[] = [
    { category: 'Peças e Componentes', amount: 0, percentage: 0, trend: 'stable' },
    { category: 'Mão de Obra', amount: 0, percentage: 0, trend: 'stable' },
    { category: 'Deslocamento', amount: 0, percentage: 0, trend: 'stable' },
    { category: 'Manutenção Preventiva', amount: 0, percentage: 0, trend: 'stable' }
  ];

  const mostUsedParts: MostUsedPart[] = [];

  const equipmentCosts = equipment.map(eq => ({
    name: eq.type,
    cost: eq.totalCost,
    parts: eq.partsUsed,
    hours: eq.laborHours
  }));

  // New function to get equipment by ID
  const getEquipmentById = (id: number) => {
    return equipment.find(eq => eq.id === id);
  };

  // New function to get service orders by equipment
  const getServiceOrdersByEquipment = (equipmentId: number) => {
    const foundEquipment = getEquipmentById(equipmentId);
    return foundEquipment ? foundEquipment.serviceOrders : [];
  };

  return {
    stats,
    serviceMetrics,
    equipment,
    weeklyPayments,
    financialBreakdown,
    mostUsedParts,
    equipmentCosts,
    getEquipmentById,
    getServiceOrdersByEquipment,
    isNewUser: equipment.length === 0
  };
};
