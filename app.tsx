// Ideal Image Preview: chat images as compact thumbnails, opened in a viewer that moves
// through the whole chat.
import { definePluginApp } from "@get-bb/plugin-sdk/app";
import { ChatGallery } from "@/components/ChatGallery";

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "chat-gallery", component: ChatGallery });
});
