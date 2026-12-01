import { useLocale } from "../../i18n/LocaleProvider";
// Shared page frame with optional mobile navigation. / 共用页面框架及可选的移动端导航。
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import logoUrl from "../../../images/logo.png";
import { BottomNav } from "./BottomNav";
import { AppIcon } from "../ui/AppIcon";

interface PageShellProps {
  children: ReactNode;
  title?: string;
  showNavigation?: boolean;
  backTo?: string;
  showHeaderTitle?: boolean;
  footer?: ReactNode;
  headerBadge?: ReactNode;
  headerAction?: ReactNode;
}

export function PageShell({ children, title, showNavigation = true, backTo, showHeaderTitle = false, footer, headerBadge, headerAction }: PageShellProps) {
  const { t } = useLocale();
  return (
    <div className={`app-shell${showNavigation ? " has-bottom-nav" : ""}`}>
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
      <main className="page-content">{children}</main>
      {footer}
      {showNavigation && <BottomNav />}
    </div>
  );
}
