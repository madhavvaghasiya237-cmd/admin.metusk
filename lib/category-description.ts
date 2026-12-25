import { SaxesParser } from "saxes";

export function categoryLink(value: string) {
  const url = new URL(value, "https://store.example");
  if (!(value.startsWith("/") && !value.startsWith("//") || /^https?:\/\//i.test(value)) || !["https:", "http:"].includes(url.protocol) || url.username || url.password || /[\s\\]/.test(value)) throw new Error("Use an http(s) URL or a path starting with /.");
  return value;
}

const tags = new Set(["p", "div", "span", "br", "h1", "h2", "h3", "h4", "strong", "b", "em", "i", "s", "strike", "u", "ul", "ol", "li", "blockquote", "a", "img", "table", "thead", "tbody", "tr", "th", "td", "code", "pre"]);
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function categoryDescription(html: string) {
  let result = "";
  const parser = new SaxesParser({ fragment: true });
  parser.on("error", () => { throw new Error("Description HTML is invalid. Close each tag and try again."); });
  parser.on("doctype", () => { throw new Error("Document declarations are not allowed in descriptions."); });
  parser.on("opentag", tag => {
    const name = tag.name.toLowerCase();
    if (!tags.has(name)) throw new Error("Use headings, text, links, images, lists and tables in the description.");
    const attrs: string[] = [];
    for (const [key, raw] of Object.entries(tag.attributes)) {
      const value = String(raw);
      if (name === "a" && key === "href" || name === "img" && key === "src") attrs.push(`${key}="${escape(categoryLink(value))}"`);
      if (name === "img" && key === "alt") attrs.push(`alt="${escape(value.slice(0, 200))}"`);
    }
    result += `<${name}${attrs.length ? ` ${attrs.join(" ")}` : ""}${["br", "img"].includes(name) ? " />" : ">"}`;
  });
  parser.on("closetag", tag => { const name = tag.name.toLowerCase(); if (!["br", "img"].includes(name)) result += `</${name}>`; });
  parser.on("text", text => { result += escape(text); });
  parser.on("cdata", text => { result += escape(text); });
  parser.write(html.replace(/&nbsp;/g, "&#160;").replace(/<(br|img)\b([^>]*?)(?:\s*\/)?\s*>/gi, "<$1$2 />")).close();
  if (result.length > 10000) throw new Error("Description must be no longer than 10000 characters.");
  return result;
}
