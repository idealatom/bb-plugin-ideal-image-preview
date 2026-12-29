import {
  experimental_copyToClipboard,
  experimental_saveFile,
  experimental_showErrorToast,
  useRpc,
  type ExperimentalClipboardContent,
} from "@get-bb/plugin-sdk/app";
import type { ReactElement } from "react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { localPath } from "@/lib/chat-images";
import type { rpcContract } from "@/server";

interface ImageMenuProps {
  src: string;
  /** Left out in the chat itself; null while bb does not know where the image's message is. */
  onShowInChat?: (() => void) | null;
  /** The element the menu opens on. */
  children: ReactElement;
}

const copy = async (content: ExperimentalClipboardContent, what: string) => {
  if (await experimental_copyToClipboard(content)) toast.success(`${what} copied`);
  else toast.error(`${what} could not be copied`);
};

export const copyImage = (src: string) => copy({ text: "", imageUrl: src }, "Image");

/**
 * The menu of an image that is a file. It takes the place of the desktop app's own
 * image menu, which plugins can't extend; an image from the web keeps that one.
 */
export function ImageMenu({ src, onShowInChat, children }: ImageMenuProps) {
  const rpc = useRpc<typeof rpcContract>();
  const path = localPath(src);

  const showInFinder = async (file: string) => {
    try {
      await rpc.call("showInFinder", { path: file });
    } catch (error) {
      experimental_showErrorToast({ error, fallbackMessage: "The file could not be shown in Finder" });
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={path === null}>
        {children}
      </ContextMenuTrigger>
      {path !== null && (
        <ContextMenuContent>
          <ContextMenuItem onSelect={() => void copyImage(src)}>Copy image</ContextMenuItem>
          <ContextMenuItem
            onSelect={() => void experimental_saveFile({ fileName: path.split("/").pop()!, url: src })}
          >
            Save image as…
          </ContextMenuItem>
          <ContextMenuSeparator />
          {navigator.platform.startsWith("Mac") && (
            <ContextMenuItem onSelect={() => void showInFinder(path)}>Show in Finder</ContextMenuItem>
          )}
          <ContextMenuItem onSelect={() => void copy({ text: path }, "File path")}>Copy file path</ContextMenuItem>
          {onShowInChat !== undefined && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem disabled={onShowInChat === null} onSelect={() => onShowInChat?.()}>
                Show in chat
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
