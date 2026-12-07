
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import GoogleAuthProvider from '@/components/auth/GoogleAuthProvider';
import { AuthProvider } from '@/context/AuthContext';
import './index.css';
import './identity.css';
import './photography.css';
import './workspace-design.css';
import './brand.css';
import './interface.css';
import './pages/store/shipping.css';
import './journeys.css';
import './portal-colors.css';
import './page-design.css';

try { if (localStorage.getItem('instalei-density') === 'compact') document.documentElement.dataset.density = 'compact'; } catch {}
const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <AuthProvider>
      <GoogleAuthProvider>
        <App />
      </GoogleAuthProvider>
    </AuthProvider>
  </React.StrictMode>
);
