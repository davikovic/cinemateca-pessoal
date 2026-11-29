'use client';

import Link from 'next/link';
import { ProfileSwitcher } from '@/components/ProfileSwitcher';

interface EditorialNavProps {
  active: 'acervo' | 'listas' | 'curadoria';
  onProfileChanged?: () => void;
}

export function EditorialNav({ active, onProfileChanged }: EditorialNavProps) {
  const items: Array<{ key: 'acervo' | 'listas' | 'curadoria'; href: string; label: string }> = [
    { key: 'acervo', href: '/', label: 'Acervo' },
    { key: 'listas', href: '/listas', label: 'Listas' },
    { key: 'curadoria', href: '/curadoria', label: 'Curadoria' },
  ];

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
      <nav aria-label="Navegação principal" className="flex items-center gap-6">
        {items.map((item) => {
          const isActive = active === item.key;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`border-b-2 pb-1 text-[11px] uppercase tracking-[0.2em] transition-colors ${
                isActive
                  ? 'border-[#7E2A38] text-[#F2EDE4]'
                  : 'border-transparent text-[#A8A298] hover:text-[#F2EDE4]'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <ProfileSwitcher onProfileChanged={onProfileChanged} />
    </div>
  );
}
