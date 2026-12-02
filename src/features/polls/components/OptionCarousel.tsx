import { useLayoutEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import type { PollOption } from "../../../types/poll";
import { Modal } from "../../../components/ui/Modal";
import { optionColor } from "../utils/optionColors";
import { AppIcon } from "../../../components/ui/AppIcon";
import { useLocale } from "../../../i18n/LocaleProvider";

type SlideMotion = {
  from: number;
  to: number;
  direction: -1 | 1;
  offset: number;
  settling: boolean;
};

export function OptionCarousel({ options, activeId, onBrowse }: { options: PollOption[]; activeId: string; onBrowse: (id: string) => void }) {
  const { t } = useLocale();
  const index = Math.max(0, options.findIndex((option) => option.id === activeId));
  const [lightbox, setLightbox] = useState(false);
  const [motion, setMotion] = useState<SlideMotion | null>(null);
  const touch = useRef<{ id: number; x: number; y: number; horizontal: boolean } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const option = options[index];
  const wrap = (next: number) => (next + options.length) % options.length;
  const animate = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shownMotion = motion && options[motion.from] && options[motion.to] &&
    (motion.settling ? motion.to === index : motion.from === index) ? motion : null;

  useLayoutEffect(() => {
    if (!shownMotion?.settling || !track.current) return;
    const target = shownMotion.from === shownMotion.to ? "0px" : `${-shownMotion.direction * 100}%`;
    const animation = track.current.animate(
      [{ transform: `translateX(${shownMotion.offset}px)` }, { transform: `translateX(${target})` }],
      { duration: 240, easing: "cubic-bezier(.2,.7,.25,1)", fill: "forwards" },
    );
    animation.onfinish = () => setMotion(null);
    return () => animation.cancel();
  }, [shownMotion]);

  const browseIndex = (next: number, direction: -1 | 1, offset = 0) => {
    const to = wrap(next);
    if (to === index) return;
    setMotion(animate() ? { from: index, to, direction, offset, settling: true } : null);
    onBrowse(options[to].id);
  };

  const startDrag = (event: TouchEvent<HTMLElement>) => {
    if (options.length < 2 || event.touches.length !== 1 || (event.target as Element).closest("button")) return;
    const finger = event.touches[0];
    touch.current = { id: finger.identifier, x: finger.clientX, y: finger.clientY, horizontal: false };
  };

  const moveDrag = (event: TouchEvent<HTMLElement>) => {
    const start = touch.current;
    const finger = event.touches[0];
    if (!start || event.touches.length !== 1 || start.id !== finger.identifier) return;
    const dx = finger.clientX - start.x;
    const dy = finger.clientY - start.y;
    if (!start.horizontal && Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
    if (!start.horizontal && Math.abs(dy) > Math.abs(dx)) {
      touch.current = null;
      return;
    }
    start.horizontal = true;
    if (!animate()) return;
    const direction = dx < 0 ? 1 : -1;
    const width = track.current?.clientWidth ?? 0;
    const offset = Math.max(-width, Math.min(width, dx));
    setMotion({ from: index, to: wrap(index + direction), direction, offset, settling: false });
  };

  const endDrag = (event: TouchEvent<HTMLElement>) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const finger = Array.from(event.changedTouches).find((item) => item.identifier === start.id);
    const dx = (finger?.clientX ?? start.x) - start.x;
    const dy = (finger?.clientY ?? start.y) - start.y;
    const drag = motion && !motion.settling ? motion : null;
    if (event.type === "touchend" && Math.abs(dx) > 40 && (start.horizontal || Math.abs(dx) > Math.abs(dy))) {
      const direction = dx < 0 ? 1 : -1;
      browseIndex(index + direction, direction, drag?.direction === direction ? drag.offset : 0);
    } else if (drag) {
      setMotion(animate() ? { ...drag, settling: true, to: index } : null);
    }
  };

  if (!option) return null;
  // Derive presentation from saved options so existing text-only polls work
  // without adding a type field or rewriting any published poll data.
  const textOnly = options.every((item) => !item.imageUrl?.trim());
  const shownIndex = shownMotion?.from ?? index;
  const previewIndex = shownMotion
    ? (shownMotion.from === shownMotion.to ? wrap(index + shownMotion.direction) : shownMotion.to)
    : index;
  const renderSlide = (slideIndex: number) => {
    const slide = options[slideIndex];
    return textOnly ? <div className="text-option-bottle" style={{ "--option-liquid-color": optionColor(slide, slideIndex) } as CSSProperties}>
      <span className="text-option-cap" aria-hidden="true" />
      <span className="text-option-neck" aria-hidden="true" />
      <div className="text-option-bottle-body">
        <div className="text-option-content">
          <span className="text-option-letter">{t("image.optionLetter", { letter: String.fromCharCode(65 + slideIndex) })}</span>
          <strong>{slide.name || t("image.option", { index: slideIndex + 1 })}</strong>
        </div>
      </div>
    </div> : slide.imageUrl ? <img src={slide.imageUrl} alt={slide.name} /> : <div className="carousel-image-fallback">✦</div>;
  };

  return (
    <>
      <section className="option-carousel" onTouchStart={startDrag} onTouchMove={moveDrag} onTouchEnd={endDrag} onTouchCancel={endDrag}>
        <div className={textOnly ? "carousel-text-wrap" : "carousel-image-wrap"}>
          <div ref={track} className="carousel-track" style={shownMotion ? { transform: `translateX(${shownMotion.offset}px)` } : undefined}>
            <div className="carousel-slide" aria-hidden={shownIndex !== index}>{renderSlide(shownIndex)}</div>
            {shownMotion && <div className="carousel-slide carousel-slide-preview" aria-hidden={previewIndex !== index}
              style={{ left: `${shownMotion.direction * 100}%` }}>{renderSlide(previewIndex)}</div>}
          </div>
          <button className="carousel-arrow carousel-arrow-previous" aria-label={t("image.previous")} onClick={() => browseIndex(index - 1, -1)}><AppIcon name="chevronLeft" size={26} /></button>
          <button className="carousel-arrow carousel-arrow-next" aria-label={t("image.next")} onClick={() => browseIndex(index + 1, 1)}><AppIcon name="chevronRight" size={26} /></button>
          <span className="carousel-count">{index + 1}/{options.length}</span>
          {!textOnly && <><span className="carousel-zoom-hint">{t("image.zoomHint")}</span>
          <button className="zoom-button" aria-label={t("image.zoom")} onClick={() => setLightbox(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3" /></svg></button></>}
        </div>
        <div className="carousel-option-label"><span>{String.fromCharCode(65 + index)}</span><strong>{textOnly ? t("image.swipeText") : option.name || t("image.option", { index: index + 1 })}</strong></div>
        <div className="carousel-controls"><div>{options.map((item, dotIndex) => <button key={item.id} aria-label={t("image.view", { index: dotIndex + 1 })} aria-current={index === dotIndex ? "true" : undefined} className={index === dotIndex ? "active" : ""} onClick={() => browseIndex(dotIndex, dotIndex < index ? -1 : 1)} />)}</div></div>
        <span className="sr-only" role="status">{textOnly ? t("image.optionLetter", { letter: String.fromCharCode(65 + index) }) + " " + option.name : ""}</span>
      </section>
      {!textOnly && lightbox && <Modal title={option.name} onClose={() => setLightbox(false)}><div className="lightbox-image">{option.imageUrl ? <img src={option.imageUrl} alt={option.name} /> : <span>✦</span>}</div></Modal>}
    </>
  );
}
