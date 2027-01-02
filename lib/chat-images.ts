// Finds the images in chat messages, and in the Markdown that plugins show, and makes room
// for a gallery next to them.
//
// bb has no slot for drawing a message's images, so this reads the rendered
// messages. React owns those nodes: they are never moved or removed, only hidden,
// and a gallery gets its own element beside them. Images attached to a message keep
// bb's small thumbnails.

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

/** Images to show together. */
export interface ImageGroup {
  id: number;
  /** The element of ours to draw them in, or bb's own row of thumbnails if they are attached. */
  mount: HTMLElement;
  attached: boolean;
  /** None in a plugin's panel or page. */
  message: ChatMessage | null;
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

/** bb marks what a plugin draws with its id. */
const MESSAGE = ":is([data-message-column], [data-bb-plugin]) [data-markdown-preview]";
const MARKDOWN_IMAGE = "img[data-markdown-image]";
const ATTACHED_IMAGE = "[data-message-column] button.cursor-zoom-in > img";
const MOUNT = "[data-ideal-image-preview]";
const IMAGE_FILE = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i;

const isImage = (element: Element): element is HTMLImageElement => element.tagName === "IMG";
/** The image behind an address: bb adds a version to a local file's once it changes. */
export const file = (src: string) => src.replace(/[?&]v=[\w-]*$/, "");

/** bb links local files as file:// URLs, which a page can't load; its server can read them. */
export function linkedImageSrc(href: string, threadId: string | undefined): string | null {
  const url = URL.canParse(href) ? new URL(href) : null;
  if (url === null || !IMAGE_FILE.test(url.pathname)) return null;
  if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  if (url.protocol !== "file:" || url.hostname !== "" || threadId === undefined) return null;
  return `/api/v1/threads/${threadId}/host-files${url.pathname}`;
}

/** The path of an image that bb reads from a file, or null for one from the web. */
export function localPath(src: string): string | null {
  const encoded = /^\/api\/v1\/(?:threads\/[^/]+\/host-files|hosts\/[^/]+\/files)\/([^?]+)/.exec(src)?.[1];
  if (encoded === undefined) return null;
  const path = decodeURIComponent(encoded);
  return /^[A-Za-z]:\//.test(path) ? path : `/${path}`;
}

function toChatImage(element: HTMLElement, threadId: string | undefined): ChatImage | null {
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
function sourcesIn(block: Element, threadId: string | undefined, rejected: ReadonlySet<string>): Source[] {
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
  threadId: string | undefined,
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

// bb's Thread storage rows have no renderer slot. The Open button carries the
// full storage-relative path, even in search results. Keep bb's button and icon.
function syncStoragePreviews(threadId: string | null) {
  const stale = new Set(document.querySelectorAll<HTMLImageElement>("img[data-ideal-storage-preview]"));
  if (threadId !== null) {
    for (const section of document.querySelectorAll('[data-bb-plugin="bb--core"] [data-info-section]')) {
      if (section.querySelector("h3 button span")?.textContent !== "Thread storage") continue;
      let previousFolder = "";
      for (const button of section.querySelectorAll<HTMLButtonElement>('button[title^="Open "]')) {
        const path = button.title.slice("Open ".length);
        if (!IMAGE_FILE.test(path)) continue;
        const parts = path.split("/");
        if (parts.some((part) => !part || part === "." || part === "..")) continue;
        const icon = button.closest("li")?.querySelector(":scope > span > svg[data-icon]");
        if (!icon) continue;
        const src = `/api/v1/threads/${threadId}/thread-storage/files/${parts.map(encodeURIComponent).join("/")}`;
        const previous = icon.previousElementSibling;
        let preview: HTMLImageElement;
        if (previous instanceof HTMLImageElement && previous.getAttribute("src") === src) {
          preview = previous;
          stale.delete(preview);
        } else {
          preview = new Image();
          preview.dataset.idealStoragePreview = "";
          preview.alt = "";
          preview.loading = "lazy";
          preview.draggable = false;
          preview.onerror = () => { preview.hidden = true; };
          preview.src = src;
          icon.before(preview);
        }
        // bb flattens the tree into one list. Don't mix folders on a grid row.
        const folder = path.slice(0, path.lastIndexOf("/") + 1);
        preview.toggleAttribute("data-ideal-storage-start", folder !== previousFolder);
        previousFolder = folder;
      }
    }
  }
  for (const preview of stale) preview.remove();
}

export function watchChatImages(onChange: (groups: ImageGroup[]) => void, threadId: string | null): ChatImages {
  const rejected = new Set<string>();
  const ids = new WeakMap<HTMLElement, number>();
  let mounts = new Map<HTMLElement, HTMLElement>();
  let hidden = new Set<HTMLElement>();
  let signature = "[]";
  let nextId = 1;
  let frame: number | null = null;

  const createMount = () => {
    const mount = document.createElement("div");
    mount.dataset.idealImagePreview = "";
    return mount;
  };
  const toGroup = (mount: HTMLElement, attached: boolean, message: ChatMessage | null, images: ChatImage[]): ImageGroup => {
    if (!ids.has(mount)) ids.set(mount, nextId++);
    return { id: ids.get(mount)!, mount, attached, message, images };
  };

  const scan = () => {
    frame = null;
    syncStoragePreviews(threadId);
    const nextHidden = new Set<HTMLElement>();
    const nextMounts: typeof mounts = new Map();
    const groups: ImageGroup[] = [];
    for (const element of document.querySelectorAll<HTMLElement>(`${MESSAGE}, ${ATTACHED_IMAGE}`)) {
      const message = toChatMessage(element);
      if (isImage(element)) {
        const image = { src: element.getAttribute("src") ?? "", alt: element.alt };
        // Our own thumbnails look the same, but are in the message's text.
        if (element.closest(MESSAGE) !== null || image.src === "" || rejected.has(image.src)) continue;
        const row = element.parentElement!.parentElement!;
        const last = groups.at(-1);
        if (last?.mount === row) last.images.push(image);
        else groups.push(toGroup(row, true, message, [image]));
        continue;
      }
      for (const { owner, place, sources } of planMessage(element, message?.threadId, rejected, nextHidden)) {
        const mount = mounts.get(owner) ?? createMount();
        nextMounts.set(owner, mount);
        place(mount);
        groups.push(toGroup(mount, false, message, sources.map((source) => source.image)));
      }
    }
    for (const [owner, mount] of mounts) if (!nextMounts.has(owner)) mount.remove();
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
    attributeFilter: ["src", "href", "width", "height", "title"],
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
      syncStoragePreviews(null);
      for (const mount of mounts.values()) mount.remove();
      for (const element of hidden) element.hidden = false;
    },
  };
}
