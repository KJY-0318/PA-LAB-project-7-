import { useState } from "react";
import { classifyPhotoNode, photoPlaceholder } from "../domain/photoReason";
import { findPhotoByMediaId, validateRichDoc } from "../domain/richDoc";

function markStyle(marks) {
  const style = {};
  const className = [];
  for (const mark of marks || []) {
    if (mark.type === "bold") className.push("font-bold");
    if (mark.type === "italic") className.push("italic");
    if (mark.type === "underline") className.push("underline");
    if (mark.type === "textStyle") {
      if (mark.attrs.color) style.color = mark.attrs.color;
      if (mark.attrs.fontSize) style.fontSize = mark.attrs.fontSize;
    }
  }
  return { className: className.join(" "), style };
}

function Inline({ nodes, photos, onOpen, photoState, photoReason, onRetryPhotos }) {
  return (nodes || []).map((node, index) => {
    if (node.type === "text") {
      const look = markStyle(node.marks);
      return (
        <span key={index} className={look.className} style={look.style}>
          {node.text}
        </span>
      );
    }
    if (node.type === "hardBreak") return <br key={index} />;
    if (node.type === "image") return <DocImage key={index} attrs={node.attrs} photos={photos} onOpen={onOpen} photoState={photoState} photoReason={photoReason} onRetryPhotos={onRetryPhotos} />;
    return null;
  });
}

function DocImage({ attrs, photos, onOpen, photoState, photoReason, onRetryPhotos }) {
  const photo = findPhotoByMediaId(photos, attrs.mediaId);
  const [imgFailed, setImgFailed] = useState(false);
  const reason = classifyPhotoNode({
    status: photoState,
    reason: photoReason,
    file: photo,
    photos,
    mediaId: attrs.mediaId,
    imgFailed,
  });
  if (!photo || imgFailed) {
    return (
      <p className="my-3 rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-600">
        {photoPlaceholder(reason, { dev: import.meta.env.DEV })}
        {reason !== "loading" && onRetryPhotos ? (
          <button type="button" className="ml-2 min-h-11 rounded-md border border-slate-300 px-3 text-navy-900" onClick={() => { setImgFailed(false); onRetryPhotos(); }}>다시 불러오기</button>
        ) : null}
      </p>
    );
  }
  return (
    <figure className="my-4" style={{ width: `${attrs.width}%`, maxWidth: "100%" }}>
      <button type="button" className="block w-full" onClick={() => onOpen(photo)}>
        <img src={photo.url} alt={attrs.caption || photo.caption || "본문 사진"} className="max-h-[70vh] w-full rounded-lg border border-slate-200 object-contain" onError={() => setImgFailed(true)} />
      </button>
      {attrs.caption ? <figcaption className="mt-2 text-sm leading-[1.6] text-slate-700">{attrs.caption}</figcaption> : null}
    </figure>
  );
}

function Blocks({ nodes, photos, onOpen, photoState, photoReason, onRetryPhotos }) {
  return (nodes || []).map((node, index) => {
    if (node.type === "paragraph") {
      return (
        <p key={index} className="whitespace-pre-wrap text-[17px] leading-[1.8] text-slate-900 sm:text-[18px]">
          <Inline nodes={node.content} photos={photos} onOpen={onOpen} photoState={photoState} photoReason={photoReason} onRetryPhotos={onRetryPhotos} />
        </p>
      );
    }
    if (node.type === "heading") {
      const Tag = node.attrs.level === 3 ? "h3" : "h2";
      return (
        <Tag key={index} className="mt-4 text-[1.15rem] font-bold leading-snug text-navy-950">
          <Inline nodes={node.content} photos={photos} onOpen={onOpen} photoState={photoState} photoReason={photoReason} onRetryPhotos={onRetryPhotos} />
        </Tag>
      );
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      const Tag = node.type === "orderedList" ? "ol" : "ul";
      return (
        <Tag key={index} className={`my-3 space-y-1 pl-6 text-[17px] leading-[1.8] text-slate-900 sm:text-[18px] ${node.type === "orderedList" ? "list-decimal" : "list-disc"}`}>
          {node.content.map((item, itemIndex) => (
            <li key={itemIndex}>
              <Blocks nodes={item.content} photos={photos} onOpen={onOpen} photoState={photoState} photoReason={photoReason} onRetryPhotos={onRetryPhotos} />
            </li>
          ))}
        </Tag>
      );
    }
    return null;
  });
}

export function RichDocView({ doc, photos, mode = "stored", photoState, photoReason, onRetryPhotos }) {
  const parsed = validateRichDoc(doc, mode);
  const [open, setOpen] = useState(null);
  if (!parsed.ok) return null;
  return (
    <div className="space-y-3">
      <Blocks nodes={parsed.doc.content} photos={photos} onOpen={setOpen} photoState={photoState} photoReason={photoReason} onRetryPhotos={onRetryPhotos} />
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/80 p-4" role="dialog" aria-modal="true">
          <button type="button" className="absolute right-4 top-4 rounded-md bg-white px-3 py-2 text-sm text-navy-900" onClick={() => setOpen(null)}>
            닫기
          </button>
          <figure className="max-h-full max-w-4xl">
            <img src={open.url} alt={open.caption || "확대 사진"} className="max-h-[80vh] w-full object-contain" />
            {open.caption ? <figcaption className="mt-3 text-center text-sm text-white">{open.caption}</figcaption> : null}
          </figure>
        </div>
      ) : null}
    </div>
  );
}
