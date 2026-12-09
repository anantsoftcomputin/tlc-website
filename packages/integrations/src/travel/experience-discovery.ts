import type { PartnerBatch } from "@tlc/shared";
export interface ExperienceDiscoveryProvider {
  page(
    cursor: number,
    limit: number,
  ): Promise<{ records: PartnerBatch["records"]; next: number | null }>;
}
export class AuthorizedExportProvider implements ExperienceDiscoveryProvider {
  constructor(readonly batch: PartnerBatch) {}
  async page(cursor: number, limit: number) {
    const records = this.batch.records.slice(cursor, cursor + limit);
    const end = cursor + records.length;
    return { records, next: end < this.batch.records.length ? end : null };
  }
}
