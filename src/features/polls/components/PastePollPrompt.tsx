import { useEffect, useRef, useState } from "react";
import { Toast } from "../../../components/ui/Toast";
import { useLocale } from "../../../i18n/LocaleProvider";
import { publicAppOrigin } from "../../../lib/platform";
import { nativePollSharing, pastedPollPath } from "../services/nativePollSharing";

export function PastePollPrompt({ openPoll }: { openPoll: (path: string) => void }) {
  const { t } = useLocale();
  const [unavailable, setUnavailable] = useState(false);
  const handled = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    let checking = false;

    async function checkClipboard() {
      if (!active || checking) return;
      checking = true;
      try {
        while (active) {
          const { hasLink, revision } = await nativePollSharing.detectLink();
          if (!active || !hasLink || handled.current === revision) return;

          handled.current = revision;
          setUnavailable(false);
          const result = await nativePollSharing.readLink({
            revision,
            message: t("share.pastePrompt"),
            openLabel: t("share.pasteOpen"),
            cancelLabel: t("share.pasteLater"),
          });
          if (!active) return;
          if (result.changed) continue;
          if (!result.value) return;

          const path = pastedPollPath(result.value, publicAppOrigin);
          if (path) openPoll(path);
          else setUnavailable(true);
          return;
        }
      } catch {
        // Clipboard access may be unavailable while the app changes state.
      } finally {
        checking = false;
      }
    }

    const listener = nativePollSharing.addListener("foreground", () => void checkClipboard());
    void listener.catch(() => {});
    void checkClipboard();
    return () => {
      active = false;
      void listener.then(handle => handle.remove()).catch(() => {});
    };
  }, [openPoll, t]);

  return unavailable ? <Toast message={t("share.pasteUnavailable")} onClose={() => setUnavailable(false)} /> : null;
}
