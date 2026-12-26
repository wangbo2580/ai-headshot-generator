import { Closing, Faq, inline, PlanCard, Plans, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { GenericSection, planParts } from "./parts";
import type { NativeRouteProps } from "./registry";

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [plansSection, ...restSections] = content.sections;
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        {plansSection ? (
          <Section id={plansSection.id} level={1} title={content.h1} lead={plansSection.body}>
            <Plans>
              {plansSection.items?.map((item, index) => {
                const { price, period, rest } = planParts(item.body);
                return (
                  <PlanCard
                    key={item.title}
                    featured={index === 0}
                    name={item.title}
                    price={price}
                    period={period}
                    features={rest ? rest.split(/(?<=\.)\s+/).map(feature => <span key={feature}>{inline(feature)}</span>) : undefined}
                    action={index === 0 ? <a href="/" className="hs-cta hs-primary">{content.ctas?.[0]?.label ?? t.pricingClose}</a> : <strong>{t.comingSoon}</strong>}
                  />
                );
              })}
            </Plans>
            {route.lastModified && <small>Last updated: <time dateTime={route.lastModified}>{route.lastModified}</time></small>}
          </Section>
        ) : null}
        {restSections.map((section) => (
          <GenericSection key={section.id} section={section} faq={section.id === "faq" ? content.faq : undefined} />
        ))}
        {content.faq?.length && !restSections.some(s => s.id === "faq") ? <Section id="faq" title={t.faqTitle}><Faq items={content.faq} /></Section> : null}
        <Closing
          id="get-started"
          title={t.closingHomeTitle}
          line={t.closingHomeLine}
          action={<a href="/" className="hs-cta hs-primary">{t.pricingClose}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
