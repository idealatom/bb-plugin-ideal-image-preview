import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImageGrid } from "@/components/ImageGrid";
import { ImageViewer, type ViewerImage } from "@/components/ImageViewer";
import { file, watchChatImages, type ChatImages, type ImageGroup } from "@/lib/chat-images";

const TIMELINE = '[data-timeline-row-list="top-level"]';

/**
 * Every image of the chat the group is in, in order, starting at one of the group's.
 * Messages often repeat an image; it shows once, where it was opened if it was there.
 */
function openChat(groups: readonly ImageGroup[], group: ImageGroup, index: number) {
  const timeline = group.mount.closest(TIMELINE);
  const opened = new Set(group.images.map((image) => file(image.src)));
  const seen = new Set<string>();
  const images: ViewerImage[] = [];
  for (const other of groups) {
    if (other.mount.closest(TIMELINE) !== timeline) continue;
    let startsGroup = true;
    for (const image of other.images) {
      const key = file(image.src);
      if (seen.has(key) || (other !== group && opened.has(key))) continue;
      seen.add(key);
      images.push({ ...image, key, startsGroup });
      startsGroup = false;
    }
  }
  const start = file(group.images[index]!.src);
  return { images, index: images.findIndex((image) => image.key === start) };
}

export function ChatGallery() {
  const [groups, setGroups] = useState<ImageGroup[]>([]);
  // What was in the chat when the viewer opened, so new messages don't shift it.
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  const chat = useRef<ChatImages | null>(null);

  useEffect(() => {
    const images = watchChatImages(setGroups);
    chat.current = images;
    return images.dispose;
  }, []);

  /** An image that does not load leaves the chat gallery and the open viewer. */
  const reject = (src: string) => {
    chat.current?.reject(src);
    setViewer((current) => {
      if (current === null) return null;
      const loads = (image: ViewerImage) => image.src !== src;
      const images = current.images.filter(loads);
      const index = current.images.slice(0, current.index).filter(loads).length;
      return images.length === 0 ? null : { images, index: Math.min(index, images.length - 1) };
    });
  };

  return (
    <>
      {groups.map((group) =>
        createPortal(
          <ImageGrid
            images={group.images}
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
          onIndexChange={(index) => setViewer({ ...viewer, index })}
          onError={reject}
          onClose={() => setViewer(null)}
        />
      )}
    </>
  );
}
