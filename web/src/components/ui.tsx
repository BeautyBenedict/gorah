import type { ReactNode } from 'react';

type SealedProps = {
  /** The real figure. Leave it out where the viewer must never receive it (the lender screen). */
  value?: string;
  sealed: boolean;
  /** Width of the bar in characters when there is no value to measure. */
  width?: number;
};

/** A figure that can be covered by an ink bar. With no value, only the bar is rendered. */
export function Sealed({ value, sealed, width = 7 }: SealedProps) {
  if (value === undefined) {
    return (
      <span className="sealed is-covered" style={{ width: `${width}ch` }} role="img" aria-label="Hidden amount">
        <span className="sealed-bar" />
      </span>
    );
  }
  return (
    <span className={sealed ? 'sealed is-covered' : 'sealed'} aria-label={sealed ? 'Hidden amount' : undefined}>
      <span className="sealed-value" aria-hidden={sealed}>
        {value}
      </span>
      <span className="sealed-bar" aria-hidden="true" />
    </span>
  );
}

export function Stamp({ approved, children }: { approved: boolean; children?: ReactNode }) {
  return (
    <div
      className={approved ? 'stamp is-approved' : 'stamp is-declined'}
      role="img"
      aria-label={approved ? 'Approved' : 'Not approved'}
    >
      <span className="stamp-word">{approved ? 'Approved' : 'Not approved'}</span>
      {children ? <span className="stamp-line">{children}</span> : null}
    </div>
  );
}

export function Sheet({
  title,
  aside,
  children,
  className,
}: {
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `sheet ${className}` : 'sheet'}>
      {title || aside ? (
        <header className="sheet-head">
          {title ? <h2>{title}</h2> : <span />}
          {aside}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'is-on' : ''}
          onClick={() => {
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}
