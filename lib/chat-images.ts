// Finds the images in chat messages and makes room for a gallery next to them.
//
// bb has no slot for drawing a message's images, so this reads the rendered
// messages. React owns those nodes: they are never moved or removed, only hidden,
// and a gallery gets its own element beside them.

export interface ChatImage {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
}

/** Images to show together, and the element of ours to draw them in. */
export interface ImageGroup {
  id: number;
  mount: HTMLElement;
  message: ChatMessage;
  images: ChatImage[];
}

export interface ChatImages {
  /** Leaves out an image that does not load: its link or bb's own image stays. */
  reject(src: string): void;
  dispose(): void;
}

interface Source {
  element: HTMLElement;
  image: ChatImage;
}

interface PlannedGroup {
  /** The first element the images come from; the gallery keeps its mount while this stays. */
  owner: HTMLElement;
  /** Where the gallery goes: after a block of the message, or at the end of a list item. */
  place: (mount: HTMLElement) => void;
  sources: Source[];
}

const MESSAGE = "[data-message-column] [data-markdown-preview]";
const MARKDOWN_IMAGE = "img[data-markdown-image]";
const MOUNT = "[data-ideal-image-preview]";
const IMAGE_FILE = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i;

const isImage = (element: Element): element is HTMLImageElement => element.tagName === "IMG";
/** The image behind an address: bb adds a version to a local file's once it changes. */
export const file = (src: string) => src.replace(/[?&]v=[\w-]*$/, "");

/** bb links local files as file:// URLs, which a page can't load; its server can read them. */
export function linkedImageSrc(href: string, threadId: string): string | null {
  const url = URL.canParse(href) ? new URL(href) : null;
  if (url === null || !IMAGE_FILE.test(url.pathname)) return null;
  if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  if (url.protocol !== "file:" || url.hostname !== "") return null;
  return `/api/v1/threads/${threadId}/host-files${url.pathname}`;
}

/** The path of an image that bb reads from a file, or null for one from the web. */
export function localPath(src: string): string | null {
  const encoded = /^\/api\/v1\/threads\/[^/]+\/host-files\/([^?]+)/.exec(src)?.[1];
  if (encoded === undefined) return null;
  const path = decodeURIComponent(encoded);
  return /^[A-Za-z]:\//.test(path) ? path : `/${path}`;
}

function toChatImage(element: HTMLElement, threadId: string): ChatImage | null {
  if (isImage(element)) {
    const src = element.getAttribute("src");
    if (!src) return null;
    const width = Number(element.getAttribute("width"));
    const height = Number(element.getAttribute("height"));
    return { src, alt: element.alt, ...(width > 0 && height > 0 ? { width, height } : {}) };
  }
  const src = linkedImageSrc(element.getAttribute("href") ?? "", threadId);
  return src === null ? null : { src, alt: element.textContent?.trim() || src.split("/").pop()! };
}

/** The images a block shows, except where moving one would lose its table cell or link. */
function sourcesIn(block: Element, threadId: string, rejected: ReadonlySet<string>): Source[] {
  const sources: Source[] = [];
  for (const element of block.querySelectorAll<HTMLElement>(`${MARKDOWN_IMAGE}, a[href]`)) {
    const pluginRoot = element.closest("[data-bb-plugin]");
    if (pluginRoot !== null && block.contains(pluginRoot)) continue;
    if (isImage(element) ? element.closest("a, table") : element.querySelector("img")) continue;
    const image = toChatImage(element, threadId);
    if (image !== null && !rejected.has(image.src)) sources.push({ element, image });
  }
  return sources;
}

/** Whether a block says nothing besides its images and links to images. */
function isBare(block: Element, sources: readonly Source[]): boolean {
  if (block.querySelectorAll(MARKDOWN_IMAGE).length > sources.filter((s) => isImage(s.element)).length) return false;
  const text = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  while (text.nextNode()) {
    const node = text.currentNode as Text;
    if (node.parentElement?.closest(MOUNT)) continue;
    if (/[\p{L}\p{N}]/u.test(node.data) && !sources.some((s) => s.element.contains(node))) return false;
  }
  return true;
}

/** The message an element draws, which bb names in the timeline row around it. */
function toChatMessage(element: Element): ChatMessage | null {
  const id = element.closest("[data-timeline-row-id]")?.getAttribute("data-timeline-row-id") ?? "";
  const threadId = /^thr_[A-Za-z0-9_-]+/.exec(id)?.[0];
  return threadId === undefined ? null : { id, threadId };
}

/** One gallery per run of images: neighbours with no text between them share one. */
function planMessage(
  content: Element,
  threadId: string,
  rejected: ReadonlySet<string>,
  hide: Set<HTMLElement>,
): PlannedGroup[] {
  const blocks = [...content.children].filter((block) => !block.matches(MOUNT)) as HTMLElement[];
  const perBlock = blocks.map((block) => sourcesIn(block, threadId, rejected));
  // A link to an image the message already shows, or already links to, adds nothing.
  const shown = new Set(perBlock.flat().filter((s) => isImage(s.element)).map((s) => file(s.image.src)));

  const groups: PlannedGroup[] = [];
  let previous: PlannedGroup | null = null;
  for (const [index, block] of blocks.entries()) {
    const all = perBlock[index]!;
    const bare = isBare(block, all);
    const inFlow: Source[] = [];
    for (const source of all) {
      if (isImage(source.element)) {
        hide.add(source.element);
        const item = source.element.closest("li");
        if (item !== null && block.contains(item)) {
          const last = groups.at(-1);
          if (last?.owner === item) last.sources.push(source);
          else groups.push({ owner: item, place: (mount) => item.lastChild !== mount && item.append(mount), sources: [source] });
          continue;
        }
      } else if (shown.has(file(source.image.src))) continue;
      else shown.add(file(source.image.src));
      inFlow.push(source);
    }
    if (all.length > 0 && bare && all.every((s) => isImage(s.element)) && inFlow.length === all.length) hide.add(block);

    const place = (mount: HTMLElement) => {
      if (block.nextSibling !== mount) block.after(mount);
    };
    if (previous !== null && bare && inFlow.length > 0) {
      previous.sources.push(...inFlow);
      previous.place = place;
    } else if (inFlow.length > 0) {
      previous = { owner: block, place, sources: inFlow };
      groups.push(previous);
    } else previous = null;
  }
  return groups;
}

export function watchChatImages(onChange: (groups: ImageGroup[]) => void): ChatImages {
  const rejected = new Set<string>();
  let mounts = new Map<HTMLElement, { id: number; mount: HTMLElement }>();
  let hidden = new Set<HTMLElement>();
  let signature = "[]";
  let nextId = 1;
  let frame: number | null = null;

  const createMount = () => {
    const mount = document.createElement("div");
    mount.dataset.idealImagePreview = "";
    return { id: nextId++, mount };
  };

  const scan = () => {
    frame = null;
    const nextHidden = new Set<HTMLElement>();
    const nextMounts: typeof mounts = new Map();
    const groups: ImageGroup[] = [];
    for (const content of document.querySelectorAll(MESSAGE)) {
      const message = toChatMessage(content);
      if (message === null) continue;
      for (const { owner, place, sources } of planMessage(content, message.threadId, rejected, nextHidden)) {
        const entry = mounts.get(owner) ?? createMount();
        nextMounts.set(owner, entry);
        place(entry.mount);
        groups.push({ ...entry, message, images: sources.map((source) => source.image) });
      }
    }
    for (const [owner, { mount }] of mounts) if (!nextMounts.has(owner)) mount.remove();
    for (const element of hidden) if (!nextHidden.has(element)) element.hidden = false;
    for (const element of nextHidden) if (!element.hidden) element.hidden = true;
    mounts = nextMounts;
    hidden = nextHidden;

    const nextSignature = JSON.stringify(groups.map(({ id, images }) => [id, images]));
    if (nextSignature === signature) return;
    signature = nextSignature;
    onChange(groups);
  };

  const schedule = () => {
    frame ??= requestAnimationFrame(scan);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "href", "width", "height"],
  });
  schedule();

  return {
    reject(src) {
      rejected.add(src);
      schedule();
    },
    dispose() {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      for (const { mount } of mounts.values()) mount.remove();
      for (const element of hidden) element.hidden = false;
    },
  };
}
