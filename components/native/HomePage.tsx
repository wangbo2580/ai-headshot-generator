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
          <p>Start with a clear, front-facing selfie.</p>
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
    if (section.id === "start") return <div key={section.id}>
      <Section id="faq" title={ui.questions}><Faq items={content.faq ?? []} /></Section>
      <Closing id={section.id} title={section.title} line={section.body} action={returnAction} />
    </div>;
    if (section.steps?.length) {
      return (
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          {section.id === "profile" && (
            <>
              <p>Using the AI headshot generator for LinkedIn? <a href="#tool">Go to the generator</a> and select <strong>{ui.sample}</strong>. To practise LinkedIn headshot framing, open <strong>{ui.more}</strong> and set <strong>{ui.zoom}</strong> to 150%. Notice where the hair meets the top edge.</p>
              <h3>Fix a cropped hairline</h3>
              <p>On the same sample, lower <strong>{ui.zoom}</strong> to 90% to widen the crop. Increase <strong>{ui.position}</strong> from 0% to 10%. The face moves down, leaving more room above the hair. With your own photo, check that the chin still fits.</p>
              <h3>Check the saved PNG at profile size</h3>
              <p>Select <strong>{ui.download}</strong> to save the rectangular PNG. When you’re ready to use your own portrait, upload its PNG to LinkedIn. Before saving, check your LinkedIn profile picture crop in the small circular preview there. Can you see both the hairline and the chin?</p>
              <small>Guide updated <time dateTime="2026-12-26">December 26, 2026</time></small>
            </>
          )}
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
