"use client";

import { Brand, Footer, Header } from "@/components/Layout";
import { usePathname } from "next/navigation";
import { uiStringsFor } from "@/lib/ui-strings";
import type { Route, SiteConfig } from "@/lib/site-config";

/** The site's header row: the brand mark and wordmark left, the nav links
 *  grouped after them, one drawer on a phone. This site launches free first
 *  — the generator needs no account and nothing is for sale yet — so the
 *  right end carries no sign-in or checkout control; they arrive with the
 *  accounts change. A page passes its route as `currentPath`; when it does
 *  not, usePathname answers, so aria-current never depends on the caller. */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: Route | string }) {
  const pathname = usePathname();
  const current = typeof currentPath === "string" ? currentPath : currentPath?.path ?? pathname;
  const t = uiStringsFor(config.language);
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
      links={config.nav.map((item) => (
        <a key={item.href} href={item.href} aria-current={current && item.href === current ? "page" : undefined}>
          {item.label}
        </a>
      ))}
    />
  );
}

/** The site's footer: the page groups in columns, then the owner's smallprint. */
export function SiteFooter({ config }: { config: SiteConfig }) {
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
