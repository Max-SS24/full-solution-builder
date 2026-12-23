import { describe, expect, it } from "vitest";
import { requireCodeCleared } from "./mfa-gate.server";

const client = (data: unknown, error: unknown = null) => ({ rpc: async () => ({ data, error }) });

describe("sign-in code gate for sensitive account actions", () => {
  it("allows a session that passed the code", async () => {
    await expect(requireCodeCleared(client(true))).resolves.toBeUndefined();
  });
  it.each([[false, null], [null, null], [true, { message: "x" }]])("blocks when cleared=%s error=%s", async (data, error) => {
    await expect(requireCodeCleared(client(data, error))).rejects.toThrow(/sign-in code/);
  });
});
