/** Runs the Elixir library's test stack beside this one: S3, the app and the edge function */
import { fork } from "node:child_process";
import { resolve } from "node:path";

const REPO = process.env.IMM_ASSET_STREAM_EX ?? "../imm_asset_stream_ex";

export default async () => {
  const stack = fork(resolve(REPO, "test/edge/stack.mjs"), {
    env: { ...process.env, STACK_ORIGINS: "*", ASSET_TTL: "2" },
    stdio: "inherit",
  });

  await new Promise<void>((ready, failed) => {
    stack.once("message", () => ready());
    stack.once("exit", () => failed(new Error("The Elixir test stack did not start")));
  });

  return () =>
    new Promise<void>((stopped) => {
      stack.once("exit", () => stopped());
      stack.send("stop");
    });
};
