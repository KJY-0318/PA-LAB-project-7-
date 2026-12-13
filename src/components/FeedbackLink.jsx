import { FEEDBACK_FORM } from "../config/feedback";

const help = "불편 사항 및 개선 의견을 구글폼으로 전달할 수 있습니다.";

export function FeedbackLink({ className = "" }) {
  if (!FEEDBACK_FORM.enabled || !FEEDBACK_FORM.url) return null;

  return (
    <a
      href={FEEDBACK_FORM.url}
      target="_blank"
      rel="noopener noreferrer"
      title={help}
      aria-label="의견 남기기 (구글폼, 새 탭)"
      className={`inline-flex min-h-11 w-fit items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-navy-900 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${className}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5h16v11H9l-5 4V5zM8 9h8m-8 3h5" />
      </svg>
      의견 남기기
      <span className="text-xs font-normal text-slate-600">구글폼 ↗</span>
    </a>
  );
}
