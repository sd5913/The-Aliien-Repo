import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Modal } from "../../../components/ui/Modal";
import { useLocale } from "../../../i18n/LocaleProvider";

const avatarSize = 512;
const arrowDirections: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

function clampPosition(value: number) {
  return Math.max(0, Math.min(1, value));
}

interface AvatarCropDialogProps {
  file: File;
  onCancel: () => void;
  onApply: (avatar: Blob) => Promise<void>;
}

export function AvatarCropDialog({ file, onCancel, onApply }: AvatarCropDialogProps) {
  const { t } = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const submitting = useRef(false);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [position, setPosition] = useState({ x: .5, y: .5 });
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"image.processing" | "image.uploadFailed" | null>(null);
  const cropSize = image ? Math.min(image.naturalWidth, image.naturalHeight) / zoom : 0;

  useEffect(() => {
    cancelButton.current?.focus();
    const source = URL.createObjectURL(file);
    const decoded = new Image();
    decoded.onload = () => {
      if (decoded.naturalWidth && decoded.naturalHeight) setImage(decoded);
      else setError("image.processing");
    };
    decoded.onerror = () => setError("image.processing");
    decoded.src = source;
    return () => {
      decoded.onload = null;
      decoded.onerror = null;
      URL.revokeObjectURL(source);
    };
  }, [file]);

  useLayoutEffect(() => {
    if (!image) return;
    const context = canvas.current?.getContext("2d");
    if (!context) { setError("image.processing"); return; }
    const x = (image.naturalWidth - cropSize) * position.x;
    const y = (image.naturalHeight - cropSize) * position.y;
    try {
      context.clearRect(0, 0, avatarSize, avatarSize);
      context.drawImage(image, x, y, cropSize, cropSize, 0, 0, avatarSize, avatarSize);
    } catch {
      setError("image.processing");
    }
  }, [image, cropSize, position]);

  const moveImage = (dx: number, dy: number, previewSize: number) => {
    if (!image || busy || !previewSize) return;
    const horizontalRoom = image.naturalWidth - cropSize;
    const verticalRoom = image.naturalHeight - cropSize;
    setPosition((previous) => ({
      x: horizontalRoom ? clampPosition(previous.x - dx * cropSize / previewSize / horizontalRoom) : previous.x,
      y: verticalRoom ? clampPosition(previous.y - dy * cropSize / previewSize / verticalRoom) : previous.y,
    }));
  };

  const startDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!image || busy || drag.current || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    const previous = drag.current;
    if (previous?.id !== event.pointerId) return;
    moveImage(event.clientX - previous.x, event.clientY - previous.y, event.currentTarget.clientWidth);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const close = () => { if (!submitting.current) onCancel(); };

  const handleDialogKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), canvas[tabindex='0']");
    const target = event.shiftKey ? controls[controls.length - 1] : controls[0];
    const boundary = event.shiftKey ? controls[0] : controls[controls.length - 1];
    if (target && document.activeElement === boundary) {
      event.preventDefault();
      target.focus();
    }
  };

  const apply = async () => {
    const preview = canvas.current;
    if (!image || !preview || submitting.current || error === "image.processing") return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    let failure: "image.processing" | "image.uploadFailed" = "image.processing";
    try {
      const avatar = await new Promise<Blob | null>((resolve) => preview.toBlob(resolve, "image/png"));
      if (!avatar) { setError("image.processing"); return; }
      failure = "image.uploadFailed";
      await onApply(avatar);
    } catch {
      setError(failure);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="avatar-crop" onKeyDown={handleDialogKey}>
      <Modal title={t("profile.cropAvatar")} onClose={close} actions={<>
        <button ref={cancelButton} type="button" className="button-soft" disabled={busy} onClick={close}>{t("common.cancel")}</button>
        <button type="button" className="purple-button" disabled={!image || busy || error === "image.processing"} onClick={() => void apply()}>
          {t(busy ? "profile.avatarUploading" : "profile.applyCrop")}
        </button>
      </>}>
        <canvas
          ref={canvas}
          className="avatar-crop-preview"
          width={avatarSize}
          height={avatarSize}
          tabIndex={image && !busy ? 0 : -1}
          role="group"
          aria-label={t("profile.cropPreview")}
          aria-describedby="avatar-crop-hint"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onLostPointerCapture={() => { drag.current = null; }}
          onKeyDown={(event) => {
            const direction = arrowDirections[event.key];
            if (!direction) return;
            event.preventDefault();
            const width = event.currentTarget.clientWidth;
            moveImage(direction[0] * width * .06, direction[1] * width * .06, width);
          }}
        />
        <p id="avatar-crop-hint">{t("profile.cropHint")}</p>
        <label className="avatar-crop-zoom">
          {t("profile.cropZoom")}
          <input type="range" min={1} max={4} step={0.01} value={zoom} disabled={!image || busy} onChange={(event) => setZoom(event.target.valueAsNumber)} />
        </label>
        {error && <p role="alert">{t(error)}</p>}
      </Modal>
    </div>
  );
}
