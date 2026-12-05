'use client';
import { useRef, useState } from 'react';
import { Icon } from '@/shared/components/ui';
/**
 * Ordered, repeatable text items with add / inline-edit / remove / move up-down / drag-and-drop reorder.
 * No arbitrary item limit — only the server-side safety bound. Empty rows are dropped when the course is saved.
 */
export function DynamicList({ label, hint, items, onChange, placeholder, addLabel = 'Add item', maxLength = 500, error }: {
  label: string; hint?: string; items: string[]; onChange: (items: string[]) => void; placeholder?: string; addLabel?: string; maxLength?: number; error?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const set = (i: number, v: string) => onChange(items.map((x, j) => (j === i ? v : x)));
  const remove = (i: number) => onChange(items.filter((_, j) => j !== i));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const add = (focus = true) => {
    onChange([...items, '']);
    if (focus) setTimeout(() => refs.current[items.length]?.focus(), 0);
  };
  const drop = (to: number) => {
    if (dragFrom === null || dragFrom === to) return;
    const next = [...items];
    const [m] = next.splice(dragFrom, 1);
    next.splice(to, 0, m);
    onChange(next);
    setDragFrom(null); setDragOver(null);
  };

  return (
    <fieldset>
      <legend className="label">{label}</legend>
      {hint && <p className="text-xs text-ink-muted -mt-1 mb-2">{hint}</p>}
      <ul className="space-y-2">
        {items.map((value, i) => (
          <li
            key={i}
            draggable
            onDragStart={() => setDragFrom(i)}
            onDragOver={(e) => { e.preventDefault(); setDragOver(i); }}
            onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
            onDrop={() => drop(i)}
            className={`flex items-center gap-2 ${dragOver === i && dragFrom !== null ? 'border-t-2 border-primary' : ''}`}
          >
            <span className="cursor-grab text-ink-muted select-none px-1" title="Drag to reorder" aria-hidden="true"><Icon name="menuDots" size={16} /></span>
            <span className="text-xs text-ink-muted w-5 text-right shrink-0">{i + 1}.</span>
            <input
              ref={(el) => { refs.current[i] = el; }}
              value={value}
              maxLength={maxLength}
              onChange={(e) => set(i, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (value.trim()) add(); } if (e.key === 'Backspace' && !value && items.length > 0) { e.preventDefault(); remove(i); } }}
              placeholder={placeholder}
              aria-label={`${label} ${i + 1}`}
              className="input py-2"
            />
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="p-1.5 hover:bg-surface disabled:opacity-30"><Icon name="up" size={15} /></button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down" className="p-1.5 hover:bg-surface disabled:opacity-30"><Icon name="down" size={15} /></button>
            <button type="button" onClick={() => remove(i)} aria-label="Remove" className="p-1.5 hover:bg-surface text-error"><Icon name="trash" size={15} /></button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-xs text-error mt-1.5">{error}</p>}
      <button type="button" onClick={() => add()} className="mt-3 text-primary font-bold text-sm hover:underline inline-flex items-center gap-1.5"><Icon name="plus" size={15} />{addLabel}</button>
    </fieldset>
  );
}
