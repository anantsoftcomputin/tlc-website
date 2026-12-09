import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const { partnerBatch } = require("@tlc/shared");
const { AuthorizedExportProvider } = require("@tlc/integrations");
if (!process.argv[2])
  throw new Error("Supply an authorized local JSON export.");
const batch = partnerBatch.parse(
  JSON.parse(await readFile(process.argv[2], "utf8")),
);
const provider = new AuthorizedExportProvider(batch),
  keys = new Set();
let cursor = 0,
  pages = 0;
do {
  const page = await provider.page(cursor, 8);
  for (const row of page.records) keys.add(batch.provider + "/" + row.sourceId);
  pages++;
  cursor = page.next;
} while (cursor !== null);
console.log(
  JSON.stringify({
    dryRun: true,
    destination: batch.destination,
    provider: batch.provider,
    pages,
    records: batch.records.length,
    uniqueSourceIds: keys.size,
    externalRequests: 0,
    writes: 0,
  }),
);
