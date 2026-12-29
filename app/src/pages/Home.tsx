import { TESTNET, openPractice, type Note } from '@kumudzi/sdk';
import { useState } from 'react';
import { rememberPractice, useDevice } from '../device.ts';
import { Stamp } from '../parts/Stamp.tsx';
import { messageOf } from '../useSociety.ts';

export function HomePage() {
  const { practices } = useDevice();
  const [notes, setNotes] = useState<Note[]>([]);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  const last = Object.keys(practices).at(-1);

  async function start() {
    setOpening(true);
    setError(undefined);
    setNotes([]);
    try {
      const practice = await openPractice(TESTNET, (note) => setNotes((all) => [...all, note]));
      rememberPractice(practice);
      location.hash = `#/s/${practice.society}`;
    } catch (cause) {
      setError(messageOf(cause));
      setOpening(false);
    }
  }

  return (
    <div className="home">
      <section className="hero">
        <div>
          <h1>When someone dies, nobody has to go round collecting money.</h1>
          <p className="lead">
            Kumudzi runs a burial society without a treasurer. Members prepay a few funerals in stamps. When a death is
            confirmed, one stamp is used in every book, and the money goes straight to the funeral director and the
            family.
          </p>
          <div className="buttons">
            <button onClick={start} disabled={opening}>
              {opening ? 'Opening the practice society' : 'Try a practice society'}
            </button>
            {last && !opening && (
              <a className="button secondary" href={`#/s/${last}`}>
                Return to your last one
              </a>
            )}
          </div>
          <div className="progress" role="status">
            {opening && (
              <>
                <p>Real accounts on the Stellar testnet, with practice money. About 30 seconds.</p>
                <ul>
                  {notes.map(({ text }) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </>
            )}
            {error && <p className="problem shown">{error}</p>}
            {!opening && !error && <p>No wallet and no sign-up. It takes about three minutes.</p>}
          </div>
        </div>
        <div className="sheet" aria-hidden="true">
          <Stamp value="3.00" postmark="Funeral 1" tilt={-14} />
          <Stamp value="3.00" postmark="Funeral 2" tilt={9} />
          <Stamp value="3.00" />
          <Stamp value="3.00" />
          <Stamp value="3.00" />
          <Stamp value="3.00" />
        </div>
      </section>

      <section className="story">
        <h2>Neighbours already do this. The money is the weak part.</h2>
        <div className="cases">
          <article>
            <h3>Dunoon, Cape Town</h3>
            <p>
              About 1,000 members of a Malawian funeral association give R50 each time one of them dies, for a
              local burial or to send the body home. Who has paid is tracked in a PDF sent over WhatsApp. In one year the association stayed away
              from about 15 funerals because the member was behind on payments.
            </p>
            <a href="https://groundup.org.za/article/funeral-collectives-help-malawians-repatriate-dead">
              GroundUp, August 2020
            </a>
          </article>
          <article>
            <h3>Buccament, Saint Vincent</h3>
            <p>
              A friendly society with more than 1,700 members lost over EC$82,000. Its president pleaded guilty to
              eleven counts of theft and went to prison. A 72-year-old member who had paid in since she was nine asked
              him how she would get her money back.
            </p>
            <a href="https://www.iwnsvg.com/2017/08/09/retirees-account-shows-impact-of-burial-society-heads-crime-video/">
              iWitness News, August 2017
            </a>
          </article>
        </div>
      </section>

      <section className="how">
        <h2>What changes with stamps</h2>
        <dl>
          <div>
            <dt>Your money stays yours</dt>
            <dd>A stamp belongs to you until a funeral uses it. Turn the rest back into money on any day.</dd>
          </div>
          <div>
            <dt>Officers confirm, they do not hold</dt>
            <dd>
              They check the papers and approve. The payment can only go to the accounts named in the claim, and members
              can stop it.
            </dd>
          </div>
          <div>
            <dt>Nobody has to be chased</dt>
            <dd>The money was paid in before the death. A book with no stamps is not counted, so the promise is never bigger than the money.</dd>
          </div>
          <div>
            <dt>Family abroad can help</dt>
            <dd>A daughter in London can fill her mother's book in pounds. The Stellar exchange changes the currency.</dd>
          </div>
        </dl>
      </section>

      <footer>
        <p>
          <em>Kumudzi</em> is from a Chichewa phrase quoted in the Dunoon article, “Ayenera akagone kumudzi”: he has to go
          and rest at home.
        </p>
        <p>This is a testnet version. Do not use it with real money.</p>
      </footer>
    </div>
  );
}
