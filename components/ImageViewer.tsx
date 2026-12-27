import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useBrowserDimmingModal } from "@/hooks/useBrowserDimmingModal";
import type { ChatImage } from "@/lib/chat-images";
import { constrainPanZoomOffset, createPanZoomTransform, usePanZoom, type PanZoomView } from "@/lib/pan-zoom";
import { usePortalScopeProps } from "@/lib/portal-scope";
import { cn } from "@/lib/utils";

export interface ViewerImage extends ChatImage {
  key: string;
  /** Whether the strip leaves a gap before it, where another run of images begins. */
  startsGroup: boolean;
}

interface ImageViewerProps {
  images: readonly ViewerImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onError: (src: string) => void;
  onClose: () => void;
}

const SCALE_LIMITS = { min: 1, max: 8 };
/** Pointer travel that turns a press into a drag, so releasing it is not a click. */
const DRAG_START_PX = 5;
/** Horizontal travel that turns a drag into a switch to the next or previous image. */
const DRAG_SWITCH_PX = 50;

const CONTROL = "size-11 shrink-0 rounded-full bg-black/45 text-white hover:bg-black/60 hover:text-white";

export function ImageViewer({ images, index, onIndexChange, onError, onClose }: ImageViewerProps) {
  const image = images[index]!;
  const many = images.length > 1;
  useBrowserDimmingModal(true);

  const content = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const constrainView = useCallback(
    (view: PanZoomView) => {
      if (picture.current === null || stage === null) return view;
      return constrainPanZoomOffset({
        contentSize: { width: picture.current.offsetWidth, height: picture.current.offsetHeight },
        viewportSize: { width: stage.clientWidth, height: stage.clientHeight },
        view,
      });
    },
    [stage],
  );
  const { isDragging, pointerHandlers, resetView, view } = usePanZoom({
    constrainView,
    enabled: true,
    limits: SCALE_LIMITS,
    viewportElement: stage,
  });
  const zoomed = view.scale > SCALE_LIMITS.min;

  const show = (next: number) => {
    if (next < 0 || next >= images.length) return;
    resetView();
    onIndexChange(next);
  };

  // Dragging an image that is not zoomed switches images; a zoomed one pans.
  const press = useRef<{ x: number; y: number; swipes: boolean } | null>(null);
  const dragged = useRef(false);
  const [swipe, setSwipe] = useState(0);
  const endPress = () => {
    press.current = null;
    setSwipe(0);
  };
  const onPointerDown = (event: PointerEvent) => {
    endPress();
    dragged.current = false;
    if (!event.isPrimary || event.button !== 0) return;
    const onButton = (event.target as Element).closest("button") !== null;
    press.current = { x: event.clientX, y: event.clientY, swipes: many && !zoomed && !onButton };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (press.current === null) return;
    const deltaX = event.clientX - press.current.x;
    if (Math.hypot(deltaX, event.clientY - press.current.y) > DRAG_START_PX) dragged.current = true;
    if (dragged.current && press.current.swipes) setSwipe(deltaX);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (press.current === null) return;
    const { x, swipes } = press.current;
    endPress();
    const deltaX = event.clientX - x;
    if (swipes && Math.abs(deltaX) >= DRAG_SWITCH_PX) show(index + (deltaX < 0 ? 1 : -1));
  };
  const onClick = (event: MouseEvent) => {
    // Releasing a drag over the backdrop also clicks it.
    if (!dragged.current && !(event.target as Element).closest("img, button, [data-strip]")) onClose();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    show(index + step);
  };

  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const current = strip.current?.children[index];
    if (!strip.current || !(current instanceof HTMLElement)) return;
    strip.current.scrollLeft = current.offsetLeft - (strip.current.clientWidth - current.offsetWidth) / 2;
  }, [index]);

  const arrow = (step: -1 | 1) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={step < 0 ? "Previous image" : "Next image"}
      disabled={images[index + step] === undefined}
      onClick={() => show(index + step)}
      // The arrows sit at the image's edges, which move from image to image. Their
      // hit area reaches the window's edge, so a second click never lands on the backdrop.
      className={cn(
        CONTROL,
        "relative z-10 before:absolute before:inset-y-0 before:w-screen disabled:pointer-events-auto disabled:cursor-default",
        step < 0 ? "before:right-0" : "before:left-0",
        zoomed && (step < 0 ? "absolute left-2" : "absolute right-2"),
        step < 0 ? "max-sm:absolute max-sm:left-2" : "max-sm:absolute max-sm:right-2",
      )}
    >
      <Icon name={step < 0 ? "ChevronLeft" : "ChevronRight"} className="size-5" />
    </Button>
  );

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          {...usePortalScopeProps()}
          ref={content}
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex touch-none select-none flex-col overflow-hidden bg-black/90 text-white outline-none duration-150 animate-in fade-in-0 motion-reduce:animate-none"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus();
          }}
          onClick={onClick}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={endPress}
        >
          <DialogPrimitive.Title className="sr-only">Chat images</DialogPrimitive.Title>
          <div ref={setStage} className="relative flex min-h-0 flex-1 items-center justify-center gap-3 p-4">
            {many && arrow(-1)}
            <img
              key={image.key}
              ref={picture}
              src={image.src}
              alt={image.alt}
              onError={() => onError(image.src)}
              draggable={false}
              style={{
                transform: zoomed ? createPanZoomTransform(view) : swipe !== 0 ? `translateX(${swipe}px)` : undefined,
              }}
              className={cn(
                "max-h-full max-w-full shrink-0 rounded-md object-contain",
                many && "sm:max-w-[calc(100%-7rem)]",
                (zoomed || many) && (isDragging || swipe !== 0 ? "cursor-grabbing" : "cursor-grab"),
              )}
              {...(zoomed ? pointerHandlers : {})}
            />
            {many && arrow(1)}
          </div>
          <div className="relative z-10 flex flex-col items-center gap-2 pb-3 text-sm">
            <p role="status" className="max-w-full truncate px-4">
              {many && `${index + 1} / ${images.length} · `}
              {image.alt}
            </p>
            {many && (
              <div
                ref={strip}
                data-strip=""
                className="relative flex max-w-full touch-pan-x gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]"
              >
                {images.map((item, i) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-label={`Show image ${i + 1} of ${images.length}: ${item.alt}`}
                    aria-current={i === index}
                    onClick={() => show(i)}
                    className={cn(
                      "size-20 shrink-0 cursor-pointer overflow-hidden rounded-md bg-white/10 outline-none ring-white transition-opacity focus-visible:ring-2",
                      i === index ? "ring-2" : "opacity-55 hover:opacity-100",
                      item.startsGroup && i > 0 && "ml-3",
                    )}
                  >
                    <img
                      src={item.src}
                      alt=""
                      loading="lazy"
                      draggable={false}
                      onError={() => onError(item.src)}
                      className="size-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
          {zoomed && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fit image to screen"
              onClick={resetView}
              className={cn(CONTROL, "absolute left-2 top-2 z-10")}
            >
              <Icon name="Minimize2" className="size-5" />
            </Button>
          )}
          <DialogPrimitive.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close image viewer"
              className={cn(CONTROL, "absolute right-2 top-2 z-10")}
            >
              <Icon name="X" className="size-5" />
            </Button>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
