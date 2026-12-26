import { Section } from '@/components/Layout';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { GenericSection } from './parts';
import type { NativeRouteProps } from './registry';

// A receipt-like pass summary, followed by account, free-use and support details.
// Checkout stays informational while the release contract has sales paused.
export function CheckoutPage({ config, content }: NativeRouteProps) {
  return <>
    <SiteHeader config={config} />
    <main id="main" className="hs-checkout">
      <Section id="checkout" level={1} title={content.h1} lead={content.heroText}>
        {content.ctas?.map(link => <a key={link.href} className="hs-text" href={link.href}>{link.label}</a>)}
      </Section>
      {content.sections.map(section => <GenericSection key={section.id} section={section} />)}
    </main>
    <SiteFooter config={config} />
  </>;
}
