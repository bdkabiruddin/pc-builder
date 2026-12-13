import "server-only";
import { type AnyNode, type Document, type Element, isTag } from "domhandler";
import { DomUtils, parseDocument } from "htmlparser2";

/**
 * HTML helpers for shop pages. Selectors are deliberately simple (tag, #id, .class, [attr],
 * [attr=value], descendant spaces): enough for shop configuration, with no full CSS engine.
 */
export function parseHtml(html: string): Document {
  return parseDocument(html, { decodeEntities: true });
}

interface Compound {
  readonly tag: string | null;
  readonly id: string | null;
  readonly classes: readonly string[];
  readonly attrs: readonly { readonly name: string; readonly value: string | null }[];
}

const COMPOUND =
  /^([a-zA-Z][a-zA-Z0-9-]*|\*)?((?:#[\w-]+|\.[\w-]+|\[[\w:-]+(?:=(?:"[^"]*"|'[^']*'|[^\]]*))?\])*)$/;
const PART = /#([\w-]+)|\.([\w-]+)|\[([\w:-]+)(?:=("[^"]*"|'[^']*'|[^\]]*))?\]/g;

export class SelectorError extends Error {}

export function parseSelector(selector: string): Compound[] {
  const compounds = selector.trim().split(/\s+/);
  if (compounds.length === 0 || compounds.length > 6)
    throw new SelectorError(`Bad selector: ${selector}`);
  return compounds.map((text) => {
    const match = COMPOUND.exec(text);
    if (!match) throw new SelectorError(`Unsupported selector: ${selector}`);
    const tag = match[1] && match[1] !== "*" ? match[1].toLowerCase() : null;
    let id: string | null = null;
    const classes: string[] = [];
    const attrs: { name: string; value: string | null }[] = [];
    for (const part of (match[2] ?? "").matchAll(PART)) {
      if (part[1]) id = part[1];
      else if (part[2]) classes.push(part[2]);
      else if (part[3]) {
        const raw = part[4];
        attrs.push({
          name: part[3].toLowerCase(),
          value: raw === undefined ? null : raw.replace(/^["']|["']$/g, ""),
        });
      }
    }
    return { tag, id, classes, attrs };
  });
}

function matchesCompound(element: Element, compound: Compound): boolean {
  if (compound.tag && element.name.toLowerCase() !== compound.tag) return false;
  if (compound.id && element.attribs.id !== compound.id) return false;
  if (compound.classes.length > 0) {
    const classes = new Set((element.attribs.class ?? "").split(/\s+/));
    if (!compound.classes.every((name) => classes.has(name))) return false;
  }
  return compound.attrs.every(({ name, value }) =>
    value === null ? name in element.attribs : element.attribs[name] === value,
  );
}

function matchesChain(element: Element, chain: readonly Compound[]): boolean {
  const last = chain[chain.length - 1];
  if (!last || !matchesCompound(element, last)) return false;
  let index = chain.length - 2;
  let parent = element.parent;
  while (index >= 0 && parent) {
    if (isTag(parent) && matchesCompound(parent, chain[index]!)) index -= 1;
    parent = parent.parent;
  }
  return index < 0;
}

export function selectAll(root: AnyNode | Document, selector: string): Element[] {
  const chain = parseSelector(selector);
  return DomUtils.findAll((element) => matchesChain(element, chain), [root as AnyNode]);
}

export function selectFirst(root: AnyNode | Document, selector: string): Element | null {
  return selectAll(root, selector)[0] ?? null;
}

export function textOf(node: AnyNode | null): string {
  if (!node) return "";
  return DomUtils.textContent(node).replace(/\s+/g, " ").trim();
}

export function attrOf(node: Element | null, name: string): string | null {
  return node?.attribs[name] ?? null;
}
