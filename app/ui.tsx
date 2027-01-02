import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

const LOOKS = {
  main: "bg-chalk px-5 font-semibold text-white hover:bg-ink disabled:bg-muted",
  other: "border border-line bg-white px-4 font-semibold text-ink hover:bg-pane",
  quiet: "px-2 font-semibold text-chalk underline underline-offset-4 hover:text-ink",
  soft: "px-2 text-muted hover:text-chalk hover:underline",
  danger: "px-2 font-semibold text-alert underline underline-offset-4 hover:text-ink",
};

export function Button({
  look = "other",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOKS }) {
  return (
    <button type="button" className={`min-h-11 cursor-pointer rounded-md ${LOOKS[look]} ${className}`} {...props} />
  );
}

/** The title of a step. It takes focus when the step opens, so screen readers say it. */
export function StepTitle({ step, children, ref }: { step: number; children: ReactNode; ref: Ref<HTMLHeadingElement> }) {
  return (
    <>
      <p className="mt-8 font-semibold text-muted">Step {step} of 3</p>
      <h1 ref={ref} tabIndex={-1} className="mt-1 text-3xl font-bold tracking-tight outline-none">
        {children}
      </h1>
    </>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mt-5 rounded-md border border-alert px-4 py-3 text-alert">
      {children}
    </div>
  );
}
