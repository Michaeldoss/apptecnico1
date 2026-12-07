import type { ReactNode } from 'react';
import PublicLayout from '@/components/layout/PublicLayout';

type AccountLayoutProps = {
  photo: string;
  area?: 'cliente' | 'tecnico' | 'loja';
  children: ReactNode;
};
export default function AccountLayout({ photo, area, children }: AccountLayoutProps) {
  return <PublicLayout className="account-page">
    <div className="account-frame" data-portal={area}>
      <div className="account-content">{children}</div>
      <div className="account-photo" aria-hidden="true">
        <img src={'/fotografia/' + photo + '.webp'} alt="" />
      </div>
    </div>
  </PublicLayout>;
}
