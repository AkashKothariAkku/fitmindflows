"use client";
import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Bold, Code2, Heading2, Heading3, ImageIcon, Italic, Link2, List, ListOrdered, Quote, Redo2, Undo2, Strikethrough, Minus } from "lucide-react";
import { MediaPickerModal } from "./Media";
import { mediaUrl } from "@/lib/admin/api";
import { cn } from "@/lib/admin/util";

export function RichTextEditor({ value, onChange, minHeight = 220 }: { value?: string | null; onChange: (html: string) => void; minHeight?: number }) {
  const [media, setMedia] = useState(false);
  const [source, setSource] = useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ link: { openOnClick: false } }), Image],
    content: value ?? "",
    editorProps: { attributes: { class: "prose-a", style: `min-height:${minHeight}px` } },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });
  useEffect(() => {
    if (editor && (value ?? "") !== (editor.isEmpty ? "" : editor.getHTML()) && !editor.isFocused) editor.commands.setContent(value ?? "", { emitUpdate: false });
  }, [value, editor]);
  if (!editor) return <div className="a-input" style={{ minHeight }} />;

  const B = ({ on, active, label, children }: { on: () => void; active?: boolean; label: string; children: React.ReactNode }) => (
    <button type="button" aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={on}
      className={cn("a-tool rounded p-1.5 hover:bg-[var(--hover)]", active && "bg-[var(--hover)] text-[var(--accent)]")}>{children}</button>
  );
  const setLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL (empty to remove)", prev ?? "https://");
    if (url === null) return;
    if (url === "") editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };
  return (
    <div className="a-line overflow-hidden rounded-lg a-panel">
      <div className="a-bb a-panel2 flex flex-wrap items-center gap-0.5 p-1">
        <B label="Bold" on={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")}><Bold size={15} /></B>
        <B label="Italic" on={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")}><Italic size={15} /></B>
        <B label="Strike" on={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive("strike")}><Strikethrough size={15} /></B>
        <B label="Heading 2" on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })}><Heading2 size={15} /></B>
        <B label="Heading 3" on={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive("heading", { level: 3 })}><Heading3 size={15} /></B>
        <B label="Bullet list" on={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive("bulletList")}><List size={15} /></B>
        <B label="Numbered list" on={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")}><ListOrdered size={15} /></B>
        <B label="Quote" on={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive("blockquote")}><Quote size={15} /></B>
        <B label="Divider" on={() => editor.chain().focus().setHorizontalRule().run()}><Minus size={15} /></B>
        <B label="Link" on={setLink} active={editor.isActive("link")}><Link2 size={15} /></B>
        <B label="Insert image" on={() => setMedia(true)}><ImageIcon size={15} /></B>
        <B label="Undo" on={() => editor.chain().focus().undo().run()}><Undo2 size={15} /></B>
        <B label="Redo" on={() => editor.chain().focus().redo().run()}><Redo2 size={15} /></B>
        <span className="flex-1" />
        <B label="HTML source" on={() => setSource((s) => !s)} active={source}><Code2 size={15} /></B>
      </div>
      {source
        ? <textarea className="a-input !rounded-none !border-0 font-mono text-[12px]" style={{ minHeight }} value={editor.getHTML()} onChange={(e) => { editor.commands.setContent(e.target.value, { emitUpdate: true }); }} />
        : <EditorContent editor={editor} />}
      <MediaPickerModal open={media} onClose={() => setMedia(false)} onPick={(m) => editor.chain().focus().setImage({ src: mediaUrl(m.url), alt: m.alt ?? "" }).run()} />
    </div>
  );
}
