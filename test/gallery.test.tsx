import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, beforeEach, expect, it } from "vitest";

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

const settle = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  });

let slot: ReturnType<typeof renderSlot>;
async function start() {
  slot = renderSlot(app.appOverlays[0]!, {});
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
const shown = () => viewer()!.querySelector<HTMLImageElement>("img")!;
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

it("shows four tiles and how many more there are", async () => {
  chat(`<p>${["a", "b", "c", "d", "e", "f"].map((name) => image(name)).join("")}</p>`);
  await start();
  expect(galleries()).toEqual([["a", "b", "c", "d"]]);
  expect(tile("d").textContent).toBe("+2");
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
    const at = (clientX: number) => ({ isPrimary: true, button: 0, clientX, clientY: 300 });
    fireEvent.pointerDown(from, at(500));
    fireEvent.pointerMove(viewer()!, at(500 + deltaX));
    const { transform } = shown().style;
    fireEvent.pointerUp(viewer()!, at(500 + deltaX));
    fireEvent.click(viewer()!);
    return transform;
  };
  expect(drag(shown(), -120)).toBe("translateX(-120px)");
  expect(status()).toBe("2 / 2 · b");
  expect(shown().style.transform).toBe("");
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
  fireEvent.click(thumbnails()[1]!);
  expect(shown().style.transform).toBe("");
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
