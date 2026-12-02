import { useEffect, useRef } from "react";
import jellySoundUrl from "../../../assets/audio/jelly-touch.mp3";
import type { PollOption } from "../../../types/poll";
import { optionColor } from "../utils/optionColors";
import { chartSize, flowingOutline, jellyPose, morphResultShapes, pressPoint, resultShapes } from "../utils/resultShapes";
import type { Contact, Point } from "../utils/resultShapes";

export function LiquidResults({ pollId, options, counts }: { pollId: string; options: PollOption[]; counts: Map<string, number> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const votes = options.map(option => counts.get(option.id) ?? 0);
  const total = votes.reduce((sum, count) => sum + count, 0);
  const weights = votes.join(",");
  const layout = useRef<{
    optionKey: string;
    weights: string;
    current: ReturnType<typeof resultShapes>;
    target: ReturnType<typeof resultShapes>;
    from: ReturnType<typeof resultShapes>;
    startedAt: number;
  }>();
  const sound = useRef<{ context: AudioContext; buffer: Promise<AudioBuffer> }>();

  const prepareSound = () => {
    if (!window.AudioContext) return;
    if (!sound.current) {
      const context = new AudioContext();
      const buffer = fetch(jellySoundUrl)
        .then(response => response.arrayBuffer())
        .then(bytes => context.decodeAudioData(bytes));
      sound.current = { context, buffer };
      void buffer.catch(() => {
        if (sound.current?.context === context) {
          sound.current = undefined;
          void context.close();
        }
      });
    }
    const { context } = sound.current;
    if (context.state !== "running") void context.resume().catch(() => {});
  };

  const playSound = (isHover: boolean) => {
    const audio = sound.current;
    if (!audio) return;
    void audio.buffer.then(buffer => {
      if (sound.current !== audio || (isHover && audio.context.state !== "running")) return;
      const source = audio.context.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.context.destination);
      source.start();
    }).catch(() => {});
  };

  useEffect(() => () => {
    const audio = sound.current;
    sound.current = undefined;
    if (audio) void audio.context.close();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const optionKey = JSON.stringify([pollId, ...options.map((option) => option.id)]);
    const previousLayout = layout.current;
    if (!previousLayout || previousLayout.optionKey !== optionKey || previousLayout.weights !== weights) {
      const target = resultShapes(pollId, votes);
      const current = previousLayout?.optionKey === optionKey ? previousLayout.current : target;
      layout.current = { optionKey, weights, current, target, from: current, startedAt: performance.now() };
    }
    const activeLayout = layout.current;
    if (!canvas || !ctx || !activeLayout) {
      if (activeLayout) activeLayout.current = activeLayout.target;
      return;
    }
    const pixels = Math.round(chartSize * Math.min(window.devicePixelRatio || 1, 2));
    canvas.width = canvas.height = pixels;
    const ratio = pixels / chartSize;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let paths: { path: Path2D; center: Point; points: Point[]; optionIndex: number }[] = [];
    let contact: Contact | undefined;
    let pointerId: number | undefined;
    let pressedIndex = -1;
    let bounce: { index: number; start: number } | undefined;
    let hovering = false;
    const offsets = new Map<number, Point[]>();
    let strength = 0, velocity = 0, holdUntil = 0, frame = 0, previous = 0;

    const draw = (time: number) => {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      const dt = Math.min(60, Math.max(0, time - previous));
      previous = time;
      const target = pointerId !== undefined || hovering || time < holdUntil ? 1 : 0;
      if (motion.matches) {
        strength = target;
        velocity = 0;
      } else if (contact) {
        const step = dt / 8000;
        for (let i = 0; i < 8; i++) {
          velocity += ((target - strength) * 340 - velocity * 13) * step;
          strength += velocity * step;
        }
      }
      if (!target && Math.abs(strength) < .005 && Math.abs(velocity) < .05) {
        strength = velocity = 0;
        contact = undefined;
      }
      ctx.clearRect(0, 0, chartSize, chartSize);
      if (bounce && time - bounce.start > 1800) bounce = undefined;
      if (activeLayout.current !== activeLayout.target) {
        const progress = motion.matches ? 1 : Math.min(1, Math.max(0, (time - activeLayout.startedAt) / 250));
        activeLayout.current = morphResultShapes(activeLayout.from, activeLayout.target, 1 - (1 - progress) ** 3);
      }
      paths = activeLayout.current.map((shape) => {
        const pose = !motion.matches && bounce?.index === shape.index
          ? jellyPose(time - bounce.start, shape.height) : { scaleX: 1, scaleY: 1, dy: 0 };
        const project = (p: Point) => ({
          x: shape.center.x + (p.x - shape.center.x) * pose.scaleX,
          y: shape.center.y + (p.y - shape.center.y) * pose.scaleY + pose.dy,
        });
        const outline = motion.matches || shape.outlineArea < 1 ? shape.points : flowingOutline(shape, time);
        const follow = motion.matches ? 1 : 1 - Math.exp(-dt / 48);
        let shapeOffsets = offsets.get(shape.index);
        if (!shapeOffsets || shapeOffsets.length !== outline.length) {
          shapeOffsets = outline.map(() => ({ x: 0, y: 0 }));
          offsets.set(shape.index, shapeOffsets);
        }
        const points = outline.map((p, i) => {
          const rest = project(p);
          const next = contact ? pressPoint(rest, contact, strength) : rest;
          const offset = shapeOffsets[i];
          offset.x += (next.x - rest.x - offset.x) * follow;
          offset.y += (next.y - rest.y - offset.y) * follow;
          return { x: rest.x + offset.x, y: rest.y + offset.y };
        });
        const path = new Path2D();
        path.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
        path.closePath();
        ctx.fillStyle = optionColor(options[shape.index], shape.index);
        ctx.fill(path);
        const center = project(shape.center);
        if (votes[shape.index] && shape.width > 58 && shape.height > 49) {
          ctx.save();
          ctx.clip(path);
          ctx.fillStyle = "#411b65";
          ctx.textAlign = "center";
          ctx.font = "600 13px sans-serif";
          ctx.fillText(String.fromCharCode(65 + shape.index), center.x, center.y - 4);
          ctx.font = "700 20px sans-serif";
          ctx.fillText(Math.round(votes[shape.index] / total * 100) + "%", center.x, center.y + 18);
          ctx.restore();
        }
        return { path, center, points, optionIndex: shape.index };
      });
      if (!motion.matches || time < holdUntil) frame = requestAnimationFrame(draw);
    };

    const position = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) / rect.width * chartSize,
        y: (event.clientY - rect.top) / rect.height * chartSize,
      };
    };
    const updateContact = (focus: Point) => {
      const hit = paths.find(({ path }) => ctx.isPointInPath(path, focus.x * ratio, focus.y * ratio));
      const index = hit?.optionIndex ?? -1;
      if (hit && index !== pressedIndex) {
        if (pointerId === undefined) prepareSound();
        playSound(pointerId === undefined);
      }
      pressedIndex = index;
      const nearestEdge = hit ? Math.min(...hit.points.map(p => Math.hypot(p.x - focus.x, p.y - focus.y))) : 0;
      contact = { focus, origin: hit?.center ?? focus, radius: 78 + nearestEdge * 1.35 };
    };
    const press = (event: PointerEvent) => {
      if (pointerId !== undefined || event.button !== 0) return;
      const focus = position(event);
      pointerId = event.pointerId;
      pressedIndex = -1;
      prepareSound();
      updateContact(focus);
      hovering = false;
      canvas.setPointerCapture(pointerId);
      const now = performance.now();
      holdUntil = now + 110;
      strength = .35;
      velocity = 0;
      draw(now);
    };
    const move = (event: PointerEvent) => {
      if (pointerId === undefined) {
        if (event.pointerType !== "mouse" || event.buttons !== 0) return;
        hovering = true;
      } else if (event.pointerId !== pointerId) return;
      updateContact(position(event));
      draw(performance.now());
    };
    const leave = () => {
      hovering = false;
      if (pointerId === undefined) pressedIndex = -1;
      draw(performance.now());
    };
    const release = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerId = undefined;
      if (event.type === "pointerup" && pressedIndex >= 0 && !motion.matches) {
        bounce = { index: pressedIndex, start: performance.now() };
      }
      if (event.type === "pointercancel") holdUntil = 0;
      draw(performance.now());
    };
    const restart = () => draw(performance.now());
    const preventMenu = (event: Event) => event.preventDefault();
    restart();
    canvas.addEventListener("pointerdown", press);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("contextmenu", preventMenu);
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("lostpointercapture", release);
    motion.addEventListener("change", restart);
    document.addEventListener("visibilitychange", restart);
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("contextmenu", preventMenu);
      canvas.removeEventListener("pointerdown", press);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
      canvas.removeEventListener("lostpointercapture", release);
      motion.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [options, weights, total, pollId]);

  return <div className="sand-stage" style={{ borderRadius: "7.78%" }}>
    {total ? <canvas ref={canvasRef} role="img" aria-label={options.flatMap((option, index) =>
      votes[index] ? [option.name + "：" + votes[index] + "票"] : []).join("，")} /> : <span className="sand-empty">等待第一份心意</span>}
  </div>;
}
