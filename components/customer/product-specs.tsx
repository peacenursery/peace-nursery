import { APP_NAME } from "@/lib/constants";

/**
 * The specifications table.
 *
 * Every row is derived from data that already exists — nothing here is
 * merchandising copy. Country of origin and the seller line are business
 * facts about this nursery rather than per-product fields, so they are
 * constants; if the business ever sells imported stock, that becomes a
 * column and this reads it instead.
 */
export function ProductSpecs({
  product,
}: {
  product: {
    name: string;
    productType: { name: string } | null;
    categories: { isPrimary: boolean; category: { name: string } }[];
    variants: { sku: string }[];
  };
}) {
  const category =
    product.categories.find((c) => c.isPrimary)?.category.name ??
    product.categories[0]?.category.name;

  const rows: { label: string; value: string }[] = [
    { label: "Name", value: product.name },
  ];

  if (category) rows.push({ label: "Category", value: category });
  if (product.productType) {
    rows.push({ label: "Type", value: product.productType.name });
  }

  // One SKU is a fact worth showing; a list of eight is noise, and the
  // customer already picked a size above.
  if (product.variants.length === 1) {
    rows.push({ label: "SKU", value: product.variants[0].sku });
  }

  rows.push(
    { label: "Country of origin", value: "India" },
    {
      label: "Grown and sold by",
      value: `${APP_NAME}, Hazaribagh, Jharkhand`,
    }
  );

  return (
    <section>
      <h2 className="text-base font-semibold">Product specifications</h2>
      <div className="mt-4 overflow-hidden rounded-card ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={row.label}
                className={i % 2 === 0 ? "bg-pn-ivory" : "bg-pn-sage-50"}
              >
                <th
                  scope="row"
                  className="w-2/5 px-4 py-3 text-left font-medium"
                >
                  {row.label}
                </th>
                <td className="px-4 py-3 text-muted-foreground">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
