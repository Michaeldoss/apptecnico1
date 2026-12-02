import type { ReactNode } from 'react';
import PublicLayout from '@/components/layout/PublicLayout';

export default function AccountLayout({ photo, children }: { photo: string; children: ReactNode }) {
  return <PublicLayout className="account-page">
    <div className="account-frame">
      <div className="account-content">{children}</div>
      <div className="account-photo" aria-hidden="true">
        <img src={'/fotografia/' + photo + '.webp'} alt="" />
      </div>
    </div>
  </PublicLayout>;
}
