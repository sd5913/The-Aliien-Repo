import { useEffect, useRef, useState, type ReactNode, type UIEvent } from "react";
import { useLocale } from "../../i18n/LocaleProvider";
import { nativeApp } from "../../lib/nativeApp";
import logo from "./assets/brand.png";
import create from "./assets/create.png";
import vote from "./assets/vote.png";
import square from "./assets/square.png";
import createVote from "./assets/create-vote.png";
import voteSquare from "./assets/vote-square.png";
import "./iosOnboarding.css";

const steps = ["create", "vote", "square"] as const;
const artwork = { create, vote, square };
const seams = [createVote, voteSquare];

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
  const { t } = useLocale();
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
    event.currentTarget.toggleAttribute("data-between-slides", Math.abs(scrollLeft - nearestPage * clientWidth) > 1);
    setPosition(Math.max(0, Math.min(steps.length - 1, nearestPage)));
  }

  return (
    <main className="ios-onboarding" aria-label={t("onboarding.title")}>
      <div className="ios-onboarding-layout">
        <header className="ios-onboarding-brand">
          <img src={logo} alt="BothPls" width={98} height={17.45} draggable={false} />
          {!last && (
            <button type="button" className="ios-onboarding-skip" onClick={onComplete}>{t("onboarding.skip")}</button>
          )}
        </header>
        <div className="ios-onboarding-carousel" ref={carousel} onScroll={handleScroll} aria-live="polite">
          {steps.map((step, index) => (
            <div key={step} className="ios-onboarding-slide" aria-hidden={index !== position}>
              <div className="ios-onboarding-visual">
                <div className="ios-onboarding-artwork-frame">
                  <img className="ios-onboarding-artwork" src={artwork[step]} alt=""
                    width={1516} height={1690} draggable={false} />
                  {index < seams.length && (
                    <img className="ios-onboarding-seam" src={seams[index]} alt="" draggable={false} />
                  )}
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
