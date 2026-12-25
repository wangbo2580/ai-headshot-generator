import { Closing, PlanCard, Plans, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ComparisonTable, GenericSection, lastOpenSectionIndex, planParts } from "./parts";
import type { NativeRouteProps } from "./registry";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function checkedLabel(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [plansSection, ...restSections] = content.sections;
  const table = plansSection?.table;
  const faqAt = lastOpenSectionIndex(restSections);
  return (
    <>
      <SiteHeader config={config} currentPath={route} />
      <main id="main">
        {plansSection ? (
          <Section id={plansSection.id} level={1} title={content.h1} lead={plansSection.body}>
            <Plans>
              {plansSection.items?.map((item, index) => {
                const { price, period, rest } = planParts(item.body);
                return (
                  <PlanCard
                    key={item.title}
                    name={item.title}
                    price={price}
                    period={period}
                    features={rest ? rest.split(/(?<=\.)\s+/) : undefined}
                    action={index === 0 ? <a href="/" className="hs-cta hs-primary">{t.pricingClose}</a> : <span className="hs-plan-soon">{t.planSoon}</span>}
                  />
                );
              })}
            </Plans>
            {table ? <ComparisonTable table={table} /> : null}
            {table?.lastCheckedAt ? (
              <p className="hs-table-checked">
                Prices checked on <time dateTime={table.lastCheckedAt}>{checkedLabel(table.lastCheckedAt)}</time>.
              </p>
            ) : null}
          </Section>
        ) : null}
        {restSections.map((section, index) => (
          <GenericSection key={section.id} section={section} faq={index === faqAt ? content.faq : undefined} />
        ))}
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
