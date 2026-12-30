import type { Db } from "mongodb";
import { parseObjectId, toVideoDto, VIDEOS_COLLECTION } from "@/lib/db/common";
import { ensureIndexes } from "@/lib/db/indexes";
import { getDb } from "@/lib/mongodb";
import type { DashboardStatsDto, VideoDoc } from "@/lib/types";

interface DashboardFacetResult {
  summary: Array<{
    _id: null;
    totalVideos: number;
    totalBytes: number;
    avgBytes: number;
    maxBytes: number;
    latestUploadAt: Date | null;
  }>;
  topTags: Array<{
    _id: string;
    count: number;
    totalBytes: number;
  }>;
  recentVideos: VideoDoc[];
}

export async function getDashboardStats(
  userId: string,
  db?: Db,
): Promise<DashboardStatsDto> {
  const userObjectId = parseObjectId(userId, "userId");
  const resolvedDb = db ?? (await getDb());
  await ensureIndexes(resolvedDb);

  const collection = resolvedDb.collection<VideoDoc>(VIDEOS_COLLECTION);

  const [facet] = await collection
    .aggregate<DashboardFacetResult>([
      { $match: { userId: userObjectId } },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalVideos: { $sum: 1 },
                totalBytes: { $sum: "$sizeBytes" },
                avgBytes: { $avg: "$sizeBytes" },
                maxBytes: { $max: "$sizeBytes" },
                latestUploadAt: { $max: "$createdAt" },
              },
            },
          ],
          topTags: [
            { $unwind: "$tags" },
            {
              $group: {
                _id: "$tags",
                count: { $sum: 1 },
                totalBytes: { $sum: "$sizeBytes" },
              },
            },
            { $sort: { count: -1, _id: 1 } },
            { $limit: 10 },
          ],
          recentVideos: [{ $sort: { createdAt: -1, _id: -1 } }, { $limit: 10 }],
        },
      },
    ])
    .toArray();

  const summary = facet?.summary?.[0];

  return {
    totalVideos: summary?.totalVideos ?? 0,
    totalBytes: summary?.totalBytes ?? 0,
    avgBytes: summary ? Math.round(summary.avgBytes) : 0,
    maxBytes: summary?.maxBytes ?? 0,
    latestUploadAt: summary?.latestUploadAt
      ? summary.latestUploadAt.toISOString()
      : null,
    topTags: (facet?.topTags ?? []).map((entry) => ({
      tag: entry._id,
      count: entry.count,
      totalBytes: entry.totalBytes,
    })),
    recentVideos: (facet?.recentVideos ?? []).map(toVideoDto),
  };
}
