export function Marca({ organizacao }: { organizacao?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 28 28" fill="none" className="shrink-0 text-acao">
        <path d="M2 14C5 8 9 5 14 5s9 3 12 9c-3 6-7 9-12 9S5 20 2 14Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
        <circle cx="14" cy="14" r="4" fill="currentColor" />
      </svg>
      <span className="min-w-0">
        <span className="block text-base leading-tight font-semibold">Observador</span>
        {organizacao && <span className="block truncate text-[13px] text-suave">{organizacao}</span>}
      </span>
    </span>
  );
}
