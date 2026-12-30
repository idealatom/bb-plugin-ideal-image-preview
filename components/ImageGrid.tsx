import type { CSSProperties } from "react";
import { ImageMenu } from "@/components/ImageMenu";
import type { ChatImage } from "@/lib/chat-images";
import { usePortalScopeProps } from "@/lib/portal-scope";
import { cn } from "@/lib/utils";

const MAX_WIDTH = 320;
const MAX_HEIGHT = 256;

/** Reserves the thumbnail's box before the image loads, so the chat does not jump. */
function thumbnailBox({ width, height }: ChatImage): CSSProperties | undefined {
  if (width === undefined || height === undefined) return undefined;
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
  return { width: width * scale, aspectRatio: `${width} / ${height}` };
}

interface ImageGridProps {
  images: readonly ChatImage[];
  /** The most thumbnails to show; the last one says how many images are left. */
  maxTiles: number;
  onOpen: (index: number) => void;
  onError: (src: string) => void;
}

export function ImageGrid({ images, maxTiles, onOpen, onError }: ImageGridProps) {
  const { "data-bb-portaled-overlay": _overlay, ...scope } = usePortalScopeProps();
  const single = images.length === 1;
  const tiles = images.slice(0, maxTiles);
  const more = images.length - tiles.length;
  return (
    <div
      {...scope}
      role="group"
      aria-label={images.length === 1 ? "1 image" : `${images.length} images`}
      className={cn(
        "my-2",
        single ? "flex" : "grid gap-1.5",
        // Two and four fill rows of two; any other number goes in rows of three.
        tiles.length === 2 || tiles.length === 4 ? "max-w-lg grid-cols-2" : "max-w-2xl grid-cols-3",
      )}
    >
      {tiles.map((image, index) => (
        <ImageMenu key={`${index}:${image.src}`} src={image.src}>
          <button
            type="button"
            aria-label={`Open image ${index + 1} of ${images.length}: ${image.alt}`}
            onClick={() => onOpen(index)}
            className={cn(
              "relative cursor-zoom-in! overflow-hidden rounded-lg border border-border bg-card outline-none transition-[filter] hover:brightness-75 focus-visible:ring-2 focus-visible:ring-ring",
              single ? "max-w-[min(100%,20rem)]" : "aspect-[4/3]",
            )}
          >
            <img
              src={image.src}
              alt=""
              onError={() => onError(image.src)}
              style={single ? thumbnailBox(image) : undefined}
              className={single ? "block max-h-64 max-w-full" : "size-full object-contain"}
            />
            {index === tiles.length - 1 && more > 0 && (
              <span className="absolute inset-0 grid place-items-center bg-black/55 text-2xl font-semibold text-white">
                +{more}
              </span>
            )}
          </button>
        </ImageMenu>
      ))}
    </div>
  );
}
