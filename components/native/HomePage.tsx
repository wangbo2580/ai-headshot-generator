import { Cards, Closing, Faq, HeroTool, Section, inline } from "@/components/Layout";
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
          intro={content.heroText}
        >
          <HeadshotTool ui={ui} />
        </HeroTool>

        <PortraitGuide content={content} config={config} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}

function PortraitGuide({ content, config }: Pick<NativeRouteProps, "content" | "config">) {
  const ui = uiStringsFor(config.language);
  const returnAction = (
    <a className="hs-cta hs-primary" href="#tool">{content.ctas?.[0]?.label || ui.homeClose}</a>
  );
  return content.sections.map((section) => {
    if (section.id === "tool") return <Section key={section.id} id="portrait" title={section.title}><p>{inline(section.body)}</p></Section>;
    if (section.id === "faq") return (
      <Section key={section.id} id={section.id} title={section.title}>
        <p>{inline(section.body)}</p>
        <Faq items={content.faq ?? []} />
      </Section>
    );
    if (section.id === "closing") return (
      <Closing key={section.id} id={section.id} title={section.title} line={section.body}
        action={returnAction} />
    );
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
  });
}
