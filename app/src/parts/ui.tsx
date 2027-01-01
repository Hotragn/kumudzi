/** The few controls every screen is made of. */
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { messageOf } from '../words.ts';

/** How many things in the sheet are being sent. The sheet stays open until their outcome is known. */
const SendingContext = createContext<RefObject<number> | null>(null);

interface ActionProps {
  children: ReactNode;
  /** What the button says while it works. */
  doing: string;
  act(): Promise<unknown>;
  kind?: 'main' | 'soft' | 'plain';
  disabled?: boolean;
  /** Checks this form first, or the one it is in, and only acts if every field is right. */
  submit?: boolean | string;
}

/** A button that does one thing, shows that it is working, and says if it failed. */
export function Action({ children, doing, act, kind = 'main', disabled, submit }: ActionProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const running = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const sending = useContext(SendingContext);

  async function press(event: MouseEvent) {
    // Enter in a field presses this button too. Nothing here is ever sent as a page.
    event.preventDefault();
    // A second tap can arrive before the button is drawn as busy.
    if (running.current) return;
    setError(undefined);
    const form = submit ? button.current!.form! : undefined;
    if (form && !form.checkValidity()) {
      // Our own words appear under each field, so the browser's bubble would only cover them.
      form.dataset.checked = '';
      const wrong = form.querySelector<HTMLElement>('input:invalid, select:invalid');
      wrong?.focus();
      // The words under the field have to be in view too, above the button that stays in place.
      wrong?.closest('.field')?.scrollIntoView({ block: 'center' });
      return;
    }
    running.current = true;
    if (sending) sending.current++;
    setBusy(true);
    try {
      await act();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      running.current = false;
      if (sending) sending.current--;
      setBusy(false);
    }
  }

  return (
    <div className="action">
      <button ref={button} type={submit ? 'submit' : 'button'} className={kind} onClick={press} disabled={disabled} form={typeof submit === 'string' ? submit : undefined} aria-busy={busy}>
        {busy ? (
          <>
            <span className="spinner" aria-hidden="true" />
            {doing}
          </>
        ) : (
          children
        )}
      </button>
      <p className="problem" role="alert">
        {error}
      </p>
      {busy && <Slow />}
    </div>
  );
}

const SLOW_MS = 12_000;

/** Says that it is still working when an answer takes unusually long. */
function Slow() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="note" role="status">
      {slow && 'The network is slow at the moment. Still trying.'}
    </p>
  );
}

interface SheetProps {
  title: ReactNode;
  children: ReactNode;
  /** What to press. It stays in view while the rest scrolls. */
  foot?: ReactNode;
  onClose(): void;
}

const isSheet = () => (history.state as { sheet?: boolean } | null)?.sheet === true;

/** Slides up on a phone and opens in the middle of a larger screen. The phone's back button closes it. */
export function Sheet({ title, children, foot, onClose }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sending = useRef(0);
  const pressedOutside = useRef(false);
  /** When the sheet last became another one. The second tap of a double tap is not meant for that one. */
  const turned = useRef(0);
  const leave = useRef(onClose);
  leave.current = onClose;
  const id = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    if (!isSheet()) history.pushState({ sheet: true }, '');
    const back = () => {
      if (sending.current) history.pushState({ sheet: true }, '');
      else leave.current();
    };
    addEventListener('popstate', back);
    return () => {
      removeEventListener('popstate', back);
      // Closing it, and not only removing it, gives the focus back to the button that opened it.
      element.close();
      // Another sheet may take over at once. If none did, the extra step in the history goes away.
      setTimeout(() => {
        if (document.querySelector('dialog[open]')) return;
        if (isSheet()) history.back();
        // The button that opened it may be gone. The next step is the best place to go on from.
        if (document.activeElement === document.body) document.querySelector<HTMLElement>('.bar [tabindex]')?.focus({ preventScroll: true });
      });
    };
  }, []);

  // One sheet can turn into the next, such as an attempt into its result. That one is read from the top.
  const words = typeof title === 'string' ? title : '';
  useEffect(() => {
    turned.current = Date.now();
    dialog.current!.scrollTop = 0;
    dialog.current!.querySelector('h1')!.focus();
  }, [words]);

  // Safari does not know closedby="any", so a tap outside is measured here.
  const outside = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
    const { left, right, top, bottom } = dialog.current!.getBoundingClientRect();
    return x < left || x > right || y < top || y > bottom;
  };
  const close = () => !sending.current && onClose();

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        if (event.target !== dialog.current) return;
        event.preventDefault();
        close();
      }}
      onClose={(event) => {
        // Browsers let a second press of Escape through.
        if (event.target !== dialog.current || dialog.current.open) return;
        if (sending.current) dialog.current.showModal();
        else onClose();
      }}
      onPointerDown={(event) => (pressedOutside.current = outside(event) && Date.now() - turned.current > 500)}
      onPointerUp={(event) => pressedOutside.current && outside(event) && close()}
    >
      <header>
        <h1 id={id} tabIndex={-1} autoFocus>
          {title}
        </h1>
        <button type="button" className="close" aria-label="Close" onClick={close}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m3 3 10 10M13 3 3 13" />
          </svg>
        </button>
      </header>
      <SendingContext value={sending}>
        <div className="body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </SendingContext>
    </dialog>
  );
}

export const Done = ({ onClose, children = 'Done' }: { onClose(): void; children?: string }) => (
  <button type="button" className="main" onClick={onClose}>
    {children}
  </button>
);

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  /** Shown once the person has left the field in a state that cannot be used. */
  problem?: string;
}

export function Field({ label, hint, problem, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {problem && <p className="problem">{problem}</p>}
    </div>
  );
}

export const NAME = { required: true, maxLength: 60, pattern: '.*\\S.*', autoComplete: 'off' } as const;

interface ChoiceProps<T> {
  label: string;
  value: T;
  onChange(value: NoInfer<T>): void;
  options: { value: NoInfer<T>; label: ReactNode; note?: ReactNode }[];
}

/** A few answers side by side, of which one is chosen. */
export function Choice<T extends string | number>({ label, value, onChange, options }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
            {option.note && <small>{option.note}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface CopyProps {
  text: string;
  /** What the button says afterwards. */
  after?: string;
  kind?: 'main' | 'soft' | 'plain';
  children: ReactNode;
}

export function Copy({ text, after = 'Copied', kind = 'soft', children }: CopyProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };
  return (
    <Action act={copy} doing="One moment" kind={kind}>
      {copied ? after : children}
    </Action>
  );
}

const AFTER = 'Link copied. Now send it to them';

/** Hands a link to the phone's own share menu, or copies it. */
export function Share({ link, text, children, kind = 'main' }: { link: string; text: string; children: ReactNode; kind?: 'main' | 'soft' }) {
  const [refused, setRefused] = useState(false);
  // Desktop share menus are awkward, so only touch screens get one.
  if (refused || !navigator.share || !matchMedia('(pointer: coarse)').matches) {
    return (
      <Copy text={link} after={AFTER} kind={kind}>
        {children}
      </Copy>
    );
  }
  async function share() {
    try {
      await navigator.share({ text, url: link });
    } catch (error) {
      // Closing the menu is not a failure. Anything else is, and then the link can be copied.
      if ((error as Error).name !== 'AbortError') setRefused(true);
    }
  }
  return (
    <Action act={share} doing="One moment" kind={kind}>
      {children}
    </Action>
  );
}

export const Tick = () => (
  <svg className="tick" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="10" />
    <path d="m5.5 10.5 3 3 6-6.5" />
  </svg>
);

export const Cross = () => (
  <svg className="cross" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="10" />
    <path d="m6.5 6.5 7 7m0-7-7 7" />
  </svg>
);
