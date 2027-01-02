<div align="center">

# Ideal Image Preview

**Flip through a chat's images in [bb](https://getbb.app) without scrolling.**

</div>

<img src="screenshots/demo.webp" alt="A click on a thumbnail opens the viewer. Dragging moves on to the next two images, the strip jumps to a phone screen and back, the wheel zooms in, dragging pans, and Show in chat returns to the message" width="100%">

<table>
  <tr>
    <th width="50%">bb on its own</th>
    <th>With Ideal Image Preview</th>
  </tr>
  <tr>
    <td valign="top"><img src="screenshots/without.png" alt="A bb chat without the plugin: one screenshot fills the window, and the next one starts below it"></td>
    <td valign="top"><img src="screenshots/with.png" alt="The same message with the plugin: a grid of four thumbnails, the last one marked +2, and the text after it"></td>
  </tr>
  <tr>
    <td valign="top">Six screenshots, one under the other. The rest of the answer is several screens down.</td>
    <td valign="top">The same message. All six are one click away, and the text is in view.</td>
  </tr>
</table>

## Install

```sh
bb plugin install git:https://github.com/idealatom/bb-plugin-ideal-image-preview.git
```

Or find it in bb's plugin marketplace. It needs bb 0.52 or newer.

> [!NOTE]
> It replaces [Image Preview](https://github.com/Dwite/bb-plugin-image-preview) by Dwite, which gave the idea. Disable that one, or both add thumbnails: `bb plugin disable image-preview`.

## What you get

### Thumbnails in the chat

Images with no text between them share one grid. It shows up to four, or more if you [choose a larger grid](#settings), and the last tile says how many are left. Every thumbnail shows its whole image, whatever the proportions. A link to an image file gets a thumbnail too, and the link stays.

![A bb chat with a grid of four thumbnails. The last one is dimmed and says +2](screenshots/chat.png)

The plugin also tells agents to show images this way. On their own they often lay images out in a table or an HTML page, where this viewer can't open them.

### Image grid in Thread storage

Open **Info → Thread storage** to browse images in a grid. Widen the panel to fit more images per row. Expand **Attachments** to see the images you sent. Click a thumbnail to open the file in bb's preview tab.

<img src="screenshots/storage.jpg" alt="Eight images in Thread storage with filenames below each thumbnail" width="480">

### One viewer for the whole chat

Click a thumbnail. The viewer goes through the images of all the messages, not only this one, and the ones you attached are there too. An image that several messages repeat shows once. The strip below takes you to any of them. "Show in chat" closes the viewer and scrolls to the image's message.

![The viewer: a catalog page in the middle, arrows on both sides, and below it 3 / 8, Catalog, a Show in chat button and a strip of eight thumbnails](screenshots/viewer.png)

### Swipe to the next one

Drag, and the next image comes in as this one leaves. The arrow keys and the buttons beside the image work too. The last image leads back to the first.

![A swipe halfway: the catalog leaves on the left while the product page comes in on the right](screenshots/swipe.png)

### Zoom, then drag anywhere

Zoom with the wheel or a pinch. While you are zoomed in, dragging moves the image instead of switching it, from any place on the screen.

![The catalog zoomed in: two coffee bags with readable labels fill the window, and the strip stays below](screenshots/zoom.png)

### Get to the file

Right-click a thumbnail in the chat, the open image, or a thumbnail in the strip: copy the image, save it, show its file in Finder, or copy the file's path. In the viewer, ⌘C or Ctrl+C copies the open image.

![The menu over a thumbnail: Copy image, Save image as, Show in Finder, Copy file path](screenshots/menu.png)

## Settings

Settings → Installed plugins → Ideal Image Preview, or `bb plugin config ideal-image-preview`:

| Key | Default | Effect |
| --- | --- | --- |
| `grid` | `2x2` | The largest grid in the chat: `2x2` (up to 4 images), `3x2` (up to 6), `3x3` (up to 9) or `all` |
| `loop` | `true` | In the viewer, go from the last image to the first and back |

<table>
  <tr>
    <th width="50%"><code>2x2</code></th>
    <th><code>3x2</code></th>
  </tr>
  <tr>
    <td valign="top"><img src="screenshots/grid-2x2.png" alt="Six images in the 2 by 2 grid: four thumbnails, the last one marked +2"></td>
    <td valign="top"><img src="screenshots/grid-3x2.png" alt="The same six images in the 3 by 2 grid: all six thumbnails, a little smaller"></td>
  </tr>
</table>

Fewer images make a smaller grid: one keeps its proportions, two and four go in rows of two, and any other number goes in rows of three.

## Good to know

- The viewer has the images of the messages that bb has loaded. Scroll up in a long chat to load older ones.
- Images you attach to your own messages keep bb's small thumbnails. A click opens them in this viewer.
- Images that another plugin shows with bb's Markdown get the same thumbnails and viewer, also in its panel or page.
- Images in tables, images that are links, and images that do not load are left to bb. So are images inside an HTML page that an agent shows in its answer.
- New threads get the instruction for agents right away. Claude Code threads that existed before the install get it only once their conversation is compacted, and a restart doesn't help: until then Claude Code reuses the instructions it recorded. To speed it up, run `bb thread compact <thread id>`.
- "Show in Finder" is there on a Mac, for files on the machine where the bb server runs.
- Images from the web and the ones you attach keep the desktop app's own right-click menu.

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
bb plugin install .
```

<details>
<summary>What relies on bb internals</summary>

bb has no slot for drawing a message's images, so `lib/chat-images.ts` reads the rendered messages, hides bb's images and adds an element for the gallery next to them. If a bb release changes that markup, bb's own images show again.

The viewer is built from bb's parts: its dialog primitive, its context menu, its pan and zoom hook, and the hook that hides the side browser while a modal is open.

</details>

## License

[MIT](LICENSE)
