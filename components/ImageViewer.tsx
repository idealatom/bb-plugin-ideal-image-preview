import { experimental_useConversationOutline, useBbNavigate } from "@get-bb/plugin-sdk/app";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { copyImage, ImageMenu } from "@/components/ImageMenu";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useBrowserDimmingModal } from "@/hooks/useBrowserDimmingModal";
import type { ChatImage, ChatMessage } from "@/lib/chat-images";
import { constrainPanZoomOffset, createPanZoomTransform, usePanZoom, type PanZoomView } from "@/lib/pan-zoom";
import { usePortalScopeProps } from "@/lib/portal-scope";
import { cn } from "@/lib/utils";

export interface ViewerImage extends ChatImage {
  key: string;
  message: ChatMessage | null;
  /** Whether the strip leaves a gap before it, where another run of images begins. */
  startsGroup: boolean;
}

interface ImageViewerProps {
  images: readonly ViewerImage[];
  /** The image's index, plus the number of images for each time round. */
  position: number;
  /** Whether the last image leads to the first and back. */
  loop: boolean;
  onPositionChange: (position: number) => void;
  onError: (src: string) => void;
  onClose: () => void;
}

const SCALE_LIMITS = { min: 1, max: 8 };
/** Pointer travel that turns a press into a drag, so releasing it is not a click. */
const DRAG_START_PX = 5;
/** Horizontal travel that turns a drag into a switch to the next or previous image. */
const DRAG_SWITCH_PX = 50;

const CONTROL = "size-11 shrink-0 rounded-full bg-black/45 text-white hover:bg-black/60 hover:text-white";

/** The size of an image that fits the stage. */
const FIT = "max-h-full max-w-full shrink-0 object-contain";

export const wrap = (position: number, count: number) => ((position % count) + count) % count;

/**
 * For a message of the thread, what closes the viewer and goes there; null until bb knows where it is.
 * Undefined for an image outside the chat.
 */
function useShowInChat(threadId: string | undefined, onClose: () => void) {
  const navigate = useBbNavigate();
  const inChat = { enabled: threadId !== undefined };
  const replies = experimental_useConversationOutline(threadId ?? "", "assistant", inChat).items;
  const prompts = experimental_useConversationOutline(threadId ?? "", "user", inChat).items;
  return (message: ChatMessage | null) => {
    if (message === null) return undefined;
    const messageSeq = [...replies, ...prompts].find((item) => item.id === message.id)?.messageSeq;
    if (messageSeq === undefined) return null;
    return () => {
      onClose();
      navigate.toThread(message.threadId, { messageSeq });
    };
  };
}

export function ImageViewer({ images, position, loop, onPositionChange, onError, onClose }: ImageViewerProps) {
  const index = wrap(position, images.length);
  const image = images[index]!;
  const many = images.length > 1;
  useBrowserDimmingModal(true);
  const showInChat = useShowInChat(image.message?.threadId, onClose);
  const showCurrentInChat = showInChat(image.message);

  const content = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  // Any part of a zoomed image can be dragged to where the image is when it fits.
  const constrainView = useCallback((view: PanZoomView) => {
    if (picture.current === null) return view;
    const size = { width: picture.current.offsetWidth, height: picture.current.offsetHeight };
    return constrainPanZoomOffset({ contentSize: size, viewportSize: size, view });
  }, []);
  const { isDragging, pointerHandlers, resetView, view } = usePanZoom({
    constrainView,
    enabled: true,
    limits: SCALE_LIMITS,
    viewportElement: stage,
  });
  const zoomed = view.scale > SCALE_LIMITS.min;

  const show = (next: number) => {
    resetView();
    onPositionChange(next);
  };
  const canStep = (step: number) => many && (loop || images[index + step] !== undefined);
  const move = (step: -1 | 1) => {
    if (canStep(step)) show(position + step);
  };

  // A drag anywhere switches images, and pans an image that is zoomed.
  const press = useRef<{ x: number; y: number } | null>(null);
  const closesOnClick = useRef(false);
  const [swipe, setSwipe] = useState(0);
  const endPress = () => {
    press.current = null;
    setSwipe(0);
  };
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const target = event.target as Element;
    endPress();
    // React also reports presses in the image's menu, which is outside this element.
    const inside = event.currentTarget.contains(target);
    closesOnClick.current = inside && target.closest("img, button, [data-strip]") === null;
    // Control-click opens the menu.
    if (!inside || !event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    if (target.closest("button, [data-strip]")) return;
    press.current = { x: event.clientX, y: event.clientY };
    if (zoomed) pointerHandlers.onPointerDown(event);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (press.current === null) return;
    const deltaX = event.clientX - press.current.x;
    // Releasing a drag over the backdrop also clicks it.
    if (Math.hypot(deltaX, event.clientY - press.current.y) > DRAG_START_PX) closesOnClick.current = false;
    if (zoomed) pointerHandlers.onPointerMove(event);
    else if (many && (swipe !== 0 || Math.abs(deltaX) > DRAG_START_PX)) setSwipe(deltaX);
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (press.current === null) return;
    const deltaX = event.clientX - press.current.x;
    endPress();
    pointerHandlers.onPointerUp(event);
    if (!zoomed && Math.abs(deltaX) >= DRAG_SWITCH_PX) move(deltaX < 0 ? 1 : -1);
  };
  const onPointerCancel = (event: PointerEvent<HTMLElement>) => {
    endPress();
    pointerHandlers.onPointerCancel(event);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.currentTarget.contains(event.target as Node)) return;
    // By the key's place, as a Russian layout has another letter there.
    if (event.code === "KeyC" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) void copyImage(image.src);
      return;
    }
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : null;
    if (step === null || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    move(step);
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
      disabled={!canStep(step)}
      onClick={() => move(step)}
      // The arrows sit at the image's edges, which move from image to image. Their
      // hit area reaches the window's edge, so a second click never lands on the backdrop.
      className={cn(
        CONTROL,
        "pointer-events-auto relative before:absolute before:inset-y-0 before:w-screen disabled:pointer-events-auto disabled:cursor-default",
        step < 0 ? "before:right-0" : "before:left-0",
        zoomed && (step < 0 ? "absolute left-2" : "absolute right-2"),
        step < 0 ? "max-sm:absolute max-sm:left-2" : "max-sm:absolute max-sm:right-2",
      )}
    >
      <Icon name={step < 0 ? "ChevronLeft" : "ChevronRight"} className="size-5" />
    </Button>
  );

  // The neighbours wait beside the image, so a swipe brings the next one in. A slide keeps
  // its element while it moves, and going round in a circle makes a new one.
  const slides = [-1, 0, 1].filter((offset) => offset === 0 || canStep(offset)).map((offset) => {
    const lap = Math.floor((position + offset) / images.length);
    const item = images[wrap(position + offset, images.length)]!;
    const current = offset === 0;
    return (
      <div
        key={`${lap}:${item.key}`}
        aria-hidden={!current}
        style={{ transform: `translateX(calc(${offset * 100}% + ${zoomed ? 0 : swipe}px))` }}
        className={cn(
          "absolute inset-0 flex items-center justify-center p-4",
          swipe === 0 && "transition-transform duration-200 ease-out motion-reduce:transition-none",
        )}
      >
        <img
          src={item.src}
          alt={item.alt}
          onError={() => onError(item.src)}
          draggable={false}
          style={{ transform: current && zoomed ? createPanZoomTransform(view) : undefined }}
          className={cn(FIT, "rounded-md", many && "sm:max-w-[calc(100%-7rem)]")}
        />
      </div>
    );
  });

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          {...usePortalScopeProps()}
          ref={content}
          aria-describedby={undefined}
          className={cn(
            "fixed inset-0 z-50 flex touch-none select-none flex-col overflow-hidden bg-black/90 text-white outline-none duration-150 animate-in fade-in-0 motion-reduce:animate-none",
            isDragging || swipe !== 0 ? "cursor-grabbing" : zoomed ? "cursor-grab" : many && "[&_[data-stage]_img]:cursor-grab",
          )}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus();
          }}
          onClick={() => closesOnClick.current && onClose()}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <DialogPrimitive.Title className="sr-only">Chat images</DialogPrimitive.Title>
          <ImageMenu src={image.src} onShowInChat={showCurrentInChat}>
            <div
              ref={setStage}
              data-stage=""
              className="relative min-h-0 flex-1"
              onContextMenu={(event) => {
                if (!(event.target as Element).closest("img")) event.preventDefault();
              }}
            >
              {slides}
              {/* The arrows stand at the edges of an unseen copy of the image, which a swipe does not move. */}
              <div
                className={cn(
                  "pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-3 p-4 transition-opacity duration-150",
                  swipe !== 0 && "opacity-0",
                )}
              >
                {many && arrow(-1)}
                <img
                  ref={picture}
                  src={image.src}
                  alt=""
                  className={cn(FIT, "invisible", many && "sm:max-w-[calc(100%-7rem)]")}
                />
                {many && arrow(1)}
              </div>
            </div>
          </ImageMenu>
          <div className={cn("relative z-10 flex flex-col items-center gap-1 pb-3 text-sm", zoomed && "bg-black")}>
            <div className="flex max-w-full items-center gap-3 px-4">
              <p role="status" className="truncate">
                {many && `${index + 1} / ${images.length} · `}
                {image.alt}
              </p>
              {showCurrentInChat !== undefined && (
                <Button
                  variant="ghost"
                  disabled={showCurrentInChat === null}
                  onClick={() => showCurrentInChat?.()}
                  className="h-8 shrink-0 rounded-full bg-white/10 px-3 text-white hover:bg-white/20 hover:text-white"
                >
                  Show in chat
                </Button>
              )}
            </div>
            {many && (
              <div
                ref={strip}
                data-strip=""
                className="relative flex max-w-full touch-pan-x gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]"
              >
                {images.map((item, i) => (
                  <ImageMenu key={item.key} src={item.src} onShowInChat={showInChat(item.message)}>
                    <button
                      type="button"
                      aria-label={`Show image ${i + 1} of ${images.length}: ${item.alt}`}
                      aria-current={i === index}
                      onClick={() => show(position - index + i)}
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
                  </ImageMenu>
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
