import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { CategoryGlyph, type CategoryIdentity } from "./financial-identity";

export { mountLegacyCategorySelect } from "./legacy-category-select";

type CatalogEntry = CategoryIdentity & {
  groupColor?: string;
  groupEmoji?: string;
};

const roots = new WeakMap<HTMLElement, Root>();

export function renderCategoryGlyphs(
  host: HTMLElement,
  catalog: CatalogEntry[],
) {
  const children = new Map(
    catalog.map((category) => [category.name, category]),
  );
  const parents = new Map(
    catalog.map((category) => [category.group, category]),
  );
  let root = roots.get(host);
  if (!root) {
    root = createRoot(document.createElement("div"));
    roots.set(host, root);
  }
  root.render(
    Array.from(
      host.querySelectorAll<HTMLElement>("[data-category-glyph]"),
      (node) => {
        const name = node.dataset.categoryGlyph ?? "";
        const parent = node.hasAttribute("data-parent-category");
        const identity = parent ? parents.get(name) : children.get(name);
        if (!identity) return null;
        return createPortal(
          parent ? (
            <CategoryGlyph
              color={identity.groupColor}
              resolvedEmoji={identity.groupEmoji}
            />
          ) : (
            <CategoryGlyph {...identity} />
          ),
          node,
        );
      },
    ),
  );
}
