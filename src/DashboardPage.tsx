"use client";
import { Children, Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EmptyState, Skeleton, type StateProps } from "./ChartCard";
import type { DashboardHeadline } from "./dashboard";
import { useWidth } from "./lib";

export interface DashboardPageProps extends StateProps {
  brand: ReactNode;
  period: ReactNode;
  controls?: ReactNode;
  headline: DashboardHeadline;
  /** Inside an existing main landmark with a page title. */
  embedded?: boolean;
  support?: ReactNode;
  /** Pass an empty list only when the check ran and found no issues. */
  attention: readonly [ReactNode?, ReactNode?, ReactNode?];
  hero?: ReactNode;
  heroLabel?: string;
  detail: ReactNode;
  stats?: ReactNode;
  footer?: ReactNode;
  empty?: boolean;
  /**
   * For a wall screen nobody touches. Fits one screen, scales type to the screen and drops the
   * controls, detail and footer. Put the update time in `period`.
   */
  tv?: boolean;
}

/** Lays the page out on a small canvas, then scales it up to the screen. Taller content scales down, never off. */
const canvas = { width: 1066, height: 600 };
function TvScreen({ children }: { children: ReactNode }) {
  const screen = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ width: canvas.width, height: canvas.height, scale: 1, left: 0 });
  useLayoutEffect(() => {
    const outer = screen.current!, inner = page.current!;
    const update = () => {
      const w = outer.clientWidth, h = outer.clientHeight;
      const full = Math.min(w / canvas.width, h / canvas.height);
      if (!full) return;
      const scale = Math.min(full, h / inner.offsetHeight), width = w / full;
      setFit(old => old.scale === scale && old.width === width && old.height === h / full ? old : { width, height: h / full, scale, left: (w - width * scale) / 2 });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  return <div ref={screen} data-wc-tv="" className="relative h-dvh overflow-hidden bg-wc-surface [&_button]:hidden">
    <div ref={page} className="absolute top-0 left-0 grid origin-top-left" style={{ width: fit.width, minHeight: Math.floor(fit.height), transform: `translateX(${fit.left}px) scale(${fit.scale})` }}>{children}</div>
  </div>;
}

/** The wall screen and the page lay out differently, so switching starts fresh. */
export function DashboardPage(props: DashboardPageProps) {
  return <Dashboard key={props.tv ? "tv" : "page"} {...props} />;
}

function Dashboard({
  brand, period, controls, headline, support, attention, hero, heroLabel = "contributors",
  detail, stats, footer, embedded = false, tv = false, status = "ready", empty, errorText, onRetry, emptyText,
}: DashboardPageProps) {
  const Root = embedded ? "section" : "main";
  const Title = embedded ? "h2" : "h1";
  const Subhead = embedded ? "h3" : "h2";
  const issues = Children.toArray(attention).filter(v => typeof v !== "string" || v.trim());
  const [open, setOpen] = useState(false);
  const [page, width] = useWidth<HTMLDivElement>(1280);
  const id = useId();
  const ready = status === "ready" && !empty;
  const notice = (
    <section key="notice" className="flex flex-wrap items-baseline gap-x-8 gap-y-1 border-y border-wc-hairline py-4 @min-[720px]:text-[16px] @min-[720px]:leading-6">
      {issues.length ? <>
        <Subhead className="font-medium text-wc-negative-ink">Needs attention</Subhead>
        <ul className="flex flex-wrap gap-x-8 gap-y-1">{issues.map((item, i) => <li key={i}>{item}</li>)}</ul>
      </> : <Subhead className="font-medium">Nothing needs attention</Subhead>}
    </section>
  );
  const heading = (
    <div>
      <Title id={id + "-title"} className="text-pretty text-[28px] leading-8 font-semibold tracking-[-0.035em] @min-[720px]:text-[36px] @min-[720px]:leading-10 @min-[1100px]:text-[44px] @min-[1100px]:leading-[48px]">{headline.parts.map((part, i) =>
        <Fragment key={i}>{i ? ", " : ""}<span className={part.tone === "positive" ? "text-wc-positive-ink" : part.tone === "negative" ? "text-wc-negative-ink" : undefined}>{part.text}</span></Fragment>)}.</Title>
      {support && <p className="mt-2 text-[16px] leading-6 text-wc-ink-2 @min-[720px]:text-[20px] @min-[720px]:leading-7">{support}</p>}
    </div>
  );
  // Phones show the chart last. Move it in the page too, so Tab follows what the eye sees.
  const chart = hero && <div key="hero" className="order-1 @min-[720px]:order-none">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
      className="min-h-11 rounded-lg px-3 font-medium text-wc-accent-ink ring-1 ring-wc-hairline hover:bg-wc-surface-2 focus-visible:outline-2 focus-visible:outline-wc-focus active:bg-wc-track @min-[720px]:hidden">
      {open ? "Hide" : "Show"} {heroLabel}
    </button>
    <div id={id} className={`mt-4 @min-[720px]:mt-0 @min-[720px]:block ${open ? "block" : "hidden"}`}>
      {!embedded && <h2 className="sr-only">{heroLabel}</h2>}{hero}
    </div>
  </div>;
  const watch = [notice, <section key="detail"><Subhead className="sr-only">Details</Subhead>{detail}</section>];
  const fallback = <>
    <Title id={id + "-title"} className="text-[24px] leading-8 font-semibold">{status === "error" ? "Couldn't load the dashboard" : "Dashboard"}</Title>
    {status === "loading" ? <Skeleton kind="rows" height={320} /> :
      status === "error" ? <div role="alert">
        <p>{errorText ?? "The data source didn't answer. Your data is safe."}</p>
        {onRetry && <button type="button" className="mt-4 rounded-lg bg-wc-ink px-4 py-3 text-wc-surface hover:bg-wc-ink-2 focus-visible:outline-2 focus-visible:outline-wc-focus active:bg-wc-accent-ink" onClick={onRetry}>Try again</button>}
      </div> : <EmptyState height={240} text={emptyText} />}
  </>;
  if (tv) return (
    <TvScreen>
      <div className="@container grid bg-wc-surface font-wc text-[14px] leading-5 text-wc-ink tabular-nums [overflow-wrap:anywhere]">
        <div className="flex flex-col justify-between gap-3 px-8 py-4">
          <header role={embedded ? "presentation" : undefined} className="flex items-center justify-between gap-4 border-b border-wc-hairline pb-3">
            <div className="flex items-center gap-2 text-[20px] leading-7 font-semibold tracking-tight">{brand}</div>
            <div className="text-right text-wc-muted">{period}</div>
          </header>
          <Root aria-labelledby={id + "-title"} aria-busy={status === "loading" || undefined} className={`flex flex-1 flex-col gap-3 ${ready ? "justify-between" : "justify-center"}`}>
            {ready ? <>{heading}
            {hero && <section aria-label={embedded ? heroLabel : undefined} aria-labelledby={embedded ? undefined : id + "-hero"} className="[&_.wc-card]:rounded-none [&_.wc-card]:p-0! [&_.wc-card]:shadow-none [&_.wc-card]:ring-0 [&_.wc-card>footer]:hidden [&_.wc-card>header]:mb-2">{!embedded && <h2 id={id + "-hero"} className="sr-only">{heroLabel}</h2>}{hero}</section>}
            <div className="grid grid-cols-[1fr_2fr] items-start gap-8 border-t border-wc-hairline pt-3">
              <section className="text-[16px] leading-6">
                <Subhead className={issues.length ? "font-medium text-wc-negative-ink" : "font-medium"}>{issues.length ? "Needs attention" : "Nothing needs attention"}</Subhead>
                {issues.length > 0 && <ul>{issues.map((item, i) => <li key={i}>{item}</li>)}</ul>}
              </section>
              {stats}
            </div></> : fallback}
          </Root>
        </div>
      </div>
    </TvScreen>
  );
  return (
    <div ref={page} className="@container min-h-dvh bg-wc-surface font-wc text-[14px] leading-5 text-wc-ink tabular-nums [overflow-wrap:anywhere]">
      <div className="mx-auto max-w-[1824px] px-4 @min-[720px]:px-8 @min-[1100px]:px-12">
        <header role={embedded ? "presentation" : undefined} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-wc-hairline py-4 @min-[720px]:grid-cols-[1fr_auto_auto]">
          <div className="flex items-center gap-2 text-[20px] leading-7 font-semibold tracking-tight">{brand}</div>
          <div className="col-span-2 row-start-2 text-[13px] text-wc-muted @min-[720px]:col-span-1 @min-[720px]:col-start-2 @min-[720px]:row-start-1 @min-[720px]:text-[14px]">{period}</div>
          {controls}
        </header>
        <Root aria-labelledby={id + "-title"} aria-busy={status === "loading" || undefined} className="grid min-w-0 grid-cols-1 gap-4 py-4 @min-[720px]:gap-6 @min-[720px]:py-8">
          {ready ? <>
            {heading}
            {width < 720 ? [...watch, chart] : [chart, ...watch]}
            {stats && <div className="order-2">{stats}</div>}
          </> : fallback}
        </Root>
        {ready && footer && <footer role={embedded ? "presentation" : undefined} className="border-t border-wc-hairline py-6 text-[12px] leading-4 text-wc-muted">{footer}</footer>}
      </div>
    </div>
  );
}
