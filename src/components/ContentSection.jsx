export function ContentSection({ title, children, empty = false, emptyText = "미입력", tone = "default", className = "" }) {
  const tones = {
    default: "border-slate-200 bg-white",
    muted: "border-slate-200 bg-slate-50",
    ai: "border-blue-100 bg-blue-50/70",
  };
  return (
    <section className={`rounded-xl border px-5 py-5 sm:px-6 ${tones[tone] || tones.default} ${className}`}>
      {title ? <h2 className="text-lg font-semibold leading-snug text-navy-900">{title}</h2> : null}
      <div className={title ? "mt-3.5" : ""}>{empty ? <p className="text-sm leading-[1.65] text-slate-500">{emptyText}</p> : children}</div>
    </section>
  );
}

export function PreWrap({ children, className = "" }) {
  return <div className={`whitespace-pre-wrap text-base leading-[1.8] text-slate-800 ${className}`}>{children}</div>;
}
