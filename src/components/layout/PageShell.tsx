import { useLocale } from "../../i18n/LocaleProvider";
// Shared page frame with optional mobile navigation. / 共用页面框架及可选的移动端导航。
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import logoUrl from "../../../images/logo.png";
import { BottomNav } from "./BottomNav";
import { AppIcon } from "../ui/AppIcon";
import { usePreviousPath } from "../../app/RouteMotion";

interface PageShellProps {
  children: ReactNode;
  className?: string;
  title?: string;
  showNavigation?: boolean;
  backTo?: string;
  showHeaderTitle?: boolean;
  footer?: ReactNode;
  loading?: boolean;
  headerBadge?: ReactNode;
  headerAction?: ReactNode;
}

export function PageShell({ children, className, title, showNavigation = true, backTo, showHeaderTitle = false, footer, loading = false, headerBadge, headerAction }: PageShellProps) {
  const { t } = useLocale();
  const { pathname } = useLocation();
  const previousPath = usePreviousPath();
  const content = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (loading || !previousPath || previousPath === pathname || !content.current ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animations = Array.from(content.current.children).flatMap((element) => {
      const { position } = getComputedStyle(element);
      if (position === "absolute" || position === "fixed" || element.classList.contains("results-after-vote")) return [];
      return element.animate(
        [{ opacity: .72, translate: "0 6px" }, { opacity: 1, translate: "0 0" }],
        { duration: 200, easing: "ease-out" },
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [loading, pathname, previousPath]);

  return (
    <div className={`app-shell${showNavigation ? " has-bottom-nav" : ""}${className ? ` ${className}` : ""}`}>
      <header className="topbar">
        {backTo && <Link className="back-link" to={backTo} aria-label={t("nav.back")}><AppIcon name="chevronLeft" size={20} /></Link>}
        {showHeaderTitle && title ? (
          <h1 className="page-header-title">{title}</h1>
        ) : (
          <>
            {!backTo && <Link className="brand-logo" to="/" aria-label={t("nav.brandHome")}><img src={logoUrl} alt="" /></Link>}
            <Link className="brand-copy" to="/"><strong>BothPls</strong></Link>
            {title && !backTo && <span className="topbar-title">{title}</span>}
          </>
        )}
        {headerBadge}
        <span className="topbar-spacer" />
        {headerAction}
      </header>
      <main ref={content} className="page-content">{children}</main>
      {footer}
      {showNavigation && <BottomNav />}
    </div>
  );
}
