import { NEIGHBOURS } from '@kumudzi/sdk';
import { Cloth } from '../cloth.tsx';
import { useDevice } from '../device.ts';
import { Street } from '../parts/Street.tsx';
import { Tick } from '../parts/ui.tsx';
import { first } from '../words.ts';
import { EXAMPLE } from './Try.tsx';

const FAMILIES = [...NEIGHBOURS.map(({ name }) => first(name)), 'You'];
/** Recorded in deployments/thousand.json. */
const THOUSAND = 'CAUML72W7F2INMWT6M4UPIIAEOAOBPHFOUQQI2YRFZPRV2NBTNNEFJD7';

export function HomePage() {
  const { funds, practices } = useDevice();
  // Every practice fund has the same name, so only the last one is listed.
  const opened = Object.keys(funds).reverse();
  const lastPractice = opened.find((id) => practices[id]);
  const yours = opened.filter((id) => id !== THOUSAND && (!practices[id] || id === lastPractice)).slice(0, 4);
  return (
    <div className="home">
      <section className="hero">
        <div className="pitch">
          <div className="row" aria-hidden="true">
            {FAMILIES.map((name, place) => (
              <Cloth key={name} place={place} />
            ))}
          </div>
          <h1>Cover each other’s funerals.</h1>
          <p className="lead">
            Start a fund with your family, church or neighbours. Everyone puts in a little. When someone dies, their family is paid, and no one person holds the money.
          </p>
          <div className="buttons">
            <a className="button main" href="#/try">
              Try a practice fund
            </a>
            <a className="button soft" href="#/new">
              Start a fund
            </a>
          </div>
          <p className="note">This is a test version with play money. No sign-up, and the practice takes two minutes.</p>
          {yours.length > 0 && (
            <nav className="funds" aria-labelledby="yours">
              <h2 id="yours">Your funds</h2>
              <ul>
                {yours.map((id) => (
                  <li key={id}>
                    <a href={`#/f/${id}`}>
                      {funds[id]}
                      {practices[id] && <span className="note"> practice</span>}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        <div className="example" aria-label="An example fund">
          <span className="tag">Example</span>
          <p className="sum">{EXAMPLE.saved}</p>
          <p className="how">
            saved by 8 families. When someone dies, each gives {EXAMPLE.gift}. That makes <b>{EXAMPLE.total}</b>.
          </p>
          <Street families={FAMILIES.map((name, place) => ({ key: name, place, name, amount: EXAMPLE.share }))} />
        </div>
      </section>

      <section className="story">
        <h2>What happens when Ruth’s mother dies</h2>
        <ol>
          <li>
            <div className="scene confirmers">
              <span>
                <Cloth place={1} />
                <b>Daniel</b>
                <Tick />
              </span>
              <span>
                <Cloth place={7} />
                <b>You</b>
                <Tick />
              </span>
            </div>
            <p>
              <b>Two people confirm it.</b> Ruth sends a photo of the certificate. The group chose these people when it started, and one is never enough.
            </p>
          </li>
          <li>
            <div className="scene gifts" aria-hidden="true">
              {FAMILIES.map((name, place) => (
                <span key={name}>
                  <Cloth place={place} />
                  <i className="coin">{EXAMPLE.gift}</i>
                </span>
              ))}
            </div>
            <p>
              <b>Every family gives {EXAMPLE.gift}.</b> It comes out of what they already put in, so nobody has to go from door to door for it.
            </p>
          </li>
          <li>
            <dl className="scene split paid">
              <div>
                <dt>Funeral home</dt>
                <dd>
                  {EXAMPLE.fee} <Tick />
                </dd>
              </div>
              <div>
                <dt>Ruth</dt>
                <dd>
                  {EXAMPLE.left} <Tick />
                </dd>
              </div>
            </dl>
            <p>
              <b>The money goes straight to them.</b> It can only go to the two accounts everybody saw in the request.
            </p>
          </li>
        </ol>
      </section>

      <section className="why">
        <h2>People already do this by hand</h2>
        <p>
          They are often called burial societies. In Dunoon, Cape Town, about 1,000 people from Malawi each give 50 rand when one of them dies.{' '}
          <a href="https://groundup.org.za/article/funeral-collectives-help-malawians-repatriate-dead">Who has paid is tracked in a PDF sent over WhatsApp.</a>
        </p>
        <p>
          The weak spot is the person who keeps the money. In Saint Vincent, a society of more than 1,700 members lost over 82,000 East Caribbean dollars, and{' '}
          <a href="https://www.iwnsvg.com/2017/08/09/retirees-account-shows-impact-of-burial-society-heads-crime-video/">its president went to prison for theft.</a> Kumudzi has nobody in that chair.
        </p>
      </section>

      <section className="why">
        <h2>It works for a street, and for a thousand people</h2>
        <p>
          We ran <a href={`#/f/${THOUSAND}`}>a test fund with 1,000 members</a>. When somebody dies there, all 1,000 give in one payment, and the network charges exactly as much for it as in a fund of 20.
        </p>
        <p>
          Families do not have to live in one place. A relative in another country can open a link and pay for a family in pounds. It arrives in the fund as dollars in the same step, and the relative needs no account.
        </p>
      </section>

      <section className="questions">
        <h2>Fair questions</h2>
        <details>
          <summary>Who is covered?</summary>
          <p>You, and the people in your family you name when you put money in, up to 12 in all. If one of them dies, your family is paid. In a real fund, new people are covered after a waiting time.</p>
        </details>
        <details>
          <summary>If nobody holds the money, where is it?</summary>
          <p>
            In the fund’s own account on Stellar, a public payment network. The fund can do only a few things: take money in, give your unused money back to you, and pay for a confirmed funeral. Whoever starts the fund cannot change that later.
          </p>
        </details>
        <details>
          <summary>What if I want to leave?</summary>
          <p>Ask for what is left of your money on any day. Nobody has to agree. In a real fund it comes back after about 30 days, and until then you still give and are still covered. So nobody can rush to take money out when they hear that somebody has died.</p>
        </details>
        <details>
          <summary>What if two people lie together?</summary>
          <p>
            The people who confirm could do that. So everybody in the fund sees each request, and has time to say that something is wrong before any money moves. Enough objections close it. And if they say that you have died, you can stop it alone. What is left is two people lying about somebody who cannot answer, so choose people you would trust with your house keys.
          </p>
        </details>
        <details>
          <summary>Who can see our names?</summary>
          <p>Only people with your fund’s invitation. Names and birth dates are locked with a key that is inside that link. Anybody else sees the fund’s name, the amounts and dates, and account codes in place of names.</p>
        </details>
        <details>
          <summary>Is this real money?</summary>
          <p>Not yet. This is a test version with play money. The payments are real transactions on Stellar’s test network, and you can look each one up.</p>
        </details>
        <details>
          <summary>How would cash get in and out?</summary>
          <p>We have not built that step. A real group would need a local partner, such as a mobile money or cash service, that turns cash into digital dollars and back.</p>
        </details>
        <details>
          <summary>What if I lose my phone?</summary>
          <p>
            You open your account with your fingerprint, your face or your screen lock. If your phone keeps passkeys in your Google or Apple account, sign in on the new phone, open the fund’s invitation, and choose “I already have an account”. On a device without passkeys, the key stays in the browser and is lost with it.
          </p>
        </details>
      </section>

      <footer>
        <p>
          <i>Kumudzi</i> comes from Chichewa, “Ayenera akagone kumudzi”: he has to go and rest at home.
        </p>
        <p>
          Made by Hotragn as an entry for Stellar Hacks: Full Orbit. <a href="https://github.com/Hotragn/kumudzi">See how it is built</a>
        </p>
      </footer>
    </div>
  );
}
