import PhotoHeading from "@/components/layout/PhotoHeading";
import React from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import UserRegistrationForm from '@/components/auth/UserRegistrationForm';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { User, Briefcase, Building, CheckCircle } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import { destinationAfterLogin } from '@/components/layout/navigation';
type UserType = 'client' | 'technician' | 'store';
const paths = { client: '/cliente/register', technician: '/tecnico/register', store: '/loja/register' };

const UnifiedRegister = ({ role: selectedUserType }: { role?: UserType }) => {
  const { isAuthenticated, userType: currentRole } = useAuth();
  const navigate = useNavigate();

  const photos = { client: 'grafica', technician: 'tecnico', store: 'oficina' };
  const userTypes = [
    {
      type: 'client' as const,
      title: 'Cliente',
      description: 'Encontre técnicos especializados para manutenção e reparo dos seus equipamentos',
      icon: User,
      benefits: [
        'Encontre técnicos qualificados',
        'Agende serviços rapidamente',
        'Acompanhe em tempo real',
        'Avalie e comente'
      ]
    },
    {
      type: 'technician' as const,
      title: 'Técnico',
      description: 'Ofereça seus serviços técnicos especializados e encontre novos clientes',
      icon: Briefcase,
      benefits: [
        'Receba novos chamados',
        'Gerencie sua agenda',
        'Informe sua região',
        'Cadastre suas especialidades'
      ]
    },
    {
      type: 'store' as const,
      title: 'Lojista',
      description: 'Anuncie peças e equipamentos para quem procura assistência',
      icon: Building,
      benefits: [
        'Publique seus produtos',
        'Gerencie seu estoque',
        'Alcance mais clientes',
        'Atualize preços e fotos'
      ]
    }
  ];

  if (isAuthenticated && currentRole) return <Navigate to={destinationAfterLogin(currentRole)} replace />;

  if (selectedUserType) {
    return (
    <div className="in-portal in-register min-h-screen">
        <Navbar />
        
        <main className="in-signup-form flex-grow">
          <aside className="in-signup-aside" aria-hidden="true"><img src={'/fotografia/' + photos[selectedUserType] + '.webp'} alt=""/></aside>
          <UserRegistrationForm
            userType={selectedUserType}
            key={selectedUserType}
            onBack={() => navigate('/register')}
          />
        </main>
        
        <Footer />
      </div>
    );
  }

  return (
    <div className="in-portal in-register min-h-screen">
      <Navbar />
      
      {/* Hero Section */}
      <PhotoHeading title="Crie sua conta" description="Escolha como você quer usar o Instalei." photo="impressao-textil"/>
      
      <main className="flex-grow px-4 py-12 relative z-10 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="grid md:grid-cols-3 gap-8">
            {userTypes.map((userType) => {
              const IconComponent = userType.icon;
              
              return (
                <Card 
                  key={userType.type}
                  className={`group transition-shadow duration-300 hover:shadow-xl border-0 brand-role-${userType.type} text-white relative overflow-hidden`}
                >
                  <img className="in-signup-photo" src={'/fotografia/' + photos[userType.type] + '.webp'} alt=""/>
                  <CardHeader className="text-left pb-4 relative z-10">
                    <div className="in-signup-icon">
                      <IconComponent size={20} />
                    </div>
                    
                    <CardTitle className="text-2xl font-bold text-white mb-2">
                      {userType.title}
                    </CardTitle>
                    
                    <CardDescription className="text-white/90 leading-relaxed">
                      {userType.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-4 relative z-10">
                    {/* Benefits */}
                    <div className="space-y-3">
                      {userType.benefits.map((benefit, index) => (
                        <div key={index} className="flex items-center gap-3">
                          <CheckCircle className="h-5 w-5 text-white flex-shrink-0" />
                          <span className="text-white text-sm font-medium">{benefit}</span>
                        </div>
                      ))}
                    </div>
                    
                    <Button asChild variant="outline" className="w-full text-slate-900">
                      <Link to={paths[userType.type]}>Criar conta de {userType.title.toLowerCase()}</Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          
          {/* Login Link */}
          <div className="text-center mt-12">
            <p className="text-gray-600 mb-4">Já tem uma conta?</p>
            <Button
              variant="outline"
              onClick={() => navigate('/login')}
              className="border-primary text-primary hover:bg-primary hover:text-white"
            >
              Fazer Login
            </Button>
          </div>
        </div>
      </main>
      
      <Footer />
    </div>
  );
};

export default UnifiedRegister;