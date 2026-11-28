import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertSafeKey, type ObjectStorage } from "@/lib/storage/types";

/** Directory outside `public/`, so files are reachable only through the app. */
export function createLocalStorage(directory: string): ObjectStorage {
  const root = path.resolve(/* turbopackIgnore: true */ directory);

  const locate = (key: string): string => {
    assertSafeKey(key);
    return path.join(/* turbopackIgnore: true */ root, key);
  };

  return {
    async put(key, bytes) {
      const target = locate(key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
    },
    async get(key) {
      return readFile(locate(key));
    },
    async remove(key) {
      await rm(locate(key), { force: true });
    },
  };
}
