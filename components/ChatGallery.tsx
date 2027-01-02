import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBbContext, useSettings } from "@get-bb/plugin-sdk/app";
import { ImageGrid } from "@/components/ImageGrid";
import { ImageViewer, wrap, type ViewerImage } from "@/components/ImageViewer";
import { file, watchChatImages, type ChatImages, type ImageGroup } from "@/lib/chat-images";
import { GRIDS } from "@/lib/grids";

const storageList = "[data-info-section] ul:has(img[data-ideal-storage-preview]:not([hidden]))";
const storageTile = "[data-info-section] li:has(img[data-ideal-storage-preview]:not([hidden]))";
const storageStyles = `
  ${storageList} {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 108px), 1fr));
    column-gap: 8px;
  }
  :where(${storageList}) > li { grid-column: 1 / -1; }
  ${storageTile} {
    grid-column: auto;
    flex-direction: column;
    height: auto;
    gap: 2px;
    margin: 4px 0;
    padding: 0 !important;
  }
  ${storageTile}:has(img[data-ideal-storage-start]) { grid-column-start: 1; }
  ${storageTile} > span[aria-hidden], ${storageTile} img + svg { display: none; }
  ${storageTile} > span:has(> img) {
    position: relative;
    width: 100%;
    height: auto;
    aspect-ratio: 3 / 2;
    border-radius: 6px;
    background: var(--card);
    box-shadow: 0 0 0 1px var(--border);
  }
  ${storageTile} img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: inherit;
  }
  ${storageTile} > span:last-child { width: 100%; justify-content: center; padding: 0; }
  ${storageTile} button[aria-label="Open file in tab"] {
    position: absolute;
    top: 4px;
    right: 4px;
    background: var(--card);
  }
`;

/** What the viewer goes through: a chat, or all that a plugin shows in one place. */
const placeOf = ({ mount }: ImageGroup) =>
  mount.closest('[data-timeline-row-list="top-level"]') ?? mount.closest("[data-bb-plugin]");

/**
 * Every image of the place the group is in, in order, starting at one of the group's.
 * Messages often repeat an image; it shows once, where it was opened if it was there.
 */
function openChat(groups: readonly ImageGroup[], group: ImageGroup, index: number) {
  const place = placeOf(group);
  const opened = new Set(group.images.map((image) => file(image.src)));
  const seen = new Set<string>();
  const images: ViewerImage[] = [];
  for (const other of groups) {
    if (placeOf(other) !== place) continue;
    let startsGroup = true;
    for (const image of other.images) {
      const key = file(image.src);
      if (seen.has(key) || (other !== group && opened.has(key))) continue;
      seen.add(key);
      images.push({ ...image, key, message: other.message, startsGroup });
      startsGroup = false;
    }
  }
  const start = file(group.images[index]!.src);
  return { images, position: images.findIndex((image) => image.key === start) };
}

/** Leaves bb's images alone until the settings are there, so the grid does not change its size. */
export function ChatGallery() {
  const settings = useSettings().values;
  if (settings === undefined) return null;
  return <Gallery loop={settings.loop === true} maxTiles={GRIDS[settings.grid as keyof typeof GRIDS]} />;
}

function Gallery({ loop, maxTiles }: { loop: boolean; maxTiles: number }) {
  const { threadId } = useBbContext();
  const [groups, setGroups] = useState<ImageGroup[]>([]);
  // What was in the chat when the viewer opened, so new messages don't shift it.
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; position: number } | null>(null);
  const chat = useRef<ChatImages | null>(null);

  useEffect(() => {
    const images = watchChatImages(setGroups, threadId);
    chat.current = images;
    return images.dispose;
  }, [threadId]);

  // A click on bb's thumbnail of an attached image opens this viewer, not bb's own.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const thumbnail = event.target instanceof Element ? event.target.closest("button") : null;
      const src = thumbnail?.querySelector("img")?.getAttribute("src");
      const group = groups.find(({ attached, mount }) => attached && mount === thumbnail?.parentElement);
      const index = group?.images.findIndex((image) => image.src === src) ?? -1;
      if (group === undefined || index < 0) return;
      event.stopPropagation();
      setViewer(openChat(groups, group, index));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [groups]);

  /** An image that does not load leaves the chat gallery and the open viewer. */
  const reject = (src: string) => {
    chat.current?.reject(src);
    setViewer((current) => {
      if (current === null) return null;
      const loads = (image: ViewerImage) => image.src !== src;
      const images = current.images.filter(loads);
      if (images.length === current.images.length) return current;
      const index = wrap(current.position, current.images.length);
      const position = current.images.slice(0, index).filter(loads).length;
      return images.length === 0 ? null : { images, position: Math.min(position, images.length - 1) };
    });
  };

  return (
    <>
      <style>{storageStyles}</style>
      {groups.filter((group) => !group.attached).map((group) =>
        createPortal(
          <ImageGrid
            images={group.images}
            maxTiles={maxTiles}
            onOpen={(index) => setViewer(openChat(groups, group, index))}
            onError={reject}
          />,
          group.mount,
          String(group.id),
        ),
      )}
      {viewer && (
        <ImageViewer
          {...viewer}
          loop={loop}
          onPositionChange={(position) => setViewer({ ...viewer, position })}
          onError={reject}
          onClose={() => setViewer(null)}
        />
      )}
    </>
  );
}
