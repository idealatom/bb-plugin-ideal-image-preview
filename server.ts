import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const rpcContract = defineRpcContract({
  showInFinder: { input: z.object({ path: z.string().startsWith("/") }).strict(), output: z.null() },
});

// The gallery itself works in the app (app.tsx).
export default function plugin(bb: BbPluginApi) {
  bb.settings.define({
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
