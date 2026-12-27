# Ideal Image Preview

A [bb](https://getbb.app) plugin for images in chats.

In a chat:

- Images show as compact thumbnails. Images with no text between them share one
  grid; from the fifth on, the last tile says how many more there are.
- Links to image files, local ones included, get a thumbnail too. The link stays.
- Right-click a thumbnail to copy the image, save it, show its file in Finder, or copy
  the file's path. Images from the web keep the desktop app's own menu.
- Images in tables, images that are links, and images that do not load are left to bb.

In the viewer, which a click on a thumbnail opens:

- It moves through every image loaded in the chat, not only one message. An image
  that several messages repeat shows once.
- Switch images with the thumbnail strip, by dragging left or right, with the
  arrow keys, or with the buttons at the image's edges.
- The last image leads to the first and back. To stop at the ends, turn off
  "Loop through images" in the plugin's settings.
- Zoom with the wheel or a pinch, then drag anywhere on the screen to pan.
- "Show in chat" closes the viewer and scrolls to the image's message.
- The image and the thumbnails in the strip have the same right-click menu, with
  "Show in chat" added.
- Close it with Escape, the close button, or a click on the backdrop.

## Install

Requires bb 0.52 or later.

```sh
bb plugin install git:https://github.com/idealatom/bb-plugin-ideal-image-preview.git
```

It replaces [Image Preview](https://github.com/Dwite/bb-plugin-image-preview), which
gave the idea. Disable that one, or both add thumbnails: `bb plugin disable image-preview`.

## How it works

bb has no slot for drawing a message's images, so `lib/chat-images.ts` reads the
rendered messages, hides bb's images and adds an element for the gallery next to
them. If a bb release changes that markup, bb's own images show again.

The viewer is built from bb's parts: its dialog primitive, its context menu, its pan
and zoom hook, and the hook that hides the side browser while a modal is open.

"Show in Finder" runs `open -R` on the machine of the bb server, so it finds files of
threads that run there.

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
bb plugin install .
```
