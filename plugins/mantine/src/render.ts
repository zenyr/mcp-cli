import type { Doc, Item, Prop, Props, SearchHit } from "./shapes";

const compact = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const ref = (item: Item, slug?: string): string => (slug ? `${item.id}#${slug}` : item.id);

/** Resolved item identity, with a note when upstream matched a different name than requested. */
export const header = (item: Item, requested?: string, slug?: string): string => {
  const title = [ref(item, slug), item.name, item.kind, item.package].filter(Boolean).join(" · ");
  const lines = [title, ...(item.docsUrl ? [item.docsUrl] : [])];
  if (requested && ![item.id, item.name].some((value) => compact(value) === compact(requested)))
    lines.push(`note: "${requested}" resolved to ${item.id}`);
  return lines.join("\n");
};

const plain = (html: string): string =>
  html
    .replace(/<\/?code>/g, "`")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** First prose sentence of a snippet, without code blocks or link targets, capped at 120 characters. */
export const lead = (snippet: string | undefined): string | undefined => {
  const prose = plain((snippet ?? "").split("```")[0] ?? "").replace(
    /\[([^\]]+)\]\([^)]*\)/g,
    "$1",
  );
  const sentence = prose.match(/^.*?[.!?:](?=\s|$)/)?.[0] ?? prose;
  if (sentence.length < 20) return undefined;
  return sentence.length > 120 ? `${sentence.slice(0, 119).trimEnd()}…` : sentence;
};

export const renderHits = (hits: SearchHit[]): string =>
  hits.length
    ? hits
        .map((hit, index) => {
          const title = hit.heading ? `${hit.name} › ${hit.heading}` : hit.name;
          const detail = hit.section ? lead(hit.snippet) : hit.description;
          const row = `${index + 1}. ${ref(hit, hit.section)}  ${title}  [${hit.kind}]`;
          return detail ? `${row}\n   ${detail}` : row;
        })
        .join("\n")
    : "No matches.";

export const renderItems = (items: Item[]): string =>
  items.length
    ? items
        .map((item) => {
          const tag = item.category ? `${item.kind}/${item.category}` : item.kind;
          const row = `${item.id}  ${item.name}  [${tag}]`;
          return item.description ? `${row} — ${item.description}` : row;
        })
        .join("\n")
    : "No items.";

const sectionList = (item: Item, sections: Array<{ slug: string; heading: string }>): string =>
  [
    `sections (mantine get ${item.id}#<slug>):`,
    ...sections.map(({ slug, heading }) =>
      compact(slug) === compact(heading) ? `  ${slug}` : `  ${slug} — ${heading}`,
    ),
  ].join("\n");

const propLine = (prop: Prop): string => {
  const value = prop.defaultValue === undefined ? "" : ` = ${prop.defaultValue}`;
  const description = plain(prop.description);
  return `  ${prop.name}${prop.required ? "*" : ""}: ${prop.type}${value}${description ? ` — ${description}` : ""}`;
};

const propGroups = (owner: string, props: Prop[]): string => {
  const groups = new Map<string, Prop[]>();
  for (const prop of props) {
    const source = prop.source ?? owner;
    groups.set(source, [...(groups.get(source) ?? []), prop]);
  }
  return [...groups]
    .map(([source, entries]) => [`props (${source}):`, ...entries.map(propLine)].join("\n"))
    .join("\n\n");
};

/** Props, a hook signature, or a pointer to the prose section; `standalone` adds the section list. */
export const renderProps = (props: Props, standalone: boolean): string => {
  if (props.kind === "props") return propGroups(props.item.name, props.props);
  if (props.kind === "signature") {
    const types = props.exportedTypeNames.length
      ? `\ntypes: ${props.exportedTypeNames.join(", ")}`
      : "";
    return `signature:\n\`\`\`ts\n${props.signature.trim()}\n\`\`\`${types}`;
  }
  const pointer = props.suggestedSection
    ? `props: none generated; API prose may be in ${props.item.id}#${props.suggestedSection}`
    : "props: none generated; read a section instead";
  if (!standalone) return pointer;
  const sections = props.availableSections.map((slug) => ({ slug, heading: slug }));
  return `${pointer}\n${sectionList(props.item, sections)}`;
};

/** A document view; returns undefined for a missing section so the caller can report an error. */
export const renderDoc = (doc: Doc, requested?: string, slug?: string): string | undefined => {
  if (doc.mode === "outline")
    return [
      header(doc.item, requested),
      doc.intro.trim(),
      sectionList(doc.item, doc.sections),
    ].join("\n\n");
  if (doc.mode === "section")
    return `${header(doc.item, requested, slug)}\n\n## ${doc.heading}\n\n${doc.markdown.trim()}`;
  if (doc.mode === "full") return `${header(doc.item, requested)}\n\n${doc.markdown.trim()}`;
  return undefined;
};

export const missingSection = (doc: Doc, section: string): string =>
  doc.mode === "section-not-found"
    ? `No section "${section}" in ${doc.item.id}. Sections: ${doc.availableSections.join(", ")}`
    : `No section "${section}" in ${doc.item.id}`;
