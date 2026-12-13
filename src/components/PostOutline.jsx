import { useEffect, useId, useRef, useState } from "react";

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function moveTo(id) {
  const behavior = prefersReducedMotion() ? "auto" : "smooth";
  if (!id) {
    window.scrollTo({ top: 0, behavior });
    return;
  }
  const node = document.getElementById(id);
  if (!node) return;
  node.scrollIntoView({ behavior, block: "start" });
  node.querySelector("h2")?.focus({ preventScroll: true });
}

export function PostOutline({ items }) {
  const [current, setCurrent] = useState(items[0]?.id || "");
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const menuId = useId();
  const itemKey = items.map((item) => item.id).join("|");

  useEffect(() => {
    setCurrent(items[0]?.id || "");
    const nodes = items.map((item) => document.getElementById(item.id)).filter(Boolean);
    if (!nodes.length) return undefined;
    const visible = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visible.set(entry.target.id, entry.isIntersecting ? entry.boundingClientRect.top : null);
        }
        const next = [...visible.entries()]
          .filter(([, top]) => top != null)
          .sort((a, b) => a[1] - b[1])[0];
        if (next) setCurrent(next[0]);
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: [0, 0.2, 1] },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [itemKey]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function go(id) {
    setOpen(false);
    moveTo(id);
  }

  const linkClass = (active) =>
    `block w-full rounded-md px-3 py-2 text-left text-[15px] leading-snug ${
      active ? "bg-blue-50 font-bold text-accent-600" : "font-medium text-slate-700 hover:bg-slate-50"
    }`;

  return (
    <>
      <nav aria-label="본문 목차" className="pointer-events-none fixed top-24 z-20 hidden w-44 xl:block" style={{ left: "calc(50% + 25.5rem)" }}>
        <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="px-3 pb-2 text-[13px] font-bold text-navy-950">목차</p>
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" className={linkClass(current === item.id)} onClick={() => go(item.id)}>
                  {item.label}
                </button>
              </li>
            ))}
            <li className="border-t border-slate-200 pt-1">
              <button type="button" className={linkClass(false)} onClick={() => go("")}>
                맨 위로 이동
              </button>
            </li>
          </ul>
        </div>
      </nav>

      <div ref={rootRef} className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2 xl:hidden">
        {open ? (
          <nav id={menuId} aria-label="본문 목차" className="mb-1 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`${linkClass(current === item.id)} min-h-11`} onClick={() => go(item.id)}>
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="flex gap-2">
          <button
            type="button"
            className="min-h-11 rounded-full border border-slate-300 bg-white px-4 text-[15px] font-semibold text-navy-950 shadow-md"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((value) => !value)}
          >
            목차
          </button>
          <button type="button" className="min-h-11 rounded-full bg-navy-900 px-4 text-[15px] font-semibold text-white shadow-md" onClick={() => go("")}>
            맨 위로
          </button>
        </div>
      </div>
    </>
  );
}
