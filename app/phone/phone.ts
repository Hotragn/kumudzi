/** Phones for the tests: small touch screens with a fingerprint reader each. */
import { preview } from 'vite';
import { chromium, devices, type Browser, type CDPSession, type Page } from 'playwright';

const { defaultBrowserType: _, ...PHONE } = devices['iPhone 13']!;
/** Set this to a folder to keep a picture of every step. */
const PICTURES = process.env.PICTURES;

/** The built site, or the one at KUMUDZI_URL. */
export async function openSite() {
  // First, so that a missing browser does not leave the site running.
  const browser = await chromium.launch();
  const site = process.env.KUMUDZI_URL ? undefined : await preview({ root: new URL('..', import.meta.url).pathname, preview: { port: 0 }, logLevel: 'error' });
  const phones: Phone[] = [];
  const url = process.env.KUMUDZI_URL ?? site!.resolvedUrls!.local[0]!;
  return {
    async phone(name: string, options?: { passkeys?: boolean; width?: number }) {
      const phone = await Phone.open(browser, url, name, options);
      phones.push(phone);
      return phone;
    },
    async close() {
      // After a failure, these show where everybody was.
      for (const phone of phones) await phone.picture().catch(() => {});
      await browser.close();
      await site?.close();
    },
  };
}

export class Phone {
  readonly errors: string[] = [];
  private pictures = 0;

  private constructor(
    readonly name: string,
    readonly url: string,
    readonly page: Page,
    private readonly lock?: { session: CDPSession; authenticatorId: string },
  ) {
    page.on('pageerror', ({ message }) => this.errors.push(message));
  }

  static async open(browser: Browser, url: string, name: string, { passkeys = false, width = 390 }: { passkeys?: boolean; width?: number } = {}) {
    const context = await browser.newContext({ ...PHONE, viewport: { width, height: 664 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    // The test network closes a ledger every five seconds, and is slower on some days.
    page.setDefaultTimeout(150_000);
    if (!passkeys) return new Phone(name, url, page);
    const session = await context.newCDPSession(page);
    await session.send('WebAuthn.enable');
    const { authenticatorId } = await session.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    return new Phone(name, url, page, { session, authenticatorId });
  }

  /** What Apple and Google do for somebody who signs in on a new phone. */
  async takePasskeysFrom(old: Phone) {
    const { credentials } = await old.lock!.session.send('WebAuthn.getCredentials', { authenticatorId: old.lock!.authenticatorId });
    for (const credential of credentials) await this.lock!.session.send('WebAuthn.addCredential', { authenticatorId: this.lock!.authenticatorId, credential });
  }

  /** Opens a link the way a message would, in place of whatever was on the screen. */
  async open(link = this.url) {
    await this.page.goto('about:blank');
    await this.page.goto(link);
  }

  async press(name: string | RegExp) {
    const exact = typeof name === 'string';
    // A sheet comes last in the page and lies over the rest.
    await this.page.getByRole('button', { name, exact }).or(this.page.getByRole('link', { name, exact })).last().click();
  }

  /** Picks an answer, or opens a question. The radio button lies over its own words, so the words cannot be pressed politely. */
  async choose(text: string) {
    await this.page.getByText(text, { exact: true }).first().click({ force: true });
  }

  async write(label: string, text: string, nth = 0) {
    await this.page.getByLabel(label, { exact: true }).nth(nth).fill(text);
  }

  /** Waits for these words to be on the screen. */
  async sees(text: string | RegExp) {
    await this.page.getByText(text).filter({ visible: true }).first().waitFor();
    await this.picture();
  }

  /** Presses a button that hands over a link, and returns the link. */
  async shares(name: string | RegExp): Promise<string> {
    await this.page.evaluate(() => navigator.clipboard.writeText(''));
    await this.press(name);
    await this.page.waitForFunction(async () => (await navigator.clipboard.readText()) !== '');
    return this.page.evaluate(() => navigator.clipboard.readText());
  }

  async picture() {
    // Nothing may stick out at the side of a phone.
    const over = await this.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) this.errors.push(`${this.page.url()} is ${over} pixels too wide`);
    if (PICTURES) await this.page.screenshot({ path: `${PICTURES}/${this.name}-${String(++this.pictures).padStart(2, '0')}.png` });
  }
}
