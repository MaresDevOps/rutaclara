import type { ReactNode } from 'react';

export const COLORES_UNIDAD = ['#1f6feb', '#db2777', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626'];

export function colorUnidad(i: number): string {
  return COLORES_UNIDAD[i % COLORES_UNIDAD.length];
}

export function Tarjeta({
  titulo,
  icono,
  acciones,
  children,
  className = '',
}: {
  titulo?: ReactNode;
  icono?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {titulo && (
        <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900">
            {icono && <span className="text-base">{icono}</span>}
            {titulo}
          </h2>
          {acciones && <div className="min-w-0">{acciones}</div>}
        </header>
      )}
      <div className="min-w-0 p-4">{children}</div>
    </section>
  );
}

type Tono = 'verde' | 'rojo' | 'ambar' | 'azul' | 'gris' | 'morado';

const TONOS: Record<Tono, string> = {
  verde: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  rojo: 'bg-rose-50 text-rose-700 ring-rose-200',
  ambar: 'bg-amber-50 text-amber-800 ring-amber-200',
  azul: 'bg-marca-50 text-marca-700 ring-marca-100',
  gris: 'bg-slate-100 text-slate-600 ring-slate-200',
  morado: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export function Insignia({ tono = 'gris', children }: { tono?: Tono; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONOS[tono]}`}>
      {children}
    </span>
  );
}

export function Boton({
  children,
  onClick,
  variante = 'primario',
  disabled,
  type = 'button',
  className = '',
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variante?: 'primario' | 'secundario' | 'ia' | 'fantasma';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  title?: string;
}) {
  const estilos = {
    primario: 'bg-marca-600 text-white hover:bg-marca-700 shadow-sm',
    secundario: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50',
    ia: 'bg-gradient-to-r from-violet-600 to-marca-600 text-white hover:opacity-90 shadow-sm',
    fantasma: 'text-slate-600 hover:bg-slate-100',
  }[variante];
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${estilos} ${className}`}
    >
      {children}
    </button>
  );
}

export function Campo({
  etiqueta,
  ayuda,
  children,
}: {
  etiqueta: string;
  ayuda?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{etiqueta}</span>
      <div className="mt-1">{children}</div>
      {ayuda && <span className="mt-0.5 block text-[11px] text-slate-400">{ayuda}</span>}
    </label>
  );
}

export const claseInput =
  'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-sm focus:border-marca-500 focus:ring-2 focus:ring-marca-100 focus:outline-none';

export function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}

export function pesos(n: number): string {
  return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
}
