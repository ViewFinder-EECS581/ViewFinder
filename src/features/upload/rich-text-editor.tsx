/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/rich-text-editor.tsx
 * Description: A Tiptap-based rich text field with a formatting toolbar (bold, italic, lists, links) for the viewpoint description. It emits the document as JSON on every edit.
 * Inputs: props value (Tiptap JSONContent for the current document) and onChange (callback receiving the updated JSONContent).
 * Outputs: Renders a toolbar and an editable textbox; calls onChange with the full JSON document after each edit. Exports the JSONContent type.
 * Author: Ibaad Khatib
 * Collaborators: Alice Mungamuri
 * Other sources: Claude Code (AI assistant), Tiptap documentation, Lucide icons documentation
 * Creation date: 2026-11-19
 */

"use client";

import { useEditor, EditorContent, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Bold, Italic, List, ListOrdered, Link as LinkIcon } from "lucide-react";

// Re-export the JSON content type so the upload form can import it from this module.
export type { JSONContent } from "@tiptap/react";

// Block: props type. value is the editor JSON, onChange receives each new version of the document.
type RichTextEditorProps = {
  // Current document in Tiptap JSON form; the parent owns the value and this field only displays it.
  value: JSONContent;
  // Called with the full updated document after each edit, so the parent state stays in sync.
  onChange: (value: JSONContent) => void;
};

// Block: the rich text field; wires up the Tiptap editor, the toolbar buttons and the textbox.
export function RichTextEditor({ value, onChange }: RichTextEditorProps) {
  // Block: editor instance with starter formatting, safe links, the initial JSON and an update hook.
  const editor = useEditor({
    // Render on the client only so server HTML and the client editor do not produce a hydration mismatch.
    immediatelyRender: false,
    extensions: [
      // StarterKit supplies paragraphs, bold, italic, bullet lists and ordered lists.
      StarterKit,
      Link.configure({
        // Clicking link text should move the cursor, not navigate away from the form.
        openOnClick: false,
        // Only http, https and mailto links are accepted; this blocks javascript: and other unsafe schemes.
        isAllowedUri: (url) => /^https?:\/\/|^mailto:/i.test(url),
      }),
    ],
    // Start from the JSON the parent holds, so the editor shows the current description on mount.
    content: value,
    // Block: DOM attributes for the editable area, giving it the textbox role and a Description label.
    editorProps: {
      attributes: {
        // Class hook for the rich text styles in the global stylesheet.
        class: "rich-text-editor-content",
        // Role plus label lets screen readers announce this as a multi-line Description textbox.
        role: "textbox",
        // Accessible name for the textbox, read out by screen readers when focus enters it.
        "aria-label": "Description",
        // Tells assistive technology that Enter adds new lines inside this textbox.
        "aria-multiline": "true",
        // Points at the upload form's field error. Tiptap sets attributes once,
        // so it is always present; an id with no matching element is ignored.
        "aria-describedby": "description-error",
      },
    },
    // Block: fires on every edit and hands the full JSON document to the parent.
    onUpdate: ({ editor: currentEditor }) => {
      // Pass the latest document up so the upload form always holds the current description.
      onChange(currentEditor.getJSON());
    },
  });

  // Block: toolbar Add link handler; asks for a URL and applies or removes a link on the selection.
  function setLink() {
    // Do nothing until the editor has mounted, since there is no instance to change before then.
    if (!editor) return;
    // Read the href of the link under the cursor so the prompt can show it for editing.
    const previous = editor.getAttributes("link").href as string | undefined;
    // Ask for a URL, pre-filled with the existing link or https:// when there is none.
    const url = window.prompt("Link URL", previous ?? "https://");
    // Cancel was pressed, so leave the selection and any existing link untouched.
    if (url === null) return;
    // Empty input means the user wants the link removed from the selection.
    if (!url.trim()) {
      // Remove the link mark from the selection and stop; focus returns to the editor.
      editor.chain().focus().unsetLink().run();
      return;
    }
    // Reject anything other than http, https or mailto before it reaches the editor.
    if (!/^https?:\/\/|^mailto:/i.test(url.trim())) {
      // Tell the user why the link was refused instead of silently dropping it.
      window.alert("Use an http://, https://, or mailto: link.");
      return;
    }
    // Extend the selection over the whole existing link, then apply the new URL to it.
    editor.chain().focus().extendMarkRange("link").setLink({
      // Store the trimmed URL so stray spaces are not saved inside the link.
      href: url.trim(),
      // Open the link in a new tab so readers keep their place on the viewpoint page.
      target: "_blank",
      // Stops the new tab from reaching back into this window (reverse tabnabbing).
      rel: "noopener noreferrer",
    }).run();
  }

  // Block: formatting toolbar; buttons stay disabled until the editor instance exists.
  return (
    <div className="rich-text-editor">
      {/* Toolbar container, named Description formatting so assistive technology can identify it. */}
      <div className="rich-text-toolbar" role="toolbar" aria-label="Description formatting">
        {/* Block: Bold toggle button for the current selection. */}
        <button
          type="button"
          aria-label="Bold"
          // Reports the bold state to assistive technology so pressed and unpressed is announced.
          aria-pressed={editor?.isActive("bold") ?? false}
          // Disabled until Tiptap mounts so a click cannot run against a missing editor.
          disabled={!editor}
          // Toggle bold on the selection, then return focus to the editor.
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold size={16} aria-hidden="true" />
        </button>
        {/* Block: Italic toggle button for the current selection. */}
        <button
          type="button"
          aria-label="Italic"
          // Reports whether italic is active at the cursor to assistive technology.
          aria-pressed={editor?.isActive("italic") ?? false}
          // Disabled until the editor exists, same as the other buttons.
          disabled={!editor}
          // Toggle italic on the selection and return focus to the editor.
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic size={16} aria-hidden="true" />
        </button>
        {/* Block: Bulleted list toggle button. */}
        <button
          type="button"
          aria-label="Bulleted list"
          // Reports whether the cursor is inside a bullet list.
          aria-pressed={editor?.isActive("bulletList") ?? false}
          // Disabled until the editor exists.
          disabled={!editor}
          // Turn the current paragraphs into a bullet list, or back into paragraphs.
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List size={16} aria-hidden="true" />
        </button>
        {/* Block: Numbered list toggle button. */}
        <button
          type="button"
          aria-label="Numbered list"
          // Reports whether the cursor is inside a numbered list.
          aria-pressed={editor?.isActive("orderedList") ?? false}
          // Disabled until the editor exists.
          disabled={!editor}
          // Turn the current paragraphs into a numbered list, or back into paragraphs.
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={16} aria-hidden="true" />
        </button>
        {/* Block: Add link button, opens the URL prompt for the current selection. */}
        <button
          type="button"
          aria-label="Add link"
          // Shows as pressed while the cursor is inside a link.
          aria-pressed={editor?.isActive("link") ?? false}
          // Disabled until the editor exists.
          disabled={!editor}
          // Open the URL prompt and apply or remove the link.
          onClick={setLink}
        >
          <LinkIcon size={16} aria-hidden="true" />
        </button>
      </div>
      {/* Block: the editable area; Tiptap renders the document content inside this element. */}
      <EditorContent editor={editor} />
    </div>
  );
}
