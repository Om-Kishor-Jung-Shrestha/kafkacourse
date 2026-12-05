'use client';

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-6 border-b border-border overflow-x-auto no-scrollbar" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`py-3 text-sm font-bold whitespace-nowrap border-b-2 -mb-px transition-colors ${value === t.id ? 'border-ink text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
        >
          {t.label}{t.count !== undefined && <span className="ml-1.5 text-xs font-normal text-ink-muted">({t.count})</span>}
        </button>
      ))}
    </div>
  );
}
