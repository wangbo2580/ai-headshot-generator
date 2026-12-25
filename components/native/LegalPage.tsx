import { Closing, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { GenericSection, lastOpenSectionIndex } from "./parts";
import type { NativeRouteProps } from "./registry";

/** The legal pages are reading documents, not composed pages: the page's title band, then the
 *  policy's own sections in their order (the kit's page index sits beside a long read), then the
 *  one action back to the generator. */
function LegalDoc({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faqAt = lastOpenSectionIndex(content.sections);
  return (
    <>
      <SiteHeader current={route} locale={config.language} />
      <main id="main">
        <Section id="policy" level={1} title={content.h1} lead={content.heroText || undefined} />
        {content.sections.map((section, index) => (
          <GenericSection key={section.id} section={section} faq={index === faqAt ? content.faq : undefined} />
        ))}
        <Closing
          id="back-to-generator"
          title={t.closingHomeTitle}
          line={t.closingHomeLine}
          action={<a href="/" className="hs-cta hs-primary">{t.legalClose}</a>}
        />
      </main>
      <SiteFooter locale={config.language} />
    </>
  );
}

export function PrivacyPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}

export function TermsPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}

export function CookiesPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}

export function RefundPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
