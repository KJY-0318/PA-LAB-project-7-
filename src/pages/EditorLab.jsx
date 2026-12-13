import { useState } from "react";
import { RichTextEditor } from "../components/RichTextEditor";

export default function EditorLabPage() {
  const [taken, setTaken] = useState(0);
  const [plain, setPlain] = useState("");
  const [blocked, setBlocked] = useState(false);
  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold text-navy-950">편집기 확인</h1>
      <p className="mt-2 text-sm leading-[1.6] text-slate-600">
        개발 중에만 열리는 화면입니다. 서버에 글을 저장하거나 사진을 업로드하지 않습니다.
      </p>
      <label className="mt-4 block text-sm text-navy-900">
        첨부란에서 이미 고른 사진 수
        <input
          className="mt-1 w-24 rounded-md border border-slate-300 px-3 py-2"
          type="number"
          min={0}
          max={10}
          value={taken}
          onChange={(event) => setTaken(Number(event.target.value) || 0)}
        />
      </label>
      <RichTextEditor
        initialFields={{ content: "첫 줄\n둘째 줄", preparationProcess: "준비", difficulties: "", adviceToJuniors: "" }}
        takenSlots={taken}
        onChange={(parts) => {
          setPlain([parts.content, parts.preparationProcess, parts.difficulties, parts.adviceToJuniors].join(" | "));
          setBlocked(Boolean(parts.blocksSave));
        }}
      />
      <p className="mt-3 text-sm text-slate-700">일반 텍스트: {plain || "(비어 있음)"}</p>
      <p className="mt-1 text-sm text-slate-700">제출 제한: {blocked ? "적용됨" : "없음"}</p>
    </section>
  );
}
