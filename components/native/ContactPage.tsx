import { Closing, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContactForm } from "./ContactForm";
import { ComparisonTable, GenericSection } from "./parts";
import type { NativeRouteProps } from "./registry";

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [formSection, ...restSections] = content.sections;
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        {formSection ? (
          <Section
            id={formSection.id}
            level={1}
            title={content.h1}
            lead={content.heroText}
          >
            <ContactForm ui={t} />
            <h2>{formSection.title}</h2>
            {formSection.body ? <p>{inline(formSection.body)}</p> : null}
            {formSection.table ? <ComparisonTable table={formSection.table} /> : null}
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
      <SiteFooter config={config} />
    </>
  );
}
