import { expect, test } from "bun:test";
import { permissionChanges, permissionsChanged } from "../src";

test("permission changes list added and removed entries and flag local code changes", () => {
  const before = { localCode: false, network: ["a.com", "b.com"], filesystem: [] };
  const after = { localCode: true, network: ["b.com", "c.com"], filesystem: [] };
  const changes = permissionChanges(before, after);
  expect(changes).toEqual({
    localCode: true,
    network: { added: ["c.com"], removed: ["a.com"] },
    filesystem: { added: [], removed: [] },
  });
  expect(permissionsChanged(changes)).toBe(true);
  expect(
    permissionsChanged(permissionChanges(before, { ...before, network: ["b.com", "a.com"] })),
  ).toBe(false);
});
