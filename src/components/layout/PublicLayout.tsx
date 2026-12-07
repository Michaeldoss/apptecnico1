import PhotoHeading from "@/components/layout/PhotoHeading";
import React, { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import Navbar from './Navbar';
import Footer from './Footer';

type PublicLayoutProps = {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  showHeader?: boolean;
  className?: string;
  section?: 'assistencia' | 'catalogo' | 'oportunidades' | 'ajuda';
};

const PublicLayout: React.FC<PublicLayoutProps> = ({ 
  children, 
  title, 
  subtitle, 
  showHeader = false,
  className, section
}) => {

  return (
    <div className="in-public min-h-screen flex flex-col" data-section={section}>
      <Navbar />
      
      {showHeader && title && (
        <PhotoHeading title={title} description={subtitle} photo="oficina"/>
      )}
      
      <main id="conteudo" className={cn("flex-1", className)}>
        {children}
      </main>
      
      <Footer />
    </div>
  );
};

export default PublicLayout;