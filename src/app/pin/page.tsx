'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export default function PinPage() {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = pin.trim();
    if (!trimmed) {
      setError('Informe o PIN de acesso.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trimmed }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok) {
        if (response.status === 429) {
          setError(payload?.error || 'Muitas tentativas. Aguarde alguns instantes.');
        } else {
          setError(payload?.error || 'PIN incorreto.');
        }
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setError('Não foi possível validar o PIN agora. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#141416] text-[#F2EDE4] flex flex-col justify-center px-6 py-12">
      <div className="mx-auto w-full max-w-sm border border-[#2E2E34] bg-[#1E1E21] p-8 md:p-10 rounded-[2px]">
        <header className="border-b border-[#2E2E34] pb-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#A8A298]">
            Acervo privado
          </p>
          <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight text-[#F2EDE4]">
            Cinemateca Pessoal
          </h1>
        </header>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div>
            <label
              htmlFor="pin-input"
              className="block text-xs uppercase tracking-[0.14em] text-[#A8A298]"
            >
              PIN de acesso
            </label>
            <input
              id="pin-input"
              name="pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              autoFocus
              value={pin}
              onChange={(event) => {
                setPin(event.target.value);
                if (error) setError(null);
              }}
              placeholder="••••"
              disabled={submitting}
              className="mt-2 w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-3 text-base tracking-[0.25em] text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none disabled:opacity-60"
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="border-l-2 border-[#7E2A38] pl-3 text-xs leading-relaxed text-[#F2EDE4]"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-3 text-xs font-medium uppercase tracking-[0.16em] text-[#F2EDE4] transition-colors hover:border-[#943444] hover:bg-[#943444] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#F2EDE4] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Verificando...' : 'Entrar'}
          </button>
        </form>
      </div>
    </main>
  );
}
