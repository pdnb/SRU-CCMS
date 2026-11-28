import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";

const id = "123e4567-e89b-12d3-a456-426614174000";
const notFound = { digest: expect.stringContaining("404") };

describe("loadOrNotFound", () => {
  it("returns the loaded record", async () => {
    await expect(loadOrNotFound(id, async () => "row")).resolves.toBe("row");
  });

  it.each([403, 404])("hides records that fail with %i", async (httpStatus) => {
    await expect(
      loadOrNotFound(id, async () => {
        throw new AppError("no", { httpStatus });
      }),
    ).rejects.toMatchObject(notFound);
  });

  it("treats a malformed id as not found without querying", async () => {
    await expect(
      loadOrNotFound("not-a-uuid", async () => {
        throw new Error("must not be called");
      }),
    ).rejects.toMatchObject(notFound);
  });

  it("does not disguise infrastructure failures as 404", async () => {
    await expect(
      loadOrNotFound(id, async () => {
        throw new Error("database is down");
      }),
    ).rejects.toThrow("database is down");
  });
});
