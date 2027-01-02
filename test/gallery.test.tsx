import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const app = await loadPluginApp(() => import("../app"));

const image = (name: string, size = 'width="1600" height="800"') =>
  `<img data-markdown-image="" src="/files/${name}.png" alt="${name}" ${size}>`;
const link = (name: string, text = name) => `<a href="file:///tmp/${name}.png">${text}</a>`;
const linkSrc = (name: string) => `/api/v1/threads/thr_one/host-files/tmp/${name}.png`;

function chat(...messages: string[]) {
  const timeline = document.createElement("div");
  timeline.dataset.timelineRowList = "top-level";
  timeline.innerHTML = messages
    .map(
      (html, i) =>
        `<div data-timeline-row-id="thr_one:assistant:${i}"><div data-message-column="assistant"><div data-markdown-preview="">${html}</div></div></div>`,
    )
    .join("");
  document.body.append(timeline);
  return timeline;
}

/** Puts a message of the user's above the chat's first one, with images attached the way bb shows them. */
function attach(timeline: Element, ...names: string[]) {
  const thumbnails = names.map(
    (name) => `<button type="button" class="cursor-zoom-in" aria-label="${name}"><img src="/attached/${name}.png" alt="${name}"></button>`,
  );
  timeline.insertAdjacentHTML(
    "afterbegin",
    `<div data-timeline-row-id="thr_one:user-seed:1"><div data-message-column=""><div data-markdown-preview=""><p>Look</p></div><div><div>${thumbnails.join("")}</div></div></div></div>`,
  );
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  });

let slot: ReturnType<typeof renderSlot>;

async function start(settings: { loop?: boolean; grid?: string } = {}) {
  slot = renderSlot(app.appOverlays[0]!, {}, {
    context: { threadId: "thr_one" },
    settings: { loop: false, grid: "2x2", ...settings },
    conversationOutlines: {
      thr_one: {
        assistant: [0, 1].map((i) => ({
          id: `thr_one:assistant:${i}`,
          messageSeq: 10 + i,
          role: "assistant",
          preview: "",
          senderThreadId: null,
          attachmentSummary: null,
        })),
      },
    },
  });
  await settle();
}

/** The names of the images in each gallery, in document order. */
const galleries = () =>
  [...document.querySelectorAll<HTMLElement>("[data-ideal-image-preview]")].map((mount) =>
    within(mount)
      .getAllByRole("button")
      .map((tile) => tile.getAttribute("aria-label")!.split(": ")[1]),
  );
const viewer = () => screen.queryByRole("dialog");
const status = () => within(viewer()!).getByRole("status").textContent;
const shown = () => within(viewer()!).getByRole<HTMLImageElement>("img");
/** The images on the stage, left to right, with where each is. */
const slides = () =>
  [...viewer()!.querySelectorAll<HTMLImageElement>("[data-stage] img:not(.invisible)")].map((img) => [
    img.alt,
    img.parentElement!.style.transform,
  ]);
const at = (clientX: number, clientY = 300) => ({ isPrimary: true, button: 0, pointerId: 1, clientX, clientY });
const thumbnails = () => within(viewer()!).getAllByRole("button", { name: /^Show image/ });
const tile = (name: string) => screen.getByRole("button", { name: new RegExp(`^Open image .*: ${name}$`) });

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

it("groups neighbouring images and keeps text between them", async () => {
  const timeline = chat(
    `<p>Before</p><p>${image("a")}</p><p>${image("b")}\n${image("c")}</p><p>After</p><p>${image("d")}</p><p>End</p>`,
  );
  await start();
  expect(galleries()).toEqual([["a", "b", "c"], ["d"]]);
  const visible = [...timeline.querySelector("[data-markdown-preview]")!.children]
    .filter((child) => !(child as HTMLElement).hidden)
    .map((child) => (child.matches("[data-ideal-image-preview]") ? "gallery" : child.textContent));
  expect(visible).toEqual(["Before", "gallery", "After", "gallery", "End"]);
});

it("previews links to image files once and keeps their text", async () => {
  const timeline = chat(
    `<p>${image("a")}</p><p>${link("x", "Close-up")} · ${link("y")} · ${link("x")} · <a href="https://example.org/page">page</a></p>`,
  );
  await start();
  expect(galleries()).toEqual([["a"], ["Close-up", "y"]]);
  expect(timeline.querySelectorAll("p")[1]!.hidden).toBe(false);
  expect(tile("y").querySelector("img")!.getAttribute("src")).toBe(linkSrc("y"));
});

it("leaves images in tables and links to bb, and list images in their item", async () => {
  const timeline = chat(
    `<table><tbody><tr><td>${image("cell")}</td></tr></tbody></table><p><a href="https://example.org">${image("linked")}</a></p><ul><li>one ${image("one")}</li><li>two ${image("two")}</li></ul>`,
  );
  await start();
  expect(galleries()).toEqual([["one"], ["two"]]);
  expect([...timeline.querySelectorAll("li")].map((item) => item.querySelectorAll("[data-ideal-image-preview]").length)).toEqual([1, 1]);
  expect(timeline.querySelector<HTMLElement>("td img")!.hidden).toBe(false);
  expect(timeline.querySelector<HTMLElement>("a img")!.hidden).toBe(false);
});

it("gives an image that does not load back to bb", async () => {
  const timeline = chat(`<p>${image("a")}</p><p>${link("gone")}</p>`);
  await start();
  expect(galleries()).toEqual([["a", "gone"]]);
  fireEvent.error(tile("gone").querySelector("img")!);
  await settle();
  expect(galleries()).toEqual([["a"]]);
  fireEvent.error(tile("a").querySelector("img")!);
  await settle();
  expect(galleries()).toEqual([]);
  expect(timeline.querySelector("p")!.hidden).toBe(false);
  expect(timeline.querySelector("img")!.hidden).toBe(false);
});

it("follows a streaming message and cleans up after itself", async () => {
  const timeline = chat(`<p>${image("a")}</p>`);
  const before = timeline.innerHTML;
  await start();
  const mount = document.querySelector("[data-ideal-image-preview]");
  const paragraph = document.createElement("p");
  paragraph.innerHTML = image("b");
  timeline.querySelector("[data-markdown-preview]")!.append(paragraph);
  await settle();
  expect(galleries()).toEqual([["a", "b"]]);
  expect(document.querySelector("[data-ideal-image-preview]")).toBe(mount);

  paragraph.remove();
  await settle();
  slot.lifecycle.unmount();
  expect(timeline.innerHTML).toBe(before);
});

const storageRow = (path: string) =>
  `<li><span><svg data-icon="Code"></svg></span><span><button title="Open ${path}">file</button></span></li>`;

it("updates grid row breaks when a storage folder collapses", async () => {
  const panel = document.createElement("div");
  panel.dataset.bbPlugin = "bb--core";
  panel.innerHTML = `<section data-info-section><h3><button><span>Thread storage</span></button></h3>
    <ul>${["Attachments/a.png", "Attachments/b.png", "c.png"].map(storageRow).join("")}</ul></section>`;
  document.body.append(panel);
  await start();
  const starts = () => [...panel.querySelectorAll("img")].map((img) => img.hasAttribute("data-ideal-storage-start"));
  expect(starts()).toEqual([true, false, true]);
  for (const item of panel.querySelectorAll("li:not(:last-child)")) item.remove();
  await settle();
  expect(starts()).toEqual([false]);
});

it("previews only Thread storage image rows and keeps bb's file button", async () => {
  const panel = document.createElement("div");
  panel.dataset.bbPlugin = "bb--core";
  panel.innerHTML = `
    <section data-info-section><h3><button><span>Thread storage</span></button></h3>
      <ul>${storageRow("Attachments/a #1.PNG")}${storageRow("note.txt")}${storageRow("../other.png")}</ul>
    </section>
    <section data-info-section><h3><button><span>Files</span></button></h3><ul>${storageRow("other.png")}</ul></section>`;
  document.body.append(panel);
  const before = panel.innerHTML;
  const button = panel.querySelector("li button")!;
  await start();
  expect(panel.querySelectorAll("img")).toHaveLength(1);
  expect(panel.querySelector("img")!.getAttribute("src")).toBe(
    "/api/v1/threads/thr_one/thread-storage/files/Attachments/a%20%231.PNG",
  );
  expect(panel.querySelector("li button")).toBe(button);
  expect(galleries()).toEqual([]);

  const list = panel.querySelector("ul")!;
  list.insertAdjacentHTML("beforeend", storageRow("chart.webp"));
  await settle();
  expect(panel.querySelectorAll("img")).toHaveLength(2);
  const last = list.lastElementChild!;
  const preview = last.querySelector("img")!;
  fireEvent.error(preview);
  expect(preview.hidden).toBe(true);
  last.remove();
  await settle();
  slot.lifecycle.unmount();
  expect(panel.innerHTML).toBe(before);
});

it("shows four tiles and how many more there are", async () => {
  chat(`<p>${["a", "b", "c", "d", "e", "f"].map((name) => image(name)).join("")}</p>`);
  await start();
  expect(galleries()).toEqual([["a", "b", "c", "d"]]);
  expect(tile("d").textContent).toBe("+2");
});

it.each([
  ["3x2", 6, "+4"],
  ["3x3", 9, "+1"],
  ["all", 10, ""],
])("shows as many tiles as the %s grid holds", async (grid, tiles, more) => {
  const names = [..."abcdefghij"];
  chat(`<p>${names.map((name) => image(name)).join("")}</p>`);
  await start({ grid });
  expect(galleries()).toEqual([names.slice(0, tiles)]);
  expect(tile(names[tiles - 1]!).textContent).toBe(more);
});

it("moves through the whole chat with arrows, keys and the strip", async () => {
  chat(`<p>${image("a")}</p>`, `<p>text</p><p>${image("b")}${image("c")}</p>`);
  chat(`<p>${image("other-pane")}</p>`);
  await start();
  fireEvent.click(tile("b"));
  expect(status()).toBe("2 / 3 · b");
  expect(thumbnails()).toHaveLength(3);

  fireEvent.click(screen.getByRole("button", { name: "Next image" }));
  expect(status()).toBe("3 / 3 · c");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next image" }).disabled).toBe(true);
  fireEvent.keyDown(viewer()!, { key: "ArrowRight" });
  expect(status()).toBe("3 / 3 · c");
  fireEvent.keyDown(viewer()!, { key: "ArrowLeft" });
  expect(status()).toBe("2 / 3 · b");
  fireEvent.click(thumbnails()[0]!);
  expect(status()).toBe("1 / 3 · a");
  expect(thumbnails().map((item) => item.getAttribute("aria-current"))).toEqual(["true", "false", "false"]);
});

it("goes round in a circle when the setting is on", async () => {
  chat(`<p>${image("a")}${image("b")}${image("c")}</p>`);
  await start({ loop: true });
  fireEvent.click(tile("a"));
  fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
  expect(status()).toBe("3 / 3 · c");
  fireEvent.keyDown(viewer()!, { key: "ArrowRight" });
  expect(status()).toBe("1 / 3 · a");
  fireEvent.pointerDown(shown(), at(500));
  fireEvent.pointerMove(viewer()!, at(620));
  fireEvent.pointerUp(viewer()!, at(620));
  expect(status()).toBe("3 / 3 · c");
});

it("keeps a single image in place", async () => {
  chat(`<p>${image("a")}</p>`);
  await start({ loop: true });
  fireEvent.click(tile("a"));
  fireEvent.wheel(shown(), { deltaY: -100 });
  const { transform } = shown().style;
  fireEvent.keyDown(viewer()!, { key: "ArrowRight" });
  expect(shown().style.transform).toBe(transform);
  expect(screen.queryByRole("button", { name: "Next image" })).toBeNull();
});

it("shows an image that several messages repeat once, where it was opened", async () => {
  chat(
    `<p>${link("x", "first x")} ${link("y", "first y")}</p>`,
    `<p>${link("x", "second x")} ${link("y", "second y")}</p>`,
    `<p>${link("z")}</p><p>text</p><p>${image("remote").replace(".png", ".png?id=1")}${image("remote").replace(".png", ".png?id=2")}</p>`,
  );
  await start();
  const names = () => thumbnails().map((item) => item.getAttribute("aria-label")!.split(": ")[1]);
  fireEvent.click(tile("second y"));
  expect(names()).toEqual(["second x", "second y", "z", "remote", "remote"]);
  expect(status()).toBe("2 / 5 · second y");
  fireEvent.keyDown(viewer()!, { key: "Escape" });
  fireEvent.click(tile("first x"));
  expect(names()).toEqual(["first x", "first y", "z", "remote", "remote"]);
  expect(status()).toBe("1 / 5 · first x");
});

it("shows attached images in the same viewer, and leaves their thumbnails to bb", async () => {
  const timeline = chat(`<p>${image("reply")}</p>`);
  attach(timeline, "one", "two");
  const attached = timeline.firstElementChild!;
  const before = attached.outerHTML;
  const bbOpens = vi.fn();
  attached.addEventListener("click", bbOpens);
  await start();
  expect(galleries()).toEqual([["reply"]]);
  expect(attached.outerHTML).toBe(before);

  fireEvent.click(screen.getByRole("button", { name: "two" }).querySelector("img")!);
  expect(status()).toBe("2 / 3 · two");
  fireEvent.click(screen.getByRole("button", { name: "Next image" }));
  expect(status()).toBe("3 / 3 · reply");
  fireEvent.keyDown(viewer()!, { key: "Escape" });
  fireEvent.click(tile("reply"));
  expect(thumbnails()).toHaveLength(3);
  expect(bbOpens).not.toHaveBeenCalled();

  // One that does not load is bb's again, and so are all of them without the plugin.
  fireEvent.error(thumbnails()[0]!.querySelector("img")!);
  expect(status()).toBe("2 / 2 · reply");
  fireEvent.keyDown(viewer()!, { key: "Escape" });
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "one" }));
  expect(viewer()).toBeNull();
  expect(bbOpens).toHaveBeenCalledTimes(1);
  slot.lifecycle.unmount();
  fireEvent.click(screen.getByRole("button", { name: "two" }));
  expect(bbOpens).toHaveBeenCalledTimes(2);
  expect(attached.outerHTML).toBe(before);
});

it("shows the images of a plugin's Markdown, in the chat and outside of it", async () => {
  const markdown = (...names: string[]) => `<div data-markdown-preview=""><p>${names.map((name) => image(name)).join("\n")}</p></div>`;
  const timeline = chat(`<p>${image("reply")}</p>`);
  timeline.firstElementChild!.insertAdjacentHTML("beforeend", `<div data-bb-plugin="any">${markdown("card")}</div>`);
  const panel = `<div data-bb-plugin="any">${markdown("a", "b")}${markdown("c")}</div>`;
  document.body.insertAdjacentHTML("beforeend", `${panel}<div>${markdown("file preview")}</div>`);
  await start();
  expect(galleries()).toEqual([["reply"], ["card"], ["a", "b"], ["c"]]);

  fireEvent.click(tile("card"));
  expect(status()).toBe("2 / 2 · card");
  expect(within(viewer()!).getByRole("button", { name: "Show in chat" })).toBeTruthy();
  fireEvent.keyDown(viewer()!, { key: "Escape" });
  fireEvent.click(tile("b"));
  expect(status()).toBe("2 / 3 · b");
  expect(within(viewer()!).queryByRole("button", { name: "Show in chat" })).toBeNull();
});

it("drops an image that does not load from the open viewer", async () => {
  chat(`<p>${["a", "b", "c", "d", "e", "f"].map((name) => link(name)).join(" ")}</p>`);
  await start();
  fireEvent.click(tile("d"));
  fireEvent.error(thumbnails()[4]!.querySelector("img")!);
  expect(status()).toBe("4 / 5 · d");
  fireEvent.click(screen.getByRole("button", { name: "Next image" }));
  expect(status()).toBe("5 / 5 · f");
  fireEvent.error(shown());
  expect(status()).toBe("4 / 4 · d");
  fireEvent.keyDown(viewer()!, { key: "Escape" });
  await settle();
  expect(galleries()).toEqual([["a", "b", "c", "d"]]);
  expect(document.querySelector("[data-ideal-image-preview]")!.textContent).toBe("");
});

it("switches by dragging and closes only on a plain backdrop click", async () => {
  chat(`<p>${image("a")}${image("b")}</p>`);
  await start();
  fireEvent.click(tile("a"));
  const drag = (from: Element, deltaX: number) => {
    fireEvent.pointerDown(from, at(500));
    fireEvent.pointerMove(viewer()!, at(500 + deltaX));
    const during = slides();
    fireEvent.pointerUp(viewer()!, at(500 + deltaX));
    fireEvent.click(viewer()!);
    return during;
  };
  expect(drag(shown(), -120)).toEqual([
    ["a", "translateX(calc(0% + -120px))"],
    ["b", "translateX(calc(100% + -120px))"],
  ]);
  expect(status()).toBe("2 / 2 · b");
  expect(slides()).toEqual([
    ["a", "translateX(calc(-100% + 0px))"],
    ["b", "translateX(calc(0% + 0px))"],
  ]);
  drag(viewer()!, 120);
  expect(status()).toBe("1 / 2 · a");
  drag(viewer()!, -20);
  drag(screen.getByRole("button", { name: "Next image" }), -120);
  expect(status()).toBe("1 / 2 · a");
  fireEvent.click(shown());
  expect(viewer()).not.toBeNull();
  drag(viewer()!, 0);
  expect(viewer()).toBeNull();
});

it("zooms with the wheel, and dragging then pans instead of switching", async () => {
  chat(`<p>${image("a")}${image("b")}</p>`);
  await start();
  fireEvent.click(tile("a"));
  fireEvent.wheel(shown(), { deltaY: -100 });
  expect(shown().style.transform).toContain("scale(1.22)");
  fireEvent.click(screen.getByRole("button", { name: "Fit image to screen" }));
  expect(shown().style.transform).toBe("");
  fireEvent.wheel(shown(), { deltaY: -100 });
  const picture = viewer()!.querySelector<HTMLImageElement>("img.invisible")!;
  Object.defineProperties(picture, { offsetWidth: { value: 1000 }, offsetHeight: { value: 500 } });
  viewer()!.setPointerCapture = viewer()!.releasePointerCapture = () => {};
  viewer()!.hasPointerCapture = () => true;
  // The backdrop beside the image pans it too, up to where its edge was before the zoom.
  const stage = viewer()!.querySelector("[data-stage]")!;
  fireEvent.pointerDown(stage, at(500));
  fireEvent.pointerMove(viewer()!, at(420, 280));
  expect(shown().style.transform).toBe("translate(-80px, -20px) scale(1.22)");
  fireEvent.pointerMove(viewer()!, at(100, 280));
  expect(shown().style.transform).toBe("translate(-110px, -20px) scale(1.22)");
  fireEvent.pointerUp(viewer()!, at(100, 280));
  fireEvent.click(viewer()!);
  expect(status()).toBe("1 / 2 · a");
  fireEvent.click(thumbnails()[1]!);
  expect(shown().style.transform).toBe("");
});

it("offers what to do with an image file, and leaves web images to the app's menu", async () => {
  chat(`<p>${image("web")}</p>`, `<p>${link("мой файл")}</p>`);
  await start();
  const pick = async (element: Element, name: string) => {
    expect(fireEvent.contextMenu(element)).toBe(false);
    await act(async () => fireEvent.click(await screen.findByRole("menuitem", { name })));
  };
  expect(fireEvent.contextMenu(tile("web"))).toBe(true);
  const local = tile("мой файл");
  fireEvent.contextMenu(local);
  expect(screen.queryByRole("menuitem", { name: "Show in chat" })).toBeNull();
  await pick(local, "Copy file path");
  expect(viewer()).toBeNull();

  fireEvent.click(tile("web"));
  expect(fireEvent.contextMenu(shown())).toBe(true);
  // A thumbnail's menu is about its image, not about the one on the stage.
  await pick(thumbnails()[1]!, "Copy image");
  expect(status()).toBe("1 / 2 · web");
  expect(slot.inspection.experimental_clipboardWrites).toEqual([
    { text: "/tmp/мой файл.png" },
    { text: "", imageUrl: linkSrc(encodeURIComponent("мой файл")) },
  ]);
  await pick(thumbnails()[1]!, "Show in chat");
  expect(viewer()).toBeNull();
  expect(slot.inspection.navigateCalls).toMatchObject([{ threadId: "thr_one", options: { messageSeq: 11 } }]);
});

it("copies the image on the stage with the keyboard, in any layout", async () => {
  chat(`<p>${image("a")}${image("b")}</p>`);
  await start();
  const press = (init: KeyboardEventInit) => act(async () => void fireEvent.keyDown(viewer()!, { code: "KeyC", ...init }));
  fireEvent.click(tile("a"));
  await press({ key: "c", metaKey: true });
  fireEvent.keyDown(viewer()!, { key: "ArrowRight" });
  await press({ key: "с", ctrlKey: true });
  await press({ key: "c", metaKey: true, repeat: true });
  await press({ key: "c" });
  await press({ key: "C", metaKey: true, shiftKey: true });
  expect(slot.inspection.experimental_clipboardWrites).toEqual([
    { text: "", imageUrl: "/files/a.png" },
    { text: "", imageUrl: "/files/b.png" },
  ]);
  expect(status()).toBe("2 / 2 · b");
});

it("hides bb's browser view and holds bb's shortcuts only while it is open", async () => {
  chat(`<p>${image("a")}</p>`);
  await start();
  const dimming = () => Reflect.get(window, Symbol.for("bb.browser-dimming-modal-count.v1")) ?? 0;
  fireEvent.click(tile("a"));
  expect(dimming()).toBe(1);
  fireEvent.keyDown(viewer()!, { key: "Escape" });
  expect(viewer()).toBeNull();
  expect(dimming()).toBe(0);
  expect(document.querySelector('[role="dialog"], [aria-modal="true"]')).toBeNull();
});
