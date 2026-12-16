export function ContentSection({ id, title, children, empty = false, emptyText = "미입력", tone = "default", compact = false, className = "" }) {
  const tones = {
    default: "border-slate-200 bg-white",
    muted: "border-slate-200 bg-slate-50",
    ai: "border-blue-200 bg-blue-50",
  };
  const surface = compact && tone === "muted" ? "border-slate-300 bg-white" : tones[tone] || tones.default;
  return (
    <section id={id} className={`scroll-mt-6 rounded-xl border ${compact ? "px-4 py-3" : "px-5 py-6 sm:px-6 sm:py-7"} ${surface} ${className}`}>
      {title ? (
        <h2 tabIndex={-1} className={`border-b font-bold leading-snug text-navy-950 outline-none ${compact ? "border-slate-300 pb-2 text-base" : "border-slate-200 pb-3 text-[1.2rem] sm:text-[1.35rem]"}`}>
          {title}
        </h2>
      ) : null}
      <div className={title ? (compact ? "mt-2" : "mt-5") : ""}>{empty ? <p className="text-[17px] leading-[1.8] text-slate-600">{emptyText}</p> : children}</div>
    </section>
  );
}

export function PreWrap({ children, className = "" }) {
  return <div className={`whitespace-pre-wrap text-[17px] leading-[1.8] text-slate-900 sm:text-[18px] ${className}`}>{children}</div>;
}
