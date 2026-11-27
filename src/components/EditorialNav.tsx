'use client';

import Link from 'next/link';

interface EditorialNavProps {
  active: 'acervo' | 'curadoria';
}

export function EditorialNav({ active }: EditorialNavProps) {
  const items: Array<{ key: 'acervo' | 'curadoria'; href: string; label: string }> = [
    { key: 'acervo', href: '/', label: 'Acervo' },
    { key: 'curadoria', href: '/curadoria', label: 'Curadoria' },
  ];

  return (
    <nav aria-label="Navegação principal" className="mb-4 flex items-center gap-6">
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
  );
}
