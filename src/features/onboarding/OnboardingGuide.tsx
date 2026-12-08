import { useRef, useState, type TouchEvent } from "react";
import logo from "../../../images/logo.png";
import { AppIcon } from "../../components/ui/AppIcon";
import { useLocale } from "../../i18n/LocaleProvider";
import { PollOptionPreviews } from "../polls/components/PollOptionPreviews";
import "./iosOnboarding.css";

const steps = ["create", "vote", "square"] as const;
type Step = (typeof steps)[number];

type Props = {
  onComplete?: () => void;
  completing?: boolean;
};

export function OnboardingGuide({ onComplete, completing = false }: Props) {
  const { t } = useLocale();
  const slides = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const [position, setPosition] = useState(0);
  const firstRun = Boolean(onComplete);
  const last = position === steps.length - 1;
  const Heading = firstRun ? "h1" : "h2";

  function showSlide(index: number) {
    const track = slides.current;
    if (track && index >= 0 && index < steps.length) {
      track.scrollTo({ left: track.clientWidth * index });
    }
  }

  function startSwipe(event: TouchEvent<HTMLDivElement>) {
    const finger = event.touches[0];
    touchStart.current = event.touches.length === 1
      ? { id: finger.identifier, x: finger.clientX, y: finger.clientY }
      : null;
  }

  function endSwipe(event: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;

    const finger = Array.from(event.changedTouches).find((item) => item.identifier === start.id);
    if (!finger) return;

    const deltaX = finger.clientX - start.x;
    const deltaY = finger.clientY - start.y;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return;

    showSlide(position + (deltaX < 0 ? 1 : -1));
  }

  return (
    <section className={`ios-onboarding-layout${firstRun ? "" : " ios-onboarding-layout--settings"}`}>
      <header className="ios-onboarding-brand">
        <img src={logo} alt="" draggable={false} />
        <strong>BothPls</strong>
      </header>
      <div ref={slides} className="ios-onboarding-slides"
        onTouchStart={startSwipe}
        onTouchEnd={endSwipe}
        onTouchCancel={() => { touchStart.current = null; }}
        onScroll={(event) => {
          const { clientWidth, scrollLeft } = event.currentTarget;
          if (clientWidth > 0) {
            setPosition(Math.max(0, Math.min(Math.round(scrollLeft / clientWidth), steps.length - 1)));
          }
        }}>
        {steps.map((step, index) => (
          <div className="ios-onboarding-slide" key={step} aria-hidden={index !== position}>
            <div className={`ios-onboarding-stage ios-onboarding-stage--${step}`} aria-hidden="true">
              <Illustration step={step} />
            </div>
            <div className="ios-onboarding-copy">
              <Heading>{t(`onboarding.${step}`)}</Heading>
            </div>
          </div>
        ))}
      </div>
      <footer className="ios-onboarding-controls">
        <button type="button" className="ios-onboarding-action" disabled={firstRun ? completing : position === 0}
          onClick={onComplete ?? (() => showSlide(position - 1))}>
          {t(firstRun ? "onboarding.skip" : "onboarding.previous")}
        </button>
        <div className="ios-onboarding-dots" role="group" aria-label={t(firstRun ? "onboarding.title" : "settings.guide")}>
          {steps.map((item, index) => (
            <button key={item} type="button" aria-current={index === position ? "step" : undefined}
              aria-label={t("onboarding.step", { current: index + 1, total: steps.length })}
              onClick={() => showSlide(index)} />
          ))}
        </div>
        <button type="button" className="ios-onboarding-action" disabled={firstRun ? completing : last}
          onClick={last ? onComplete : () => showSlide(position + 1)}>
          {t(firstRun && last ? "onboarding.start" : "onboarding.next")}
        </button>
      </footer>
    </section>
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
