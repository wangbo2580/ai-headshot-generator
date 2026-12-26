"use client";

import { AccountArea } from "@/components/AccountArea";
import { Brand, Footer, Header } from "@/components/Layout";
import { usePathname } from "next/navigation";
import { normalizeRoutePath, type SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

/** The site's header row: the brand mark and wordmark left, the nav links
 * grouped after them; one drawer on a phone. `currentPath` may pin the page
 * a visitor is on; otherwise usePathname marks it with aria-current. The
 * same navigation serves the compact drawer. */
export function SiteHeader({ config, locale, currentPath }: { config: SiteConfig; locale?: string; currentPath?: string }) {
  const t = uiStringsFor(locale ?? config.language);
  const pathname = usePathname();
  const current = pathname ?? currentPath;
  return (
    <Header
      className="hs-header"
      menuLabel={t.menu}
      brand={
        <Brand
          name={config.brandName}
          href="/"
          logo={config.brandLogo ? <img className="brand-logo" src={config.brandLogo} alt="" width={28} height={28} /> : undefined}
        />
      }
      actions={<AccountArea />}
      links={[...config.nav.map((item) => (
        <a
          key={item.href}
          href={item.href}
          aria-current={current && normalizeRoutePath(item.href) === normalizeRoutePath(current) ? "page" : undefined}
        >
          {item.label}
        </a>
      )), <div className="hs-account-list" key="account"><AccountArea layout="list" /></div>]}
    />
  );
}

/** The site's footer: the page groups in columns, then the owner's smallprint. */
export function SiteFooter({ config, locale }: { config: SiteConfig; locale?: string }) {
  return (
    <Footer className="hs-footer">
      <div className="hs-footer-cols">
        {(config.footerGroups ?? []).map((group) => (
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
      {config.footerNote ? <p className="hs-footer-small">{config.footerNote}</p> : null}
    </Footer>
  );
}
