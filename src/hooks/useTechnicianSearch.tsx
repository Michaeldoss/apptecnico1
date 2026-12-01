import { useState, useEffect, useMemo } from 'react';
import { Technician } from '@/types/technician';
import { supabase } from '@/integrations/supabase/client';
import { matchesEquipment, searchText } from '@/lib/equipmentSearch';
import { type EquipmentType } from '@/types/equipment';

export const useTechnicianSearch = (initialCity = '', initialEquipment: EquipmentType | '' = '') => {
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTechnician, setSelectedTechnician] = useState<Technician | null>(null);
  const [searchLocation, setSearchLocation] = useState('');
  const [filterByService, setFilterByService] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [selectedCity, setSelectedCity] = useState(initialCity);
  const [selectedEquipmentType, setSelectedEquipmentType] = useState<string>(initialEquipment);
  const [filters, setFilters] = useState({
    query: '',
    city: initialCity,
    state: '',
    equipmentType: initialEquipment as string,
    specialty: '',
    availability: '',
    priceRange: [0, 200] as [number, number],
  });

  useEffect(() => {
    setSelectedCity(initialCity);
    setSelectedEquipmentType(initialEquipment);
    setSelectedTechnician(null);
    setFilters(previous => ({ ...previous, city: initialCity, equipmentType: initialEquipment }));
  }, [initialCity, initialEquipment]);

  useEffect(() => {
    const fetchTechnicians = async () => {
      try {
        setLoading(true);
        setLoadFailed(false);
        
        // Fetch only public-safe technician data
        const { data, error } = await supabase
          .from('tecnicos_public')
          .select(`
            id,
            nome,
            especialidades,
            nota_perfil,
            cidade,
            estado,
            foto_perfil_url,
            experiencia_anos,
            verificado,
            latitude,
            longitude,
            created_at
          `)
          .eq('ativo', true)
          .order('nota_perfil', { ascending: false });

        if (error) {
          console.error('Error fetching technicians:', error);
          setTechnicians([]);
          setLoadFailed(true);
          return;
        }

        // Transform database data to match Technician interface
        const transformedTechnicians: Technician[] = (data || []).map(tech => ({
          id: parseInt(tech.id) || 0,
          name: tech.nome || '',
          location: `${tech.cidade || ''}, ${tech.estado || ''}`.trim().replace(/^,\s*|,\s*$/g, '') || 'Localização não informada',
          specialties: tech.especialidades || [],
          rating: tech.nota_perfil || 0,
          reviewCount: 0, // This would need to come from a reviews table
          description: `Técnico especializado em ${(tech.especialidades || []).join(', ')} com ${tech.experiencia_anos || 0} anos de experiência.`,
          coordinates: [tech.latitude || 0, tech.longitude || 0] as [number, number],
          state: tech.estado || '',
          city: tech.cidade || '',
          availability: ['Segunda a Sexta'], // Default availability
          equipmentTypes: tech.especialidades || [],
          pricing: {
            quotePrice: 0, // Always free
            visitPrice: 50, // Default visit price 
            laborPrice: 80, // Default labor price
          },
        }));

        setTechnicians(transformedTechnicians);
      } catch (error) {
        console.error('Error in fetchTechnicians:', error);
        setTechnicians([]);
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    };

    fetchTechnicians();
  }, []);

  const filteredTechnicians = useMemo(() => {
    let filtered = [...technicians];

    // Filtro por query (nome, especialidade, localização)
    if (filters.query) {
      const query = filters.query.toLowerCase();
      filtered = filtered.filter(tech => 
        tech.name.toLowerCase().includes(query) ||
        tech.specialties.some(spec => spec.toLowerCase().includes(query)) ||
        tech.location.toLowerCase().includes(query) ||
        tech.description.toLowerCase().includes(query) ||
        tech.city.toLowerCase().includes(query) ||
        tech.state.toLowerCase().includes(query)
      );
    }

    // Filtro por cidade
    if (filters.city) {
      filtered = filtered.filter(tech => 
        searchText(tech.city ?? '').includes(searchText(filters.city))
      );
    }

    // Filtro por estado
    if (filters.state) {
      filtered = filtered.filter(tech => tech.state === filters.state);
    }

    // Filtro por tipo de equipamento
    if (filters.equipmentType) {
      filtered = filtered.filter(tech =>
        matchesEquipment(tech.equipmentTypes ?? [], filters.equipmentType as EquipmentType)
      );
    }

    // Filtro por especialidade
    if (filters.specialty) {
      filtered = filtered.filter(tech =>
        tech.specialties.some(spec => 
          spec.toLowerCase().includes(filters.specialty.toLowerCase())
        )
      );
    }

    // Filtro por disponibilidade
    if (filters.availability) {
      filtered = filtered.filter(tech => 
        tech.availability.includes(filters.availability)
      );
    }

    // Filtro por faixa de preço
    filtered = filtered.filter(tech => {
      const maxPrice = Math.max(tech.pricing.visitPrice, tech.pricing.laborPrice);
      return maxPrice >= filters.priceRange[0] && maxPrice <= filters.priceRange[1];
    });

    return filtered;
  }, [technicians, filters]);

  const updateFilters = (newFilters: Partial<typeof filters>) => {
    setFilters(prev => ({ ...prev, ...newFilters }));
  };

  const clearFilters = () => {
    setFilters({
      query: '',
      city: '',
      state: '',
      equipmentType: '',
      specialty: '',
      availability: '',
      priceRange: [0, 200],
    });
  };

  const getUniqueValues = (key: 'city' | 'state' | 'specialties' | 'equipmentTypes') => {
    const values = new Set<string>();
    
    technicians.forEach(tech => {
      if (key === 'specialties' || key === 'equipmentTypes') {
        tech[key].forEach(item => values.add(item));
      } else {
        values.add(tech[key]);
      }
    });
    
    return Array.from(values).sort();
  };

  return {
    technicians: filteredTechnicians,
    loading,
    loadFailed,
    filters,
    updateFilters,
    clearFilters,
    getUniqueValues,
    totalResults: filteredTechnicians.length,
    hasResults: filteredTechnicians.length > 0,
    // Interface compatibility
    searchQuery,
    setSearchQuery,
    selectedTechnician,
    setSelectedTechnician,
    searchLocation,
    setSearchLocation,
    filterByService,
    setFilterByService,
    selectedState,
    setSelectedState,
    selectedCity,
    setSelectedCity,
    selectedEquipmentType,
    setSelectedEquipmentType
  };
};