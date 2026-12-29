import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { GRIDS } from "./lib/grids";

export const rpcContract = defineRpcContract({
  showInFinder: { input: z.object({ path: z.string().startsWith("/") }).strict(), output: z.null() },
});

// The gallery itself works in the app (app.tsx).
export default function plugin(bb: BbPluginApi) {
  bb.settings.define({
    grid: {
      type: "select",
      label: "Largest grid",
      description: "How many thumbnails to show for images that follow one another. If there are more images, the last thumbnail says how many.",
      options: Object.keys(GRIDS),
      experimental_optionLabels: {
        "2x2": "2 × 2, up to 4 images",
        "3x2": "3 × 2, up to 6 images",
        "3x3": "3 × 3, up to 9 images",
        all: "All images, 3 in a row",
      },
      default: "2x2",
    },
    loop: {
      type: "boolean",
      label: "Loop through images",
      description: "In the viewer, go from the last image to the first and back.",
      default: true,
    },
  });
  bb.rpc.register(rpcContract, {
    async showInFinder({ path }) {
      await promisify(execFile)("open", ["-R", path]);
      return null;
    },
  });
}
