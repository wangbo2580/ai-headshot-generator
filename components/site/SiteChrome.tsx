import { Brand, Footer, Header } from "@/components/Layout";
import siteConfig from "@/lib/site-config.json";
import { uiStringsFor } from "@/lib/ui-strings";
import { AccountArea } from "@/components/AccountArea";
import type { Route } from "@/lib/site-config";

/** The site's header row: the brand mark and wordmark left, the nav links
 * grouped after them, the account area at the right end; one drawer on a
 * phone. `current` marks the page a visitor is on with aria-current. */
export function SiteHeader({ current, locale }: { current?: Route | string; locale?: string }) {
  const t = uiStringsFor(locale ?? siteConfig.language);
  return (
    <Header
      className="hs-header"
      menuLabel={t.menu}
      brand={
        <Brand
          name={siteConfig.brandName}
          href="/"
          logo={siteConfig.brandLogo ? <img src={siteConfig.brandLogo} alt="" width={28} height={28} /> : undefined}
        />
      }
      links={siteConfig.nav.map((item) => (
        <a key={item.href} href={item.href} aria-current={current && item.href === current ? "page" : undefined}>
          {item.label}
        </a>
      ))}
      actions={<AccountArea />}
    />
  );
}

/** The site's footer: the page groups in columns, then the owner's smallprint. */
export function SiteFooter({ locale }: { locale?: string }) {
  return (
    <Footer className="hs-footer">
      <div className="hs-footer-cols">
        {siteConfig.footerGroups.map((group) => (
          <div key={group.title}>
            <h2>{group.title}</h2>
            <ul className="hs-footer-links">
              {group.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {siteConfig.footerNote ? <p className="hs-footer-small">{siteConfig.footerNote}</p> : null}
    </Footer>
  );
}
