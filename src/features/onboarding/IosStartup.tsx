import { useEffect, useRef, useState, type ReactNode, type UIEvent } from "react";
import { translate, type MessageKey, type MessageValues } from "../../i18n/catalog";
import { iosLocale } from "../../i18n/locale";
import { nativeApp } from "../../lib/nativeApp";
import logo from "../../../images/logo.png";
import createEn from "./assets/localized/en/01-create.svg";
import voteEn from "./assets/localized/en/02-vote.svg";
import squareEn from "./assets/localized/en/03-square.svg";
import createKo from "./assets/localized/ko/01-create.svg";
import voteKo from "./assets/localized/ko/02-vote.svg";
import squareKo from "./assets/localized/ko/03-square.svg";
import createZh from "./assets/localized/zh-CN/01-create.svg";
import voteZh from "./assets/localized/zh-CN/02-vote.svg";
import squareZh from "./assets/localized/zh-CN/03-square.svg";
import "./iosOnboarding.css";

const steps = ["create", "vote", "square"] as const;
const artwork = {
  "en-US": { create: createEn, vote: voteEn, square: squareEn },
  "ko-KR": { create: createKo, vote: voteKo, square: squareKo },
  "zh-CN": { create: createZh, vote: voteZh, square: squareZh },
};

export function IosStartup({ children }: { children: ReactNode }) {
  const [showOnboarding, setShowOnboarding] = useState(() => window.bothPlsNeedsOnboarding === true);

  useEffect(() => {
    let paintedFrame = 0;
    // One frame to commit the layout and another for the initial screen to paint.
    const layoutFrame = requestAnimationFrame(() => {
      paintedFrame = requestAnimationFrame(() => { void nativeApp.finishLaunch().catch(() => {}); });
    });
    return () => {
      cancelAnimationFrame(layoutFrame);
      cancelAnimationFrame(paintedFrame);
    };
  }, []);

  function complete() {
    void nativeApp.completeOnboarding().catch(() => {});
    setShowOnboarding(false);
  }

  return showOnboarding ? <Onboarding onComplete={complete} /> : children;
}

function Onboarding({ onComplete }: { onComplete: () => void }) {
  const locale = iosLocale(window.bothPlsBundleLocalization ?? navigator.language);
  const t = (key: MessageKey, values?: MessageValues) => translate(locale, key, values);
  const [position, setPosition] = useState(0);
  const carousel = useRef<HTMLDivElement>(null);
  const last = position === steps.length - 1;

  function goToPage(index: number) {
    const track = carousel.current;
    if (!track) return;
    track.scrollTo({ left: index * track.clientWidth });
  }

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const { scrollLeft, clientWidth } = event.currentTarget;
    if (!clientWidth) return;
    const nearestPage = Math.round(scrollLeft / clientWidth);
    setPosition(Math.max(0, Math.min(steps.length - 1, nearestPage)));
  }

  return (
    <main className="ios-onboarding" lang={locale} aria-label={t("onboarding.title")}>
      <div className="ios-onboarding-layout">
        <header className="ios-onboarding-brand">
          <div className="ios-onboarding-wordmark">
            <img src={logo} alt="" width={26} height={26} draggable={false} />
            <span lang="en">BothPls</span>
          </div>
          {!last && (
            <button type="button" className="ios-onboarding-skip" onClick={onComplete}>{t("onboarding.skip")}</button>
          )}
        </header>
        <div className="ios-onboarding-carousel" ref={carousel} onScroll={handleScroll} aria-live="polite">
          {steps.map((step, index) => (
            <div key={step} className="ios-onboarding-slide" aria-hidden={index !== position}>
              <div className="ios-onboarding-visual">
                <div className="ios-onboarding-artwork-frame">
                  <img className="ios-onboarding-artwork" src={artwork[locale][step]} alt=""
                    width={379} height={423} draggable={false} />
                </div>
                <div className="ios-onboarding-copy">
                  <h1>{t(`onboarding.${step}`)}</h1>
                  <p>{t(`onboarding.${step}Description`)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        <footer className="ios-onboarding-controls">
          <div className="ios-onboarding-dots" role="group" aria-label={t("onboarding.title")}>
            {steps.map((item, index) => (
              <button key={item} type="button" aria-current={index === position ? "step" : undefined}
                aria-label={t("onboarding.step", { current: index + 1, total: steps.length })}
                onClick={() => goToPage(index)} />
            ))}
          </div>
          <button type="button" className="ios-onboarding-action"
            onClick={last ? onComplete : () => goToPage(position + 1)}>
            {t(last ? "onboarding.start" : "onboarding.next")}
          </button>
        </footer>
      </div>
    </main>
  );
}
