import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  /** Shown once the person has left the field in a state that cannot be used. */
  problem?: string;
}

export function Field({ label, hint, problem, ...input }: Props) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {problem && <p className="problem">{problem}</p>}
    </div>
  );
}

export const ADDRESS = {
  pattern: '[GC][A-Z2-7]{55}',
  spellCheck: false,
  autoComplete: 'off',
  required: true,
  problem: 'Enter a Stellar address. It has 56 characters and starts with G or C.',
} as const;
