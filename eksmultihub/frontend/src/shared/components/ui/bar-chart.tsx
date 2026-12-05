'use client';

export function BarChart({ data, format }: { data: { label: string; value: number }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-3 h-44 pt-6" role="img" aria-label="Bar chart">
      {data.map((d) => (
        <div key={d.label} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
          <span className="text-[11px] text-ink-muted mb-1 truncate max-w-full">{d.value ? (format ? format(d.value) : d.value) : ''}</span>
          <div className="w-full bg-primary/80 hover:bg-primary transition-colors" style={{ height: `${Math.max((d.value / max) * 100, d.value ? 4 : 1)}%`, minHeight: 2 }} title={`${d.label}: ${format ? format(d.value) : d.value}`} />
          <span className="text-xs text-ink-muted mt-2">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
