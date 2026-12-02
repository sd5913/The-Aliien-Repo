import { useLocale } from "../../i18n/LocaleProvider";
import type { ReactNode } from "react";

interface ModalProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
  showSparkle?: boolean;
  showCloseButton?: boolean;
  className?: string;
}

export function Modal({ title, children, onClose, actions, showSparkle = true, showCloseButton = true, className }: ModalProps) {
  const { t } = useLocale();
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={className ? `modal-card ${className}` : "modal-card"} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        {showCloseButton && <button type="button" className="modal-close" aria-label={t("common.close")} onClick={onClose}>×</button>}
        {showSparkle && <span className="modal-sparkle" aria-hidden="true">✦</span>}
        <h2 id="modal-title">{title}</h2>
        <div className="modal-content">{children}</div>
        {actions && <div className="modal-actions">{actions}</div>}
      </section>
    </div>
  );
}
