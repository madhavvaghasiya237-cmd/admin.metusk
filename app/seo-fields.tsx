"use client";

import { useId, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { seoSlug } from "../lib/catalog";
import type { CatalogSeo } from "../lib/catalog";

export function seoFromForm(form: FormData) {
  return { title: form.get("seoTitle"), description: form.get("seoDescription"), slug: form.get("seoSlug"), imageAlt: form.get("seoImageAlt") };
}

export default function SeoFields({ name, seo, kind, disabled = false }: { name: string; seo?: CatalogSeo; kind: "products" | "categories"; disabled?: boolean }) {
  const id = useId();
  const [title, setTitle] = useState(seo?.title ?? "");
  const [description, setDescription] = useState(seo?.description ?? "");
  const [slug, setSlug] = useState(seo?.slug ?? "");
  const [imageAlt, setImageAlt] = useState(seo?.imageAlt ?? "");
  const previewTitle = title.trim() || name.trim().slice(0, 70) || "Your page title";
  const previewSlug = slug.trim() || seoSlug(name);
  const category = kind === "categories";
  const hintClass = `seo-hint${category ? " sr-only" : ""}`;
  const slugField = <div className="seo-field seo-field-slug">
    <label htmlFor={`${id}-slug`}>URL slug
      <input id={`${id}-slug`} name="seoSlug" value={slug} onChange={event => setSlug(event.target.value)} placeholder={seoSlug(name)} maxLength={120} disabled={disabled} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={`${id}-slug-hint ${id}-defaults`} />
    </label>
    <p className={hintClass} id={`${id}-slug-hint`}>Use lowercase letters, numbers and hyphens. Choose a unique slug for this page.</p>
  </div>;
  const preview = <section className="seo-preview" aria-label="Google search result preview">
      <div className="seo-preview-label"><Globe size={16} aria-hidden="true" />Search appearance preview</div>
      <p className="seo-preview-url">your-store.com › {kind} › {previewSlug}</p>
      <h3>{previewTitle}</h3>
      <p className="seo-preview-description">{description.trim() || "Add a meta description to preview your page summary here."}</p>
    </section>;
  const previewNote = <p className="seo-hint">Example domain. Your public website must use these saved details. Google may display different text.</p>;
  return <div className={`seo-fields${category ? " seo-fields-category" : ""}`}>
    <p className="muted caption" id={`${id}-defaults`}>{category ? "Blank title, slug and alt text use the category name." : "Leave the title, slug or alt text blank to use the product name."}</p>
    <div className="seo-field-grid">
      <div className="seo-field seo-field-title">
        <label htmlFor={`${id}-title`}><span className="seo-field-label">SEO title{category && <span className="seo-field-counter" aria-hidden="true">{(title || name.slice(0, 70)).length}/70</span>}</span>
          <input id={`${id}-title`} name="seoTitle" value={title} onChange={event => setTitle(event.target.value)} placeholder={name.slice(0, 70) || "Page title"} maxLength={70} disabled={disabled} aria-describedby={`${id}-title-hint ${id}-defaults`} />
        </label>
        <p className={hintClass} id={`${id}-title-hint`}>{(title || name.slice(0, 70)).length}/70 characters · Aim for a clear title around 50–60 characters.</p>
      </div>
      {category && slugField}
      <div className="seo-field seo-field-description">
        <label htmlFor={`${id}-description`}><span className="seo-field-label">Meta description{category && <span className="seo-field-counter" aria-hidden="true">{description.length}/320</span>}</span>
          <textarea id={`${id}-description`} name="seoDescription" value={description} onChange={event => setDescription(event.target.value)} placeholder={category ? "A short summary for search results" : "Describe this page and give customers a reason to visit."} maxLength={320} rows={category ? 2 : 3} disabled={disabled} aria-describedby={`${id}-description-hint`} />
        </label>
        <p className={hintClass} id={`${id}-description-hint`}>{description.length}/320 characters · Aim for a useful summary around 150–160 characters.</p>
      </div>
      {!category && slugField}
      <div className="seo-field seo-field-alt">
        <label htmlFor={`${id}-alt`}>Image alt text
          <input id={`${id}-alt`} name="seoImageAlt" value={imageAlt} onChange={event => setImageAlt(event.target.value)} placeholder={name || "Describe the main image"} maxLength={200} disabled={disabled} aria-describedby={`${id}-alt-hint ${id}-defaults`} />
        </label>
        <p className={hintClass} id={`${id}-alt-hint`}>Describe the main image for people using screen readers.</p>
      </div>
    </div>
    {category ? <details className="seo-preview-disclosure"><summary><Globe size={15} aria-hidden="true" /><span>Search appearance preview</span><ChevronDown size={15} aria-hidden="true" /></summary>{preview}{previewNote}</details> : <>{preview}{previewNote}</>}
  </div>;
}
