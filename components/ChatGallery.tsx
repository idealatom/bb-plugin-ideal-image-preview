import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSettings } from "@get-bb/plugin-sdk/app";
import { ImageGrid } from "@/components/ImageGrid";
import { ImageViewer, wrap, type ViewerImage } from "@/components/ImageViewer";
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
      images.push({ ...image, key, message: other.message, startsGroup });
      startsGroup = false;
    }
  }
  const start = file(group.images[index]!.src);
  return { images, position: images.findIndex((image) => image.key === start) };
}

export function ChatGallery() {
  const loop = useSettings().values?.loop === true;
  const [groups, setGroups] = useState<ImageGroup[]>([]);
  // What was in the chat when the viewer opened, so new messages don't shift it.
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; position: number } | null>(null);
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
      if (images.length === current.images.length) return current;
      const index = wrap(current.position, current.images.length);
      const position = current.images.slice(0, index).filter(loads).length;
      return images.length === 0 ? null : { images, position: Math.min(position, images.length - 1) };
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
          loop={loop}
          onPositionChange={(position) => setViewer({ ...viewer, position })}
          onError={reject}
          onClose={() => setViewer(null)}
        />
      )}
    </>
  );
}
