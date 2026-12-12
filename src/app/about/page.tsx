import { TRANSLATIONS } from "@/lib/bible/canon";
import { SiteHeader } from "@/components/site-header";

export default function AboutPage() {
  return (
    <main className="site-page">
      <SiteHeader current="about" />
      <article className="about-content">
        <div className="page-intro">
          <span className="eyebrow">About</span>
          <h1>Read the differences without losing the verse.</h1>
          <p>
            Side-by-Side Bible gives each column its own book, chapter,
            translation, and scroll position.
          </p>
        </div>

        <section>
          <h2>Translation guide</h2>
          <p>
            Translation approaches describe priorities rather than strict
            categories. Every translation balances precision, meaning, and
            readable English.
          </p>
          <div className="translation-guide">
            {TRANSLATIONS.map((translation) => (
              <article key={translation.id}>
                <div className="translation-guide-heading">
                  <strong>{translation.abbreviation}</strong>
                  <span>{translation.name}</span>
                </div>
                <div className="translation-guide-facts">
                  <span>{translation.profile.approach}</span>
                  <span>{translation.profile.publication}</span>
                </div>
                <p>{translation.profile.description}</p>
                <div className="translation-guide-links">
                  {translation.profile.infoLinks.map((link) => (
                    <a
                      href={link.url}
                      key={link.url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section>
          <h2>Text sources</h2>
          <p>
            English text is supplied at reading time by API.Bible, the ESV API,
            and Living Stream Ministry’s Recovery Version service. Each reader
            column displays the attribution returned with that text.
          </p>
          <p>
            The Original selection displays Hebrew from the Open Scriptures
            Hebrew Bible in the Old Testament and Greek from the Open Greek New
            Testament in the New Testament. Clearly labeled alternate readings
            fill manuscript omissions without being presented as part of those
            base texts.
          </p>
          <ul className="source-list">
            <li>
              <a href="https://scripture.api.bible/" rel="noreferrer" target="_blank">
                API.Bible
              </a>
              <span>NASB, NKJV, and NIV where account entitlements permit.</span>
            </li>
            <li>
              <a href="https://api.esv.org/" rel="noreferrer" target="_blank">
                ESV API
              </a>
              <span>English Standard Version.</span>
            </li>
            <li>
              <a href="https://text.recoveryversion.bible/" rel="noreferrer" target="_blank">
                Recovery Version
              </a>
              <span>Living Stream Ministry service.</span>
            </li>
            <li>
              <a href="https://github.com/openscriptures/morphhb" rel="noreferrer" target="_blank">
                Open Scriptures Hebrew Bible
              </a>
              <span>OSHB, licensed CC BY 4.0.</span>
            </li>
            <li>
              <a href="https://github.com/eliranwong/OpenGNT" rel="noreferrer" target="_blank">
                Open Greek New Testament
              </a>
              <span>OGNT by Eliran Wong, licensed CC BY-SA 4.0.</span>
            </li>
            <li>
              <a href="https://github.com/byztxt/greektext-scrivener" rel="noreferrer" target="_blank">
                Scrivener 1894 Textus Receptus
              </a>
              <span>
                Public-domain alternate Greek for verses absent from OGNT.
              </span>
            </li>
          </ul>
        </section>

        <section>
          <h2>Storage and use boundaries</h2>
          <p>
            Scripture is requested one chapter at a time. The browser keeps a
            small in-memory set of recent chapters for translations other than
            the Recovery Version. Recovery Version chapter text may be kept in
            local storage for 14 days. Each session begins with one Living
            Stream Ministry copyright check, and stored text is not shown when
            that check fails or the browser is offline. Local and session
            storage also hold the anonymous IDs required for API.Bible display
            reporting.
          </p>
          <p>
            This reader does not provide bulk download, export, offline, or
            redistribution features. Translation copyrights and provider terms
            continue to apply to all displayed text.
          </p>
        </section>
      </article>
    </main>
  );
}
