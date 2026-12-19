import { Extension, Node, mergeAttributes } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { Fragment } from "@tiptap/pm/model";
import { NodeSelection, Plugin } from "@tiptap/pm/state";
import Color from "@tiptap/extension-color";
import TextStyle from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor } from "@tiptap/react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { collectMediaIds, mediaKey } from "../domain/richDoc.js";
import { editorKeyboardInset } from "../domain/editorKeyboard.js";
import { classifyPhotoNode, photoPlaceholder } from "../domain/photoReason.js";
import { createClientMediaId, localImageError, photoBudgetError } from "../domain/editorPhotos.js";
import { splitUnified, unifiedFromFields, WRITING_SECTIONS } from "../domain/tiptapDoc.js";
import { compressImage } from "../lib/postMedia.js";
import { getPhotoSnapshot, publishPhotoCatalog, subscribePhotoStore } from "../lib/photoStore.js";
import { RichDocView } from "./RichDocView";

const COLORS = [
  { id: "ink", label: "기본", value: "#0f172a" },
  { id: "navy", label: "남색", value: "#0b1f3a" },
  { id: "blue", label: "파랑", value: "#1558b0" },
  { id: "red", label: "빨강", value: "#9f1239" },
];

const FontSize = Extension.create({
  name: "fontSize",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => (attributes.fontSize ? { style: `font-size: ${attributes.fontSize}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize: (fontSize) => ({ chain }) => chain().setMark("textStyle", { fontSize }).run(),
      unsetFontSize: () => ({ chain }) => chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

const InlinePhoto = Node.create({
  name: "image",
  inline: true,
  group: "inline",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      mediaId: { default: null },
      caption: { default: "" },
      width: { default: 100 },
    };
  },
  addStorage() {
    return { files: new Map() };
  },
  parseHTML() {
    return [{ tag: "span[data-media-id]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes({ "data-media-id": HTMLAttributes.mediaId })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(PhotoNodeView);
  },
});

function keepSelection(event) {
  event.preventDefault();
}

function Glyph({ children }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function IconButton({ label, active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={keepSelection}
      onClick={onClick}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-navy-900 hover:bg-slate-100 disabled:opacity-40 ${active ? "bg-navy-900 text-white hover:bg-navy-900" : ""}`}
    >
      {children}
    </button>
  );
}

function MenuButton({ label, value, open, onToggle, children }) {
  return (
    <div className="relative">
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={open}
        onMouseDown={keepSelection}
        onClick={onToggle}
        className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-navy-900 hover:bg-slate-100"
      >
        <span>{value}</span>
        <Glyph><path d="M6 9l6 6 6-6" /></Glyph>
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-30 mt-1 min-w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg" onMouseDown={keepSelection}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({ active, onClick, children }) {
  return (
    <button type="button" onMouseDown={keepSelection} onClick={onClick} className={`flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm text-navy-900 hover:bg-slate-100 ${active ? "bg-slate-100 font-semibold" : ""}`}>
      {children}
    </button>
  );
}

const PHOTO_SIZES = [
  { id: "small", label: "작게", value: 30 },
  { id: "medium", label: "보통", value: 50 },
  { id: "large", label: "크게", value: 75 },
  { id: "full", label: "최대", value: 100 },
];

function imageContext(doc, pos) {
  const image = doc.nodeAt(pos);
  if (!image || image.type.name !== "image") return null;
  const $pos = doc.resolve(pos);
  let blockDepth = $pos.depth;
  while (blockDepth > 0 && !$pos.node(blockDepth).isTextblock) blockDepth -= 1;
  if (!blockDepth) return null;
  let sectionDepth = blockDepth;
  while (sectionDepth > 0 && $pos.node(sectionDepth).type.name !== "writingSection") sectionDepth -= 1;
  if (!sectionDepth) return null;
  const blockStart = $pos.before(blockDepth);
  const inline = [];
  $pos.node(blockDepth).forEach((child, offset) => {
    if (child.type.name === "image") inline.push(blockStart + 1 + offset);
  });
  const indexInBlock = inline.indexOf(pos);
  const section = $pos.node(sectionDepth);
  const sectionStart = $pos.before(sectionDepth);
  const blocks = [];
  let blockIndex = -1;
  section.forEach((child, offset) => {
    const childPos = sectionStart + 1 + offset;
    blocks.push({ pos: childPos, node: child });
    if (childPos === blockStart) blockIndex = blocks.length - 1;
  });
  const previousBlock = blocks.slice(0, blockIndex).reverse().find((block) => block.node.isTextblock);
  const nextBlock = blocks.slice(blockIndex + 1).find((block) => block.node.isTextblock);
  return {
    image,
    indexInBlock,
    inline,
    previousBlock,
    nextBlock,
    canUp: indexInBlock > 0 || Boolean(previousBlock),
    canDown: (indexInBlock >= 0 && indexInBlock < inline.length - 1) || Boolean(nextBlock),
  };
}

function keepCaretVisible(view) {
  if (!view || view.isDestroyed) return;
  let coords;
  try {
    coords = view.coordsAtPos(view.state.selection.head);
  } catch {
    return;
  }
  if (!coords) return;
  const viewport = window.visualViewport;
  const menu = document.querySelector("[data-editor-menu]")?.getBoundingClientRect();
  const top = Math.max(viewport ? viewport.offsetTop : 0, menu?.bottom || 0);
  const bottom = (viewport ? viewport.offsetTop : 0) + (viewport ? viewport.height : window.innerHeight);
  const tallLine = coords.bottom - coords.top > 80;
  if (coords.bottom > bottom - 20) window.scrollBy(0, coords.bottom - (bottom - 28));
  else if (!tallLine && coords.top < top + 12) window.scrollBy(0, coords.top - (top + 12));
}

function movePhoto(editor, getPos, direction) {
  const current = editor?.isDestroyed ? document.querySelector(".ProseMirror")?.editor : editor;
  if (!current || current.isDestroyed) return;
  const pos = getPos?.();
  const ctx = pos == null ? null : imageContext(current.state.doc, pos);
  if (!ctx || (direction < 0 && !ctx.canUp) || (direction > 0 && !ctx.canDown)) return;
  let target = null;
  if (direction < 0 && ctx.indexInBlock > 0) target = ctx.inline[ctx.indexInBlock - 1];
  else if (direction > 0 && ctx.indexInBlock < ctx.inline.length - 1) {
    const nextPos = ctx.inline[ctx.indexInBlock + 1];
    target = nextPos + current.state.doc.nodeAt(nextPos).nodeSize;
  } else if (direction < 0) target = ctx.previousBlock.pos + 1 + ctx.previousBlock.node.content.size;
  else target = ctx.nextBlock.pos + 1;
  let tr = current.state.tr.delete(pos, pos + ctx.image.nodeSize);
  const insertAt = tr.mapping.map(target);
  tr = tr.insert(insertAt, ctx.image);
  tr.setSelection(NodeSelection.create(tr.doc, insertAt));
  current.view.dispatch(tr.scrollIntoView());
}

const PhotoFilesContext = createContext({ files: new Map(), status: "ready", locked: false });

function storedFile(files, mediaId) {
  if (!files) return null;
  if (files.has(mediaId)) return files.get(mediaId);
  const wanted = mediaKey(mediaId);
  for (const [key, value] of files.entries()) {
    if (mediaKey(key) === wanted) return value;
  }
  return null;
}

function attachExistingPhotos(editor, photos, files) {
  if (!editor || editor.isDestroyed) return;
  editor.storage.image.files = files;
  for (const photo of photos || []) {
    if (photo?.id && photo.url) files.set(photo.id, { id: photo.id, url: photo.url, caption: photo.caption || "" });
  }
  const placed = placedMediaIds(editor.state.doc);
  const missing = (photos || []).filter((photo) => photo?.id && photo.url && !placed.has(photo.id) && ![...placed].some((id) => mediaKey(id) === mediaKey(photo.id)));
  if (missing.length) {
    let at = null;
    editor.state.doc.forEach((node, offset) => {
      if (node.type.name === "writingSection" && node.attrs.sectionKey === "content") {
        at = imageInsertPos(editor.state.doc, offset + node.nodeSize - 1);
      }
    });
    const nodes = missing
      .map((photo) => editor.schema.nodes.image.create({ mediaId: photo.id, caption: photo.caption || "", width: 100 }))
      .filter(Boolean);
    if (at != null && nodes.length) {
      try {
        editor.view.dispatch(editor.state.tr.insert(at, Fragment.from(nodes)));
      } catch {
        return;
      }
    }
  }
  try {
    editor.view.dispatch(editor.state.tr.setMeta("photos", Date.now()));
  } catch {
    return;
  }
}

function PhotoNodeView({ node, selected, updateAttributes, editor, getPos, deleteNode }) {
  const catalog = useSyncExternalStore(subscribePhotoStore, getPhotoSnapshot);
  const contextCatalog = useContext(PhotoFilesContext);
  const file = storedFile(catalog.files, node.attrs.mediaId) || storedFile(contextCatalog.files, node.attrs.mediaId) || storedFile(editor.storage.image?.files, node.attrs.mediaId);
  const [imgFailed, setImgFailed] = useState(false);
  const reason = classifyPhotoNode({
    status: catalog.status || contextCatalog.status,
    reason: catalog.reason,
    file,
    photos: catalog.photos,
    mediaId: node.attrs.mediaId,
    imgFailed,
  });
  const [caption, setCaption] = useState(node.attrs.caption || "");
  useEffect(() => setCaption(node.attrs.caption || ""), [node.attrs.caption]);
  const width = Number(node.attrs.width) || 100;
  const move = imageContext(editor.state.doc, getPos?.());
  function keepPhotoSelected() {
    const pos = getPos?.();
    if (pos == null) return;
    requestAnimationFrame(() => {
      const current = editor.isDestroyed ? document.querySelector(".ProseMirror")?.editor : editor;
      if (current && !current.isDestroyed) current.commands.setNodeSelection(pos);
    });
  }
  function setSize(value) {
    updateAttributes({ width: value });
    keepPhotoSelected();
  }
  function startResize(event) {
    event.preventDefault();
    event.stopPropagation();
    const column = event.currentTarget.closest("section")?.querySelector(".min-h-16");
    const parentWidth = column?.getBoundingClientRect().width || 1;
    const startX = event.clientX;
    function drag(moveEvent) {
      const next = Math.round(Math.min(100, Math.max(30, width + ((moveEvent.clientX - startX) / parentWidth) * 100)));
      updateAttributes({ width: next });
    }
    function stop() {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", stop);
    }
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", stop);
  }
  return (
    <NodeViewWrapper as="span" className="my-2 inline-block max-w-full align-top" style={{ width: `${width}%` }} data-drag-handle data-photo-width={width}>
      <span className={`relative block rounded-lg bg-slate-50 p-1 ${selected ? "ring-2 ring-navy-900" : ""}`}>
        {file?.url && !imgFailed ? (
          <img src={file.url} alt={caption || "본문 사진"} className="h-auto max-h-80 w-full rounded-md object-contain" draggable={false} onError={() => setImgFailed(true)} />
        ) : (
          <span className="block rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-600">
            {photoPlaceholder(reason, { dev: import.meta.env.DEV })}
          </span>
        )}
        {contextCatalog.locked ? null : <button type="button" aria-label="사진 크기 드래그" className="absolute bottom-2 right-2 hidden h-8 w-8 cursor-nwse-resize rounded-md border border-slate-300 bg-white sm:block" onPointerDown={startResize} />}
        {selected ? (
          <span className="mt-2 block space-y-2" contentEditable={false}>
            <span className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-sm text-navy-900">사진 크기 {width}%</span>
              {PHOTO_SIZES.map((size) => (
                <button key={size.id} type="button" aria-label={`사진 크기 ${size.label} ${size.value}%`} aria-pressed={width === size.value} disabled={contextCatalog.locked} className={`min-h-11 rounded-md px-2 text-sm ${width === size.value ? "bg-navy-900 text-white" : "border border-slate-300 text-navy-900"} disabled:opacity-40`} onMouseDown={keepSelection} onClick={() => setSize(size.value)}>{size.label}</button>
              ))}
            </span>
            <input
              className="w-full rounded-md border border-slate-300 px-2 py-2 text-base"
              value={caption}
              maxLength={200}
              placeholder="사진 설명"
              onMouseDown={(event) => event.stopPropagation()}
              onChange={(event) => setCaption(event.target.value)}
              onBlur={(event) => updateAttributes({ caption: event.target.value.slice(0, 200) })}
            />
            <span className="flex items-center gap-1">
              <button type="button" aria-label="위로 이동" disabled={contextCatalog.locked || !move?.canUp} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-slate-300 disabled:opacity-40" onMouseDown={keepSelection} onClick={() => movePhoto(editor, getPos, -1)}>
                <Glyph><path d="M12 19V5M6 11l6-6 6 6" /></Glyph>
              </button>
              <button type="button" aria-label="아래로 이동" disabled={contextCatalog.locked || !move?.canDown} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-slate-300 disabled:opacity-40" onMouseDown={keepSelection} onClick={() => movePhoto(editor, getPos, 1)}>
                <Glyph><path d="M12 5v14M6 13l6 6 6-6" /></Glyph>
              </button>
              <button type="button" aria-label="사진 삭제" disabled={contextCatalog.locked} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-red-800 disabled:opacity-40" onMouseDown={keepSelection} onClick={() => deleteNode()}>
                <Glyph><path d="M4 7h16M9 7l1 12h4l1-12M10 4h4" /></Glyph>
              </button>
            </span>
          </span>
        ) : caption ? <span className="mt-1 block text-sm text-slate-600">{caption}</span> : null}
      </span>
    </NodeViewWrapper>
  );
}

const SECTION_ORDER = WRITING_SECTIONS.map((section) => section.key).join(",");

const UnifiedDocument = Document.extend({
  content: "writingSection+",
});

const WritingSection = Node.create({
  name: "writingSection",
  group: "block",
  content: "(paragraph | heading | bulletList | orderedList)+",
  defining: true,
  isolating: true,
  draggable: false,
  selectable: false,
  addAttributes() {
    return { sectionKey: { default: "content" } };
  },
  parseHTML() {
    return [{ tag: "section[data-section-key]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["section", mergeAttributes(HTMLAttributes, { "data-section-key": HTMLAttributes.sectionKey }), 0];
  },
  addNodeView() {
    return ({ node }) => {
      const meta = WRITING_SECTIONS.find((section) => section.key === node.attrs.sectionKey) || WRITING_SECTIONS[0];
      const dom = document.createElement("section");
      dom.id = `section-${node.attrs.sectionKey === "content" ? "content" : node.attrs.sectionKey}`;
      dom.className = "border-t border-slate-200 px-3 py-4 first:border-t-0";
      const head = document.createElement("div");
      head.contentEditable = "false";
      head.className = "mb-2";
      const title = document.createElement("p");
      title.className = "text-base font-bold text-navy-950";
      title.textContent = meta.title;
      const flag = document.createElement("span");
      flag.className = "ml-2 text-sm font-medium text-slate-500";
      flag.textContent = meta.required ? "필수" : "선택";
      title.append(flag);
      const hint = document.createElement("p");
      hint.className = "mt-1 text-sm leading-[1.6] text-slate-600";
      hint.textContent = meta.hint;
      head.append(title, hint);
      const contentDOM = document.createElement("div");
      contentDOM.className = "min-h-16";
      dom.append(head, contentDOM);
      return {
        dom,
        contentDOM,
        update: (updated) => updated.type.name === "writingSection" && updated.attrs.sectionKey === node.attrs.sectionKey,
      };
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        filterTransaction(transaction) {
          if (!transaction.docChanged) return true;
          const keys = [];
          transaction.doc.forEach((node) => {
            if (node.type.name === "writingSection") keys.push(node.attrs.sectionKey);
          });
          return keys.join(",") === SECTION_ORDER;
        },
      }),
    ];
  },
});

function imageFiles(list) {
  return [...(list || [])].filter((file) => file && typeof file.size === "number");
}

function imageInsertPos(doc, preferred) {
  const pos = Math.max(0, Math.min(Number.isFinite(preferred) ? preferred : 0, doc.content.size));
  let sectionStart = 0;
  let sectionEnd = doc.content.size;
  let foundSection = false;
  doc.forEach((node, offset) => {
    const end = offset + node.nodeSize;
    if (node.type.name === "writingSection" && pos >= offset && pos <= end) {
      sectionStart = offset;
      sectionEnd = end;
      foundSection = true;
    }
  });
  if (!foundSection) {
    const first = doc.firstChild;
    if (!first) return null;
    sectionStart = 0;
    sectionEnd = first.nodeSize;
  }
  let inside = null;
  let fallback = null;
  doc.nodesBetween(sectionStart, sectionEnd, (node, offset) => {
    if (!node.isTextblock) return;
    const start = offset + 1;
    const end = offset + node.content.size + 1;
    fallback = end;
    if (pos >= offset && pos <= offset + node.nodeSize) inside = Math.max(start, Math.min(pos, end));
  });
  return inside ?? fallback;
}

function insertImageNode(editor, preferred, attrs) {
  const at = imageInsertPos(editor.state.doc, preferred);
  const type = editor.schema.nodes.image;
  if (at == null || !type) return false;
  const next = editor.state.tr.insert(at, type.create(attrs));
  const keys = [];
  next.doc.forEach((node) => {
    if (node.type.name === "writingSection") keys.push(node.attrs.sectionKey);
  });
  if (keys.join(",") !== SECTION_ORDER) return false;
  const before = editor.state.doc;
  editor.view.dispatch(next);
  return editor.state.doc !== before;
}

function placedMediaIds(doc) {
  const ids = new Set();
  doc.descendants((node) => {
    if (node.type.name === "image" && node.attrs.mediaId) ids.add(node.attrs.mediaId);
  });
  return ids;
}

export function RichTextEditor({ initialFields, initialDocs, existingPhotos = [], restoreFiles = [], onChange, onReady, takenSlots = 0, photoStatus = "ready", photoReason = "", photoLocked = false, onRetryPhotos, onSaveDraft, onLoadDraft, canLoadDraft = false, onDeleteDraft, canDeleteDraft = false, previewSignal = 0 }) {
  const filesRef = useRef(new Map());
  const restoreFilesRef = useRef(restoreFiles);
  restoreFilesRef.current = restoreFiles;
  const editorRef = useRef(null);
  const takenRef = useRef(takenSlots);
  const onChangeRef = useRef(onChange);
  takenRef.current = takenSlots;
  onChangeRef.current = onChange;
  const [preview, setPreview] = useState(() => splitUnified(unifiedFromFields(initialFields, initialDocs)).sections);
  const [previews, setPreviews] = useState([]);
  const [note, setNote] = useState("");
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [menu, setMenu] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileInput = useRef(null);
  const cursorRef = useRef(null);
  const [photoTick, setPhotoTick] = useState(0);

  useEffect(() => () => {
    for (const item of filesRef.current.values()) {
      if (String(item.url || "").startsWith("blob:")) URL.revokeObjectURL(item.url);
    }
    filesRef.current.clear();
  }, []);

  useEffect(() => {
    attachExistingPhotos(editorRef.current, existingPhotos, filesRef.current);
    publishPhotoCatalog({ files: filesRef.current, photos: existingPhotos, status: photoStatus, reason: photoReason });
    setPhotoTick((tick) => tick + 1);
  }, [existingPhotos, photoStatus, photoReason]);

  const photoValue = useMemo(
    () => ({ files: filesRef.current, status: photoStatus, locked: photoLocked, tick: photoTick }),
    [existingPhotos, photoStatus, photoLocked, photoTick],
  );

  function publish(current) {
    const parts = splitUnified(current.getJSON());
    const photos = WRITING_SECTIONS.flatMap((section) => collectMediaIds(parts.sections[section.field].doc))
      .map((id) => storedFile(filesRef.current, id))
      .filter((item) => item?.url)
      .map((item) => ({ id: item.id, url: item.url }));
    setPreview(parts.sections);
    setPreviews(photos);
    onChangeRef.current({
      content: parts.sections.content.text,
      preparationProcess: parts.sections.preparationProcess.text,
      difficulties: parts.sections.difficulties.text,
      adviceToJuniors: parts.sections.adviceToJuniors.text,
      docs: {
        contentDoc: parts.sections.content.doc,
        preparationDoc: parts.sections.preparationProcess.doc,
        difficultiesDoc: parts.sections.difficulties.doc,
        adviceDoc: parts.sections.adviceToJuniors.doc,
      },
      blocksSave: parts.blocksSave,
    });
  }

  function liveEditor() {
    const domEditor = document.querySelector(".ProseMirror")?.editor;
    if (domEditor && !domEditor.isDestroyed) return domEditor;
    if (editor && !editor.isDestroyed) return editor;
    if (editorRef.current && !editorRef.current.isDestroyed) return editorRef.current;
    return null;
  }

  async function addFiles(list, pos) {
    const current = liveEditor();
    const files = imageFiles(list);
    if (photoLocked) {
      setNote("기존 사진을 확인한 뒤에 사진을 바꾸거나 추가할 수 있습니다.");
      return;
    }
    if (!current) {
      setNote("편집기가 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (!files.length) {
      setNote("선택한 파일에서 사진(JPG, PNG, WebP)을 찾지 못했습니다.");
      return;
    }
    setNote("");
    let used = takenRef.current + splitUnified(current.getJSON()).imageCount;
    for (const file of files) {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const budget = photoBudgetError(used, 1);
      const invalid = localImageError(file, head, used + 1);
      if (budget || invalid) {
        setNote(budget || invalid);
        break;
      }
      try {
        const blob = await compressImage(file);
        const id = createClientMediaId();
        const url = URL.createObjectURL(blob);
        filesRef.current.set(id, { id, blob, url });
        publishPhotoCatalog({ files: filesRef.current, photos: existingPhotos, status: photoStatus, reason: photoReason });
        const inserted = insertImageNode(current, pos ?? cursorRef.current ?? current.state.selection.from, { mediaId: id, caption: "", width: 100 });
        if (!inserted) {
          URL.revokeObjectURL(url);
          filesRef.current.delete(id);
          setNote("사진을 본문에 넣지 못했습니다. 글을 입력할 칸을 클릭한 뒤 다시 시도해 주세요.");
          break;
        }
        used += 1;
      } catch (err) {
        setNote(err?.message || "사진을 추가하지 못했습니다.");
        break;
      }
    }
  }

  const editor = useEditor({
    extensions: [
      UnifiedDocument,
      StarterKit.configure({
        document: false,
        heading: { levels: [2, 3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        strike: false,
        horizontalRule: false,
      }),
      Underline,
      TextStyle,
      Color.configure({ types: ["textStyle"] }),
      FontSize,
      InlinePhoto,
      WritingSection,
    ],
    content: unifiedFromFields(initialFields, initialDocs),
    editorProps: {
      attributes: {
        class: "text-[17px] leading-[1.8] text-slate-900 outline-none sm:text-[18px]",
        lang: "ko",
      },
      handleScrollToSelection(view) {
        if (!window.matchMedia("(max-width: 767px)").matches) return false;
        requestAnimationFrame(() => keepCaretVisible(view));
        return true;
      },
      transformPastedHTML(html) {
        return String(html || "")
          .replace(/<script[\s\S]*?<\/script>/gi, "")
          .replace(/<style[\s\S]*?<\/style>/gi, "")
          .replace(/\son\w+="[^"]*"/gi, "")
          .replace(/\son\w+='[^']*'/gi, "")
          .replace(/javascript:/gi, "")
          .replace(/<img\b[^>]*>/gi, "")
          .replace(/<\/?(iframe|object|embed|link|meta)\b[^>]*>/gi, "");
      },
      handlePaste(_view, event) {
        const files = imageFiles(event.clipboardData?.files);
        if (!files.length) return false;
        event.preventDefault();
        addFiles(files, liveEditor()?.state.selection.from);
        return true;
      },
      handleDrop(view, event) {
        const files = imageFiles(event.dataTransfer?.files);
        if (!files.length) return false;
        const uri = event.dataTransfer?.getData("text/uri-list") || "";
        if (/^https?:/i.test(uri) && !files.length) return true;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        addFiles(files, pos ?? liveEditor()?.state.selection.from);
        return true;
      },
    },
    onCreate: ({ editor: current }) => {
      editorRef.current = current;
      for (const item of restoreFilesRef.current || []) {
        if (!item?.id || !item.blob || filesRef.current.has(item.id)) continue;
        filesRef.current.set(item.id, { id: item.id, blob: item.blob, url: URL.createObjectURL(item.blob), name: item.name || "photo" });
      }
      attachExistingPhotos(current, existingPhotos, filesRef.current);
      publishPhotoCatalog({ files: filesRef.current, photos: existingPhotos, status: photoStatus, reason: photoReason });
      onReady?.({ files: filesRef });
    },
    onSelectionUpdate: ({ editor: current }) => {
      cursorRef.current = current.state.selection.from;
    },
    onUpdate: ({ editor: current }) => publish(current),
  });

  useEffect(() => {
    if (!menu && !previewOpen) return undefined;
    function onKey(event) {
      if (event.key === "Escape") {
        setMenu("");
        setPreviewOpen(false);
      }
    }
    function onPointer(event) {
      if (!event.target.closest("[data-editor-menu]")) setMenu("");
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [menu, previewOpen]);

  useEffect(() => {
    if (!editor) return undefined;
    const onViewport = () => {
      if (editor.isDestroyed || !editor.isFocused) return;
      if (!window.matchMedia("(max-width: 767px)").matches) return;
      keepCaretVisible(editor.view);
    };
    const onTyping = () => onViewport();
    editor.on("update", onTyping);
    editor.on("selectionUpdate", onTyping);
    const viewport = window.visualViewport;
    const mobile = window.matchMedia("(max-width: 767px)");
    const syncKeyboard = () => {
      if (editor.isDestroyed) return;
      setKeyboardInset(editorKeyboardInset(editor.isFocused, mobile.matches, window.innerHeight, viewport));
      onViewport();
    };
    const clearKeyboard = () => setKeyboardInset(0);
    editor.on("focus", syncKeyboard);
    editor.on("blur", clearKeyboard);
    window.addEventListener("resize", syncKeyboard);
    viewport?.addEventListener("resize", syncKeyboard);
    syncKeyboard();
    viewport?.addEventListener("scroll", onViewport);
    return () => {
      editor.off("update", onTyping);
      editor.off("selectionUpdate", onTyping);
      editor.off("focus", syncKeyboard);
      editor.off("blur", clearKeyboard);
      window.removeEventListener("resize", syncKeyboard);
      viewport?.removeEventListener("resize", syncKeyboard);
      viewport?.removeEventListener("scroll", onViewport);
    };
  }, [editor]);

  useEffect(() => {
    if (!previewSignal) return;
    setMenu("");
    setPreviewOpen(true);
  }, [previewSignal]);

  if (!editor) return null;

  const styleLabel = editor.isActive("heading", { level: 2 }) ? "소제목" : editor.isActive("heading", { level: 3 }) ? "세부 소제목" : "본문";
  const sizeLabel = editor.getAttributes("textStyle").fontSize || "18px";
  const colorValue = editor.getAttributes("textStyle").color || COLORS[0].value;
  const listLabel = editor.isActive("bulletList") ? "글머리" : editor.isActive("orderedList") ? "번호" : "목록";
  const sizeItems = ["16px", "18px", "20px"].map((size) => (
    <MenuItem key={size} active={sizeLabel === size} onClick={() => { editor.chain().focus().setFontSize(size).run(); setMenu(""); }}>{size}</MenuItem>
  ));
  const colorItems = COLORS.map((color) => (
    <MenuItem key={color.id} active={colorValue === color.value} onClick={() => { editor.chain().focus().setColor(color.value).run(); setMenu(""); }}>
      <span className="inline-flex items-center gap-2">
        <span className="inline-block h-4 w-4 rounded-sm border border-slate-200" style={{ background: color.value }} />
        {color.label}
      </span>
    </MenuItem>
  ));
  function clearFormat() {
    editor.chain().focus().unsetAllMarks().clearNodes().unsetFontSize().run();
    setMenu("");
  }

  return (
    <PhotoFilesContext.Provider value={photoValue}>
    <div className="mt-1.5 rounded-md border border-slate-300 bg-white">
      <div data-editor-menu className="sticky top-0 z-20 flex max-h-none flex-wrap items-center gap-0.5 overflow-visible border-b border-slate-200 bg-white/95 px-1.5 py-1 sm:max-h-28">
        <IconButton label="실행 취소" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>
          <Glyph><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 110 12h-3" /></Glyph>
        </IconButton>
        <IconButton label="다시 실행" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>
          <Glyph><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 100 12h3" /></Glyph>
        </IconButton>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <IconButton label="굵게" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
          <span className="text-[16px] font-bold leading-none">B</span>
        </IconButton>
        <IconButton label="기울임" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <span className="font-serif text-[16px] italic leading-none">I</span>
        </IconButton>
        <IconButton label="밑줄" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>
          <span className="text-[16px] underline leading-none">U</span>
        </IconButton>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <MenuButton label="문단 스타일" value={styleLabel} open={menu === "style"} onToggle={() => setMenu(menu === "style" ? "" : "style")}>
          <MenuItem active={styleLabel === "본문"} onClick={() => { editor.chain().focus().setParagraph().run(); setMenu(""); }}>본문</MenuItem>
          <MenuItem active={styleLabel === "소제목"} onClick={() => { editor.chain().focus().toggleHeading({ level: 2 }).run(); setMenu(""); }}>소제목</MenuItem>
          <MenuItem active={styleLabel === "세부 소제목"} onClick={() => { editor.chain().focus().toggleHeading({ level: 3 }).run(); setMenu(""); }}>세부 소제목</MenuItem>
        </MenuButton>
        <MenuButton label="목록" value={listLabel} open={menu === "list"} onToggle={() => setMenu(menu === "list" ? "" : "list")}>
          <MenuItem active={editor.isActive("bulletList")} onClick={() => { editor.chain().focus().toggleBulletList().run(); setMenu(""); }}>글머리 기호</MenuItem>
          <MenuItem active={editor.isActive("orderedList")} onClick={() => { editor.chain().focus().toggleOrderedList().run(); setMenu(""); }}>번호 목록</MenuItem>
        </MenuButton>
        <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:inline-block" />
        <div className="hidden items-center sm:flex">
          <MenuButton label={`글자 크기 ${sizeLabel}`} value={sizeLabel.replace("px", "")} open={menu === "size"} onToggle={() => setMenu(menu === "size" ? "" : "size")}>{sizeItems}</MenuButton>
          <MenuButton label="글자 색" value="색" open={menu === "color"} onToggle={() => setMenu(menu === "color" ? "" : "color")}>{colorItems}</MenuButton>
          <IconButton label="서식 지우기" onClick={clearFormat}>
            <Glyph><path d="M4 7h16M9 7l1 12h4l1-12M10 4h4" /></Glyph>
          </IconButton>
        </div>
        <div className="sm:hidden">
          <MenuButton label="더보기" value="더보기" open={menu === "more"} onToggle={() => setMenu(menu === "more" ? "" : "more")}>
            <p className="px-3 py-1 text-xs text-slate-500">글자 크기 {sizeLabel}</p>
            {sizeItems}
            <p className="px-3 py-1 text-xs text-slate-500">글자 색</p>
            {colorItems}
            <MenuItem onClick={clearFormat}>서식 지우기</MenuItem>
          </MenuButton>
        </div>
        <div className="flex w-full basis-full flex-col gap-2 sm:ml-auto sm:w-auto sm:basis-auto sm:flex-row sm:items-center">
          <button type="button" title="사진 추가" aria-label="사진 추가" disabled={photoLocked} onMouseDown={(event) => { keepSelection(event); const current = liveEditor(); if (current) cursorRef.current = current.state.selection.from; }} onClick={() => fileInput.current?.click()} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-navy-900 px-3 text-[15px] font-medium text-white disabled:opacity-40 sm:min-h-12 sm:w-auto sm:justify-start">
            <Glyph><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.4" /><path d="M8 16l3-3 2 2 3-4 2 5" /></Glyph>
            사진 추가
          </button>
          {onSaveDraft ? (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button type="button" title="임시저장" aria-label="임시저장" onMouseDown={keepSelection} onClick={onSaveDraft} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#0D2B55] bg-white px-3 text-[15px] font-medium text-[#0D2B55] sm:min-h-12 sm:justify-start">
                임시저장
              </button>
              <button type="button" title="임시저장 불러오기" aria-label="임시저장 불러오기" disabled={!canLoadDraft} onMouseDown={keepSelection} onClick={onLoadDraft} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-dashed border-[#0D2B55] bg-[#eef4fc] px-3 text-[15px] font-medium text-[#0D2B55] disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 sm:min-h-12 sm:justify-start">
                임시저장 불러오기
              </button>
              <button type="button" title="임시저장 삭제" aria-label="임시저장 삭제" disabled={!canDeleteDraft} onMouseDown={keepSelection} onClick={onDeleteDraft} className="col-span-2 inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-[15px] font-medium text-slate-700 disabled:cursor-not-allowed disabled:text-slate-400 sm:col-span-1 sm:min-h-12 sm:justify-start">
                임시저장 삭제
              </button>
            </div>
          ) : null}
        </div>
        <input
          ref={fileInput}
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(event) => {
            addFiles(event.target.files, cursorRef.current ?? editor.state.selection.from);
            event.target.value = "";
          }}
        />
      </div>
      {note ? <p className="px-3 pt-2 text-sm text-red-800">{note}</p> : null}
      <EditorContent editor={editor} style={{ paddingBottom: keyboardInset }} />
      {previewOpen ? (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-navy-950/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="작성 내용 미리보기">
          <div className="flex h-full w-full flex-col bg-white sm:h-auto sm:max-h-[85vh] sm:max-w-3xl sm:rounded-xl sm:shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <p className="font-semibold text-navy-950">미리보기</p>
              <button type="button" className="min-h-11 rounded-md px-3 text-sm text-navy-900" onClick={() => setPreviewOpen(false)}>닫기</button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
              {WRITING_SECTIONS.map((section) => (
                <section key={section.key}>
                  <h2 className="border-b border-slate-200 pb-2 text-[1.2rem] font-bold text-navy-950">{section.title}</h2>
                  <div className="mt-3">
                    <RichDocView doc={preview[section.field]?.doc} photos={[...previews, ...existingPhotos]} mode="draft" photoState={photoStatus} photoReason={photoReason} onRetryPhotos={onRetryPhotos} />
                  </div>
                </section>
              ))}
            </div>
            <div className="border-t border-slate-200 px-4 py-3">
              <button type="button" className="min-h-11 rounded-lg bg-navy-900 px-4 text-[15px] text-white" onClick={() => setPreviewOpen(false)}>작성 화면으로 돌아가기</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
    {photoStatus === "error" && onRetryPhotos ? (
      <p className="mt-2 text-sm text-red-800">
        {photoPlaceholder(photoReason || "catalog", { dev: import.meta.env.DEV })} 이 상태로 저장하면 사진이 지워질 수 있어 저장을 막아 두었습니다.
        <button type="button" className="ml-2 min-h-11 rounded-md border border-slate-300 px-3 text-navy-900" onClick={onRetryPhotos}>사진 다시 불러오기</button>
      </p>
    ) : null}
    {import.meta.env.DEV ? (
      <p className="mt-2 text-xs text-slate-500">
        사진 상태 {photoStatus || "ready"} · 목록 {existingPhotos.length}장 · 주소 있는 사진 {existingPhotos.filter((item) => item.url).length}장
        {photoReason ? ` · ${photoReason}` : ""}
      </p>
    ) : null}
    </PhotoFilesContext.Provider>
  );
}
