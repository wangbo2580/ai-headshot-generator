import { Closing, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContactForm } from "./ContactForm";
import { GenericSection } from "./parts";
import type { NativeRouteProps } from "./registry";

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [formSection, ...restSections] = content.sections;
  return (
    <>
      <SiteHeader current={route} locale={config.language} />
      <main id="main">
        {formSection ? (
          <Section
            id={formSection.id}
            level={1}
            title={content.h1}
            lead={content.heroText}
            aside={
              <>
                <h2>{formSection.title}</h2>
                {formSection.body ? <p>{inline(formSection.body)}</p> : null}
                {formSection.items?.length ? (
                  <Points items={formSection.items.map((item) => ({ title: item.title, text: item.body }))} />
                ) : null}
              </>
            }
          >
            <ContactForm ui={t} />
          </Section>
        ) : null}
        {restSections.map((section) => (
          <GenericSection key={section.id} section={section} />
        ))}
        <Closing
          id="back-to-generator"
          title={t.closingHomeTitle}
          line={t.closingHomeLine}
          action={<a href="/" className="hs-cta hs-primary">{t.contactClose}</a>}
        />
      </main>
      <SiteFooter locale={config.language} />
    </>
  );
}
