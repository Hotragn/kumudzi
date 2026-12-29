import { Society, TESTNET, fund, keySigner, parseAmount } from '@kumudzi/sdk';
import { Asset, Keypair } from '@stellar/stellar-sdk';
import { useState, type FormEvent, type ReactNode } from 'react';
import { createKey, identitiesFor, useDevice, type Identity } from '../device.ts';
import { connectVarial } from '../varial.ts';
import { DeskProvider, useDesk } from '../parts/Desk.tsx';
import { ADDRESS, Field } from '../parts/Field.tsx';
import { short } from '../words.ts';

/** Circle's testnet dollar. */
const USDC = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');
const CURRENCIES = { XLM: Asset.native(), USDC };
const DAY = 86_400;
const WAITS = [
  ['None, for a quick test', 0],
  ['30 days', 30 * DAY],
  ['90 days', 90 * DAY],
  ['180 days', 180 * DAY],
] as const;
const WINDOWS = [
  ['1 minute, for a quick test', 60],
  ['12 hours', DAY / 2],
  ['24 hours', DAY],
  ['48 hours', 2 * DAY],
] as const;

export function FoundPage() {
  return (
    <DeskProvider refresh={async () => {}}>
      <FoundForm />
    </DeskProvider>
  );
}

function FoundForm() {
  const device = useDevice();
  const { busy, run } = useDesk();
  const [wallet, setWallet] = useState<Identity>();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('3.00');
  const [currency, setCurrency] = useState<keyof typeof CURRENCIES>('XLM');
  const [waiting, setWaiting] = useState<number>(90 * DAY);
  const [window, setWindow] = useState<number>(DAY);
  const [officers, setOfficers] = useState(['', '', '']);
  const [objections, setObjections] = useState(3);
  const founder = wallet ?? identitiesFor('', device)[0];
  const entered = officers.filter(Boolean);
  const repeated = new Set(entered).size !== entered.length;

  async function submit(event: FormEvent) {
    event.preventDefault();
    await run('Founding the society', 'Your society is open', async () => {
      let signer = founder?.signer;
      if (!signer) {
        // The founder needs an account to send the transaction. It has no power afterwards.
        const key = Keypair.random();
        await fund(TESTNET, key.publicKey());
        signer = keySigner(key);
      }
      const rules = {
        name: name.trim(),
        token: CURRENCIES[currency].contractId(TESTNET.passphrase),
        stamp: parseAmount(price),
        waiting: BigInt(waiting),
        window: BigInt(window),
        approvals: 2,
        objections,
      };
      const founded = await Society.found(TESTNET, signer, rules, officers);
      location.hash = `#/s/${founded.value.id}`;
      return founded;
    });
  }

  return (
    <div className="page found">
      <h1>Start a society</h1>
      <p className="lead">
        Agree these rules with your members first. They are written into the society and nobody can change them later,
        including you.
      </p>
      <form onSubmit={submit}>
        <fieldset>
          <legend>The society</legend>
          <Field label="Name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={60} pattern=".*\S.*" problem="Give the society a name." />
          <div className="pair">
            <Field
              label="Each member gives, per funeral"
              hint="This is the price of one stamp"
              inputMode="decimal"
              pattern="(?=.*[1-9])[0-9]+(\.[0-9]{1,7})?"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              required
              problem="Enter an amount above zero, such as 3.00."
            />
            <Choice label="Currency" value={currency} onChange={(value) => setCurrency(value as keyof typeof CURRENCIES)}>
              <option value="XLM">Testnet lumens, free to try</option>
              <option value="USDC">USDC, Circle's testnet dollar</option>
            </Choice>
          </div>
          <div className="pair">
            <Choice label="Waiting period for new people" value={waiting} onChange={(value) => setWaiting(Number(value))}>
              {WAITS.map(([label, seconds]) => (
                <option key={label} value={seconds}>
                  {label}
                </option>
              ))}
            </Choice>
            <Choice label="Time for members to object" value={window} onChange={(value) => setWindow(Number(value))}>
              {WINDOWS.map(([label, seconds]) => (
                <option key={label} value={seconds}>
                  {label}
                </option>
              ))}
            </Choice>
          </div>
          <Field
            label="Objections that stop a claim"
            type="number"
            min={1}
            max={50}
            value={objections}
            onChange={(event) => setObjections(event.target.valueAsNumber || 0)}
            required
            problem="Choose between 1 and 50."
          />
        </fieldset>

        <fieldset>
          <legend>The officers</legend>
          <p>Two of them must approve every claim. An officer cannot approve a claim that pays them.</p>
          {officers.map((officer, i) => (
            <div className="officer" key={i}>
              <Field
                label={`Officer ${i + 1}`}
                hint={officer && device.names[officer] !== `Officer ${i + 1}` ? device.names[officer] : undefined}
                value={officer}
                onChange={(event) => setOfficers(officers.with(i, event.target.value.trim()))}
                {...ADDRESS}
              />
              {!officer && (
                <button
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() =>
                    run('Creating a test account', `Officer ${i + 1} has a test account on this device`, async () => {
                      const address = createKey(`Officer ${i + 1}`);
                      setOfficers((all) => all.with(i, address));
                      await fund(TESTNET, address);
                    })
                  }
                >
                  Use a test account here
                </button>
              )}
            </div>
          ))}
          {officers.length < 9 && (
            <button type="button" className="quiet" onClick={() => setOfficers([...officers, ''])}>
              Add another officer
            </button>
          )}
          {repeated && <p className="problem shown">Each officer needs their own account.</p>}
        </fieldset>

        <div className="buttons">
          <button disabled={busy || repeated}>Start the society</button>
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={() => run('Asking Varial', 'Varial is connected', async () => setWallet(await connectVarial()))}
          >
            {wallet ? `Signing with ${short(wallet.signer.address)}` : 'Sign with Varial'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ChoiceProps {
  label: string;
  value: string | number;
  onChange(value: string): void;
  children: ReactNode;
}

function Choice({ label, value, onChange, children }: ChoiceProps) {
  return (
    <label className="field choice">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}
