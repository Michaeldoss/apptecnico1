import { useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Search, Plus, FileText, TrendingUp } from 'lucide-react';
import PartsInventory from '@/components/parts/PartsInventory';
import PartForm from '@/components/parts/PartForm';
import StockSnapshot from '@/components/parts/StockSnapshot';

const TechnicianParts = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingPart, setIsAddingPart] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const cache=useQueryClient();
  const handlePartAdded = () => {
    void cache.invalidateQueries({queryKey:['technical-stock']});
    setRefreshKey(prev => prev + 1);
  };

  return (
    <TechnicianLayout title="Controle de Peças e Estoque">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full max-w-sm">
            <label htmlFor="part-search" className="mb-1 block font-semibold">Pesquisar peças</label>
            <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input id="part-search" type="search"
              placeholder="Buscar por nome, MCM, máquina..."
              className="pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            </div>
          </div>
          
          <Button onClick={() => setIsAddingPart(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Nova Peça
          </Button>
        </div>

        <Tabs defaultValue="inventory" className="w-full">
          <TabsList aria-label="Controle de peças" className="grid h-auto w-full grid-cols-2 sm:grid-cols-4">
            <TabsTrigger value="inventory">Estoque</TabsTrigger>
            <TabsTrigger value="alerts">Alertas</TabsTrigger>
            <TabsTrigger value="reports">Relatórios</TabsTrigger>
            <TabsTrigger value="history">Histórico</TabsTrigger>
          </TabsList>
          
          <TabsContent value="inventory" className="space-y-4">
            <PartsInventory key={refreshKey} searchQuery={searchQuery} />
          </TabsContent>
          
          <TabsContent value="alerts" className="space-y-4">
            <StockSnapshot alerts />
          </TabsContent>
          
          <TabsContent value="reports" className="space-y-4">
            <StockSnapshot />
          </TabsContent>
          
          <TabsContent value="history" className="space-y-4">
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-4" />
              <p>Histórico de movimentações será implementado em breve</p>
            </div>
          </TabsContent>
        </Tabs>

        <PartForm 
          isOpen={isAddingPart}
          onClose={() => setIsAddingPart(false)}
          onSuccess={handlePartAdded}
        />
      </div>
    </TechnicianLayout>
  );
};

export default TechnicianParts;
