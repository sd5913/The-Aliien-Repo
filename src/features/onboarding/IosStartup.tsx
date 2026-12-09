import { useEffect, useState, type ReactNode } from "react";
import logo from "../../../images/logo.png";
import { AppIcon } from "../../components/ui/AppIcon";
import { useLocale } from "../../i18n/LocaleProvider";
import { nativeApp } from "../../lib/nativeApp";
import { PollOptionPreviews } from "../polls/components/PollOptionPreviews";
import "./iosOnboarding.css";

const steps = ["create", "vote", "square"] as const;
type Step = (typeof steps)[number];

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
  const step = steps[position];
  const last = position === steps.length - 1;

  return (
    <main className="ios-onboarding" aria-label={t("onboarding.title")}>
      <div className="ios-onboarding-layout">
        <header className="ios-onboarding-brand">
          <img src={logo} alt="" draggable={false} />
          <strong>BothPls</strong>
        </header>
        <div className={`ios-onboarding-stage ios-onboarding-stage--${step}`} aria-hidden="true">
          <Illustration step={step} />
        </div>
        <div className="ios-onboarding-copy" aria-live="polite" aria-atomic="true">
          <h1>{t(`onboarding.${step}`)}</h1>
        </div>
        <footer className="ios-onboarding-controls">
          <button type="button" className="ios-onboarding-action" onClick={onComplete}>{t("onboarding.skip")}</button>
          <div className="ios-onboarding-dots" role="group" aria-label={t("onboarding.title")}>
            {steps.map((item, index) => (
              <button key={item} type="button" aria-current={index === position ? "step" : undefined}
                aria-label={t("onboarding.step", { current: index + 1, total: steps.length })}
                onClick={() => setPosition(index)} />
            ))}
          </div>
          <button type="button" className="ios-onboarding-action"
            onClick={last ? onComplete : () => setPosition(position + 1)}>
            {t(last ? "onboarding.start" : "onboarding.next")}
          </button>
        </footer>
      </div>
    </main>
  );
}

function Illustration({ step }: { step: Step }) {
  const { t } = useLocale();
  const dinner = t("onboarding.dinner");
  const dinnerOptions = sampleOptions(t("onboarding.pizza"), t("onboarding.sushi"));

  if (step === "create") {
    return <div className="ios-onboarding-art ios-onboarding-form">
      <strong>{t("poll.title")}</strong>
      <span className="ios-onboarding-field">{dinner}</span>
      {dinnerOptions.map((option, index) => (
        <span className="ios-onboarding-field ios-onboarding-option" key={option.id}>
          <b>{index === 0 ? "A" : "B"}</b>{option.name}
        </span>
      ))}
      <span className="ios-onboarding-field ios-onboarding-add"><AppIcon name="plus" size={18} inheritColor />{t("poll.addOption")}</span>
    </div>;
  }

  if (step === "vote") {
    return <div className="ios-onboarding-art ios-onboarding-vote">
      <span className="ios-onboarding-share"><AppIcon name="share" size={25} inheritColor /></span>
      <strong>{dinner}</strong>
      <PollOptionPreviews options={dinnerOptions} />
    </div>;
  }

  const polls = [
    { title: dinner, options: dinnerOptions },
    { title: t("onboarding.weekend"), options: sampleOptions(t("onboarding.movie"), t("onboarding.stayIn")) },
  ];
  return <div className="ios-onboarding-sample-polls">
    {polls.map(({ title, options }) => (
      <div className="ios-onboarding-art ios-onboarding-sample-poll" key={title}>
        <PollOptionPreviews options={options} />
        <div><strong>{title}</strong><span>{t("poll.open")}</span></div>
      </div>
    ))}
  </div>;
}

function sampleOptions(first: string, second: string) {
  return [
    { id: "first", name: first, colorIndex: 0 },
    { id: "second", name: second, colorIndex: 4 },
  ];
}
