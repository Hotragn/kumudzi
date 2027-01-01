/** Starting a fund in three short screens: the fund, the people who confirm, and a last look. */
import { Society, TESTNET, newNamesKey, parseAmount, practiceDollar } from '@kumudzi/sdk';
import { useEffect, useState, type ReactNode } from 'react';
import { DAY, NO_DRAFT, addHelper, createAccount, ownAccount, rememberFund, rememberKey, saveDraft, useDevice } from '../device.ts';
import { linkTo } from '../links.ts';
import { useEnter } from '../parts/Enter.tsx';
import { Action, Choice, Field, NAME, Share, Tick } from '../parts/ui.tsx';
import { first, list, span } from '../words.ts';

const GIFTS = ['5', '10', '25', '50'].map((value) => ({ value, label: `$${value}` }));
const APPROVALS = 2;
const OBJECTIONS = 2;
/** Besides you. One more than has to confirm, so that a fund can go on when a request is about one of them. */
const HELPERS = APPROVALS;
/** Seconds to object in a fund that is only being tested. */
const TEST_WINDOW = 60;

const STEPS = ['', 'who', 'check'] as const;
export type Step = (typeof STEPS)[number];
export const stepOf = (part = ''): Step => STEPS.find((step) => step === part) ?? '';
const go = (step: Step) => (location.hash = `#/new/${step}`);

export function NewPage({ step, helper }: { step: Step; helper?: { address: string; name: string } }) {
  const device = useDevice();
  const mine = ownAccount(device);
  const { draft } = device;

  // A helper's answer opens here, and the second screen shows it.
  useEffect(() => {
    if (!helper) return;
    // A name this device already knows is not replaced by the one in the link.
    if (helper.address !== mine?.signer.address) addHelper({ ...helper, name: device.names[helper.address] ?? helper.name });
    location.replace('#/new/who');
  }, [helper?.address]);

  if (step === 'check' && draft.name.trim() && draft.helpers.length >= HELPERS) return <Check />;
  if (step === 'who') return <Who />;
  return <What />;
}

function Screen({ step, title, lead, children, foot, busy }: { step: Step; title: string; lead: ReactNode; children: ReactNode; foot: ReactNode; /** There is more to read or do before this. */ busy?: boolean }) {
  return (
    <div className="page start">
      <p className="note steps">
        Step {STEPS.indexOf(step) + 1} of 3 {step && <a href={step === 'check' ? '#/new/who' : '#/new'}>Back</a>}
      </p>
      <h1>{title}</h1>
      <p className="lead">{lead}</p>
      <form>
        {children}
        <div className={busy ? undefined : 'dock'}>{foot}</div>
      </form>
    </div>
  );
}

function What() {
  const { name, gift } = useDevice().draft;
  return (
    <Screen
      step=""
      title="Start a fund"
      lead="For your family, your church, your street, or friends from home. This is a test version, so the money in it is play money."
      foot={
        <Action submit act={async () => go('who')} doing="One moment">
          Continue
        </Action>
      }
    >
      <Field label="What is it called?" placeholder="Acacia Road" hint="Anybody can see this name, so leave out what should stay private." value={name} onChange={(event) => saveDraft({ name: event.target.value })} {...NAME} problem="Give the fund a name." />
      <Choice label="When someone dies, each family gives" value={gift} onChange={(value) => saveDraft({ gift: value })} options={GIFTS} />
      <p className="note">With 20 families, a grieving family would receive ${(Number(gift) * 20).toLocaleString('en')}.</p>
    </Screen>
  );
}

function Who() {
  const device = useDevice();
  const { name, you, helpers } = device.draft;
  const mine = ownAccount(device);
  const [short, setShort] = useState(false);
  const { make, note } = useEnter(() => {});
  const missing = HELPERS - helpers.length;
  const fund = name.trim() || 'our fund';

  async function next() {
    // First, because a phone only asks for a passkey right after a press.
    if (!mine) await make(you);
    if (missing > 0) return setShort(true);
    go('check');
  }

  async function standIn() {
    setShort(false);
    // With a fixed space, so that the number belongs to the first name.
    const [one, two] = ['Stand-in\u00a01', 'Stand-in\u00a02'] as const;
    const name = helpers.some((person) => person.name === one) ? two : one;
    const account = await createAccount(name, true);
    addHelper({ name, address: account.signer.address });
  }

  return (
    <Screen
      step="who"
      busy={missing > 0}
      title="Who confirms a death?"
      lead="You and two people everybody trusts. Two of you have to agree before any money moves, and no one of you can take it alone."
      foot={
        <>
          {short && missing > 0 && (
            <p className="problem" role="alert">
              You still need {missing === 1 ? 'one more person' : 'two people'} who can confirm. Send the link, or add a stand-in to test it.
            </p>
          )}
          <Action submit kind={missing > 0 ? 'soft' : 'main'} act={next} doing="Getting you ready">
            Continue
          </Action>
        </>
      }
    >
      {mine ? (
        <p className="helper">
          <Tick /> {mine.name} (you)
        </p>
      ) : (
        <Field label="Your name" value={you} onChange={(event) => saveDraft({ you: event.target.value })} {...NAME} autoComplete="name" problem="Enter your name." />
      )}
      {helpers.map((person) => (
        <p className="helper" key={person.address}>
          <Tick /> {person.name}
          <button type="button" className="plain" onClick={() => saveDraft({ helpers: helpers.filter((other) => other !== person) })}>
            Remove
          </button>
        </p>
      ))}
      {missing > 0 && (
        <div className="invite">
          <p>
            <b>{missing === 2 ? 'Invite two people.' : 'Invite one more person.'}</b> Send them this link. They say yes and send you a link back. Open it here, and their name appears here.
          </p>
          <Share key={missing} link={linkTo('help', fund, first(you.trim() || mine?.name || 'Somebody'))} text={`Will you help confirm deaths for ${fund}?`}>
            Send the link
          </Share>
          <Action kind="plain" doing="Adding a stand-in" act={standIn}>
            Just testing? Add a stand-in
          </Action>
        </div>
      )}
      {!mine && note}
    </Screen>
  );
}

function Check() {
  const device = useDevice();
  const { name, gift, helpers, waiting, window, notice } = device.draft;
  const mine = ownAccount(device);

  async function start() {
    if (!mine) return go('who');
    const rules = {
      name: name.trim(),
      token: practiceDollar(TESTNET).contractId(TESTNET.passphrase),
      stamp: parseAmount(gift),
      waiting: BigInt(waiting),
      window: BigInt(window),
      notice: BigInt(notice),
      approvals: APPROVALS,
      objections: OBJECTIONS,
    };
    const { value } = await Society.found(TESTNET, mine.signer, rules, [mine.signer.address, ...helpers.map(({ address }) => address)]);
    rememberFund(value.id, rules.name);
    rememberKey(value.id, newNamesKey());
    // The way back leads to the start page and not to a finished form.
    location.replace(`#/f/${value.id}`);
    saveDraft(NO_DRAFT);
  }

  const facts = [
    ['When someone dies', `Each family gives $${gift}`],
    ['Who confirms', `${list(['You', ...helpers.map((person) => person.name)])}. Two have to agree. If one of you can no longer do it, the other two choose somebody new.`],
    ['Then', `Everyone has ${span(window)} to say if something is wrong. Two objections stop the payment, or one member in ten in a big fund. The family it is about can stop it alone.`],
    ['New people', waiting ? `Covered after ${span(waiting)}` : 'Covered at once'],
    ['Leaving', `What you have not used is yours. It comes back ${span(notice)} after you ask, so nobody can rush to take money out when somebody has died.`],
  ];
  return (
    <Screen
      step="check"
      busy
      title={name.trim()}
      lead="Agree on this first. Once it starts, nobody can change these rules, not even you."
      foot={
        <Action act={start} doing="Starting the fund">
          Start the fund
        </Action>
      }
    >
      <dl className="facts">
        {facts.map(([what, value]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Change the waiting times</summary>
        <Choice
          label="New people are covered after"
          value={waiting}
          onChange={(value) => saveDraft({ waiting: value })}
          options={[
            { value: 0, label: 'At once' },
            { value: 30 * DAY, label: '30 days' },
            { value: 90 * DAY, label: '90 days' },
          ]}
        />
        <p className="note">A waiting time keeps people from joining only when somebody is already dying.</p>
        <Choice
          label="Time to say that something is wrong"
          value={window}
          // Money may only come back after two such times, so that nobody gets out before a request is settled.
          onChange={(value) => saveDraft({ window: value, notice: value === TEST_WINDOW ? 2 * TEST_WINDOW : NO_DRAFT.notice })}
          options={[
            { value: TEST_WINDOW, label: '1 minute' },
            { value: DAY, label: '1 day' },
            { value: 2 * DAY, label: '2 days' },
          ]}
        />
        <p className="note">Choose one minute only to test it.</p>
        {window !== TEST_WINDOW && (
          <Choice
            label="Money you ask back returns after"
            value={notice}
            onChange={(value) => saveDraft({ notice: value })}
            options={[14, 30, 60].map((days) => ({ value: days * DAY, label: `${days} days` }))}
          />
        )}
      </details>
    </Screen>
  );
}
