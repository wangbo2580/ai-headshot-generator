import { Cards, Closing, Faq, HeroTool, Section, inline } from "@/components/Layout";
import { ComparisonTable } from "./parts";
import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import HeadshotTool from "./HeadshotTool";
import { uiStringsFor } from "@/lib/ui-strings";

/** The home page. First screen: the generator itself, under its one headline,
 *  with the free-path intro below the tool. The sections underneath answer the
 *  questions a first-time visitor asks, in the approved order, and the page
 *  ends back at the tool. */
export default function HomePage({ content, config }: NativeRouteProps) {
  const ui = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          id="tool"
          title={content.h1}
          intro={
            <>
              {content.heroText}
              {content.ctas?.length ? (
                <span className="hs-hero-ctas">
                  {content.ctas.map((cta) => (
                    <a
                      key={cta.href}
                      className={cta.primary ? "hs-cta hs-primary" : "hs-cta hs-ghost"}
                      href={cta.href}
                    >
                      {cta.label}
                    </a>
                  ))}
                </span>
              ) : null}
            </>
          }
        >
          <HeadshotTool ui={ui} />
        </HeroTool>

        {content.sections.map((section) => {
          if (section.id === "how-it-works" && section.steps?.length) {
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
                <ol className="hs-steps">
                  {section.steps.map((step) => (
                    <li key={step.title} className="hs-step">
                      <h3>{step.title}</h3>
                      <p>{inline(step.body)}</p>
                    </li>
                  ))}
                </ol>
                <figure className="hs-flow-figure">
                  <svg viewBox="0 0 760 100" role="img" aria-label="The path from selfies to headshots: upload 4 to 10 photos, the quality check scores each one, you pick attire and backdrop, and the render returns 768 by 960 pixel headshots as a PNG or ZIP.">
                    <g fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="4" y="20" width="170" height="60" rx="10" />
                      <rect x="200" y="20" width="170" height="60" rx="10" />
                      <rect x="396" y="20" width="170" height="60" rx="10" />
                      <rect x="592" y="20" width="164" height="60" rx="10" />
                      <path d="M176 50h22M372 50h22M568 50h22" strokeLinecap="round" />
                    </g>
                    <g fill="currentColor" fontSize="15" textAnchor="middle" fontFamily="inherit">
                      <text x="89" y="46" fontWeight="600">4–10 selfies</text>
                      <text x="89" y="66" fontSize="12">JPG · PNG · WebP</text>
                      <text x="285" y="46" fontWeight="600">Quality check</text>
                      <text x="285" y="66" fontSize="12">sharp · light · framed</text>
                      <text x="481" y="46" fontWeight="600">Pick a style</text>
                      <text x="481" y="66" fontSize="12">attire + backdrop</text>
                      <text x="674" y="46" fontWeight="600">Headshots</text>
                      <text x="674" y="66" fontSize="12">768 × 960 PNG · ZIP</text>
                    </g>
                  </svg>
                </figure>
              </Section>
            );
          }
          if (section.id === "styles" && section.items?.length) {
            return (
              <Section
                key={section.id}
                id={section.id}
                title={section.title}
                lead={section.body}
                aside={
                  <figure className="hs-figure">
                    <img
                      src="/images/studio-softbox.png"
                      alt="A studio softbox casting a soft pool of light onto a seamless backdrop"
                      width={1200}
                      height={900}
                      loading="lazy"
                    />
                    <figcaption>{ui.softboxCaption}</figcaption>
                  </figure>
                }
              >
                <Cards>
                  {section.items.map((item) => (
                    <article key={item.title} className="hs-card">
                      <h3>{item.title}</h3>
                      <p>{inline(item.body)}</p>
                    </article>
                  ))}
                </Cards>
              </Section>
            );
          }
          if (section.id === "free-vs-cloud" && section.table) {
            return (
              <Section key={section.id} id={section.id} title={section.title} band>
                <p>{inline(section.body)}</p>
                <ComparisonTable table={section.table} />
              </Section>
            );
          }
          if (section.items?.length) {
            return (
              <Section key={section.id} id={section.id} title={section.title} band>
                <p>{inline(section.body)}</p>
                <Cards>
                  {section.items.map((item) => (
                    <article key={item.title} className="hs-card">
                      <h3>{item.title}</h3>
                      <p>{inline(item.body)}</p>
                    </article>
                  ))}
                </Cards>
              </Section>
            );
          }
          return (
            <Section key={section.id} id={section.id} title={section.title}>
              <p>{inline(section.body)}</p>
            </Section>
          );
        })}

        {content.faq?.length ? (
          <Section id="faq" title={ui.faqTitle}>
            <Faq items={content.faq} />
          </Section>
        ) : null}

        <Closing
          id="get-started"
          title={ui.closingHomeTitle}
          line={ui.closingHomeLine}
          action={
            <a className="hs-cta hs-primary" href="#tool">
              {ui.homeClose}
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
