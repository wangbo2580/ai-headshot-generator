import { Faq, Points, Section, inline } from "@/components/Layout";
import type { PageSection, PageTable } from "@/lib/content";

/** The pricing comparison table the content carries: row labels, plan columns, tone-step rows (no hairlines). */
export function ComparisonTable({ table }: { table: PageTable }) {
  return (
    <div className="ss-scroll"><table className="hs-table">
      <caption>{table.caption}</caption>
      <thead>
        <tr>
          {table.columns.map((column) => (
            <th key={column} scope="col">{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.cells[0]}>
            <th scope="row">{row.cells[0]}</th>
            {row.cells.slice(1).map((cell, index) => (
              <td key={index}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

/** A content section rendered on the page's lines. The content's FAQ attaches to the section the
 *  parent picks (the last one without items or a table), so sections always render in array order. */
export function GenericSection({
  section,
  faq,
}: {
  section: PageSection;
  faq?: ReadonlyArray<{ question: string; answer: string }>;
}) {
  return (
    <Section id={section.id} title={section.title}>
      {section.body ? <p>{inline(section.body)}</p> : null}
      {section.items?.length ? (
        <Points items={section.items.map((item) => ({ title: item.title, text: item.body }))} />
      ) : null}
      {section.table ? <ComparisonTable table={section.table} /> : null}
      {faq?.length ? (
        <Faq items={faq.map((entry) => ({ question: entry.question, answer: entry.answer }))} />
      ) : null}
    </Section>
  );
}

/** The index of the last section that carries neither items nor a table: where a page's FAQ belongs. */
export function lastOpenSectionIndex(sections: ReadonlyArray<PageSection>): number {
  const faqIndex = sections.findIndex(s => s.id === "faq");
  if (faqIndex >= 0) return faqIndex;
  let index = -1;
  for (let i = 0; i < sections.length; i += 1) {
    if (!sections[i].items?.length && !sections[i].table) index = i;
  }
  return index;
}

/** Splits an approved plan body ("$19 once. 60 cloud-rendered headshots…") into its price,
 *  its period word, and the sentences that follow — every word kept verbatim. */
export function planParts(body: string): { price: string; period?: string; rest: string } {
  const embedded = body.match(/\$\d+(?:\.\d+)?(?: once)?/);
  if (embedded && embedded.index) {
    const [price,period] = embedded[0].split(" ");
    return {price,period,rest:body.replace(embedded[0]+" for one job. ","").replace(embedded[0],"")};
  }
  const cut = body.indexOf(". ");
  const head = cut === -1 ? body : body.slice(0, cut);
  const rest = cut === -1 ? "" : body.slice(cut + 2);
  const space = head.indexOf(" ");
  return {
    price: space === -1 ? head : head.slice(0, space),
    period: space === -1 ? undefined : head.slice(space + 1),
    rest,
  };
}
