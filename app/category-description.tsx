"use client";

import { useRef, useState } from "react";
import { Bold, Italic, Strikethrough, List, ListOrdered, Link, Unlink, ImageIcon, Table2, Code } from "lucide-react";
import { categoryDescription, categoryLink } from "../lib/category-description";
import Modal from "./modal";

export default function CategoryDescription({ initial, disabled, onChange }: { initial: string; disabled: boolean; onChange: () => void }) {
  const [html, setHtml] = useState(initial), [source, setSource] = useState(false), [error, setError] = useState("");
  const [visualHtml, setVisualHtml] = useState(() => categoryDescription(initial));
  const [insert, setInsert] = useState<"link" | "image" | null>(null), [url, setUrl] = useState("");
  const editor = useRef<HTMLDivElement>(null), selection = useRef<Range | null>(null);
  function update(value: string) { setHtml(value); onChange(); }
  function command(name: string, value?: string) {
    editor.current?.focus();
    // shortcut: execCommand is deprecated but preserves native editing history; replace when supported browsers remove it.
    document.execCommand(name, false, value);
    update(editor.current?.innerHTML ?? "");
  }
  function table(action: "add" | "row" | "column" | "remove-row" | "remove-column" | "remove") {
    if (action === "add") { command("insertHTML", "<table><tbody><tr><td>Column 1</td><td>Column 2</td></tr><tr><td>Text</td><td>Text</td></tr></tbody></table><p><br></p>"); return; }
    const anchor = window.getSelection()?.anchorNode;
    const cell = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest<HTMLTableCellElement>("td,th");
    if (!cell || !editor.current?.contains(cell)) { setError("Select a table cell before changing its rows or columns."); return; }
    const row = cell.parentElement as HTMLTableRowElement, currentTable = cell.closest("table")!;
    if (action === "remove") currentTable.remove();
    if (action === "row") { const added = currentTable.insertRow(row.rowIndex + 1); for (let index = 0; index < row.cells.length; index++) added.insertCell().textContent = "Text"; }
    if (action === "column") for (const item of Array.from(currentTable.rows)) item.insertCell(Math.min(cell.cellIndex + 1, item.cells.length)).textContent = "Text";
    if (action === "remove-row") { if (currentTable.rows.length === 1) currentTable.remove(); else row.remove(); }
    if (action === "remove-column") { const index = cell.cellIndex; if (row.cells.length === 1) currentTable.remove(); else for (const item of Array.from(currentTable.rows)) item.cells[index]?.remove(); }
    update(editor.current.innerHTML); setError("");
  }
  const tools = [
    { label: "Bold", Icon: Bold, name: "bold" }, { label: "Italic", Icon: Italic, name: "italic" }, { label: "Strikethrough", Icon: Strikethrough, name: "strikeThrough" },
    { label: "Bullet list", Icon: List, name: "insertUnorderedList" }, { label: "Numbered list", Icon: ListOrdered, name: "insertOrderedList" }, { label: "Remove link", Icon: Unlink, name: "unlink" },
  ];
  return <div className="category-description">
    <div className="category-editor-toolbar" role="toolbar" aria-label="Description formatting">
      {[1, 2, 3].map(level => <button type="button" key={level} disabled={disabled || source} aria-label={`Heading ${level}`} onMouseDown={event => event.preventDefault()} onClick={() => command("formatBlock", `h${level}`)}>H{level}</button>)}
      {tools.map(({ label, Icon, name }) => <button type="button" key={name} title={label} aria-label={label} disabled={disabled || source} onMouseDown={event => event.preventDefault()} onClick={() => command(name)}><Icon size={15} /></button>)}
      {(["link", "image"] as const).map(kind => <button type="button" key={kind} aria-label={`Insert ${kind}`} title={`Insert ${kind}`} disabled={disabled || source} onMouseDown={event => event.preventDefault()} onClick={() => { const current = window.getSelection(); selection.current = current?.rangeCount ? current.getRangeAt(0).cloneRange() : null; setUrl(""); setError(""); setInsert(kind); }}>{kind === "link" ? <Link size={15} /> : <ImageIcon size={15} />}</button>)}
      <button type="button" aria-label="Insert table" title="Insert table" disabled={disabled || source} onMouseDown={event => event.preventDefault()} onClick={() => table("add")}><Table2 size={15} /></button>
      {([['column', '+Col'], ['remove-column', '−Col'], ['row', '+Row'], ['remove-row', '−Row'], ['remove', 'Remove table']] as const).map(([action, label]) => <button type="button" key={action} disabled={disabled || source} onMouseDown={event => event.preventDefault()} onClick={() => table(action)}>{label}</button>)}
      <button type="button" className={source ? "active" : ""} aria-pressed={source} disabled={disabled} onClick={() => {
        try { if (source) { const safe = categoryDescription(html); setHtml(safe); setVisualHtml(safe); } setSource(!source); setError(""); } catch (cause) { setError(cause instanceof Error ? cause.message : "Check the description HTML."); }
      }}><Code size={15} />HTML</button>
    </div>
    {source ? <textarea aria-label="Description HTML" value={html} rows={9} maxLength={10000} disabled={disabled} onChange={event => update(event.target.value)} /> : <div key={String(source)} ref={editor} className="category-rich-text" role="textbox" aria-label="Category description" aria-multiline="true" aria-disabled={disabled} contentEditable={!disabled} suppressContentEditableWarning dangerouslySetInnerHTML={{ __html: visualHtml }} onInput={event => update(event.currentTarget.innerHTML)} onDrop={event => event.preventDefault()} onPaste={event => { event.preventDefault(); command("insertText", event.clipboardData.getData("text/plain")); }} />}
    <input type="hidden" name="description" value={html} />
    <p className="seo-hint">{html.length.toLocaleString("en-IN")}/10,000 characters</p>
    {error && !insert && <p className="bulk-error" role="alert">{error}</p>}
    {insert && <Modal title={`Insert ${insert}`} onClose={() => setInsert(null)}>
      <div className="customer-create-form"><label>URL<input value={url} onChange={event => setUrl(event.target.value)} placeholder="https://example.com" autoFocus /></label>
        {error && <p className="bulk-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button" onClick={() => setInsert(null)}>Cancel</button><button type="button" className="button primary" onClick={() => {
          try {
            categoryLink(url.trim()); editor.current?.focus();
            if (selection.current && editor.current?.contains(selection.current.commonAncestorContainer)) { const current = window.getSelection(); current?.removeAllRanges(); current?.addRange(selection.current); }
            if (insert === "link") { if (window.getSelection()?.isCollapsed) { const anchor = document.createElement("a"); anchor.setAttribute("href", url.trim()); anchor.textContent = url.trim(); command("insertHTML", anchor.outerHTML); } else command("createLink", url.trim()); }
            else command("insertImage", url.trim());
            setInsert(null); setError("");
          } catch { setError("Enter an http(s) URL or a path starting with /."); }
        }}>Insert {insert}</button></div>
      </div>
    </Modal>}
  </div>;
}
