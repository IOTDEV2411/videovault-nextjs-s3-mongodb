import { createS3StorageService } from "@/lib/storage/s3";
import type { StorageService } from "@/lib/storage/types";

let testOverride: StorageService | null = null;
let defaultInstance: StorageService | null = null;

export function getStorageService(): StorageService {
  if (testOverride) {
    return testOverride;
  }

  if (!defaultInstance) {
    defaultInstance = createS3StorageService();
  }

  return defaultInstance;
}

export function setStorageServiceForTests(mock: StorageService | null): void {
  testOverride = mock;
}
