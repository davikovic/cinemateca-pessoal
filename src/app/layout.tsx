import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cinemateca Pessoal',
  description: 'Acervo pessoal de cinema.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
