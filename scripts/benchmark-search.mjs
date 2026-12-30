import { performance } from "node:perf_hooks";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";

const SIZES = [200, 1000, 3000];
const PASSES = 2;
const ITERATIONS_PER_QUERY = 25;
const TAG_POOL = [
  "nextjs",
  "rustfs",
  "s3",
  "mongodb",
  "typescript",
  "docker",
  "devops",
  "streaming",
  "react",
  "nodejs",
  "seguridad",
  "testing",
  "backend",
  "frontend",
  "cloud",
];
const KV_KEYS = ["proyecto", "cliente", "entorno", "curso", "equipo"];
const KV_VALUES = [
  "videovault",
  "acme",
  "prod",
  "staging",
  "miseia",
  "alpha",
  "beta",
  "demo",
  "core",
  "web",
];

function createSeededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function extractPrimaryStage(planNode) {
  if (!planNode || typeof planNode !== "object") {
    return "UNKNOWN";
  }
  const stage = planNode.stage;
  if (stage === "IXSCAN" || stage === "COLLSCAN" || stage === "COUNT_SCAN") {
    return stage;
  }
  if (planNode.inputStage) {
    return extractPrimaryStage(planNode.inputStage);
  }
  if (Array.isArray(planNode.inputStages)) {
    for (const child of planNode.inputStages) {
      const found = extractPrimaryStage(child);
      if (found !== "UNKNOWN") return found;
    }
  }
  if (planNode.queryPlan) {
    return extractPrimaryStage(planNode.queryPlan);
  }
  return stage || "UNKNOWN";
}

function buildDataset(count, userIds, seed) {
  const rand = createSeededRng(seed);
  const baseTime = Date.UTC(2026, 0, 1, 10, 0, 0);
  const docs = [];

  for (let i = 0; i < count; i += 1) {
    const userId = userIds[i % userIds.length];
    const primaryTag = TAG_POOL[i % TAG_POOL.length];
    const secondaryTag =
      TAG_POOL[Math.floor(rand() * TAG_POOL.length) % TAG_POOL.length];
    const tags = Array.from(new Set([primaryTag, secondaryTag]));

    const kvKeyA = KV_KEYS[i % KV_KEYS.length];
    const kvValA = KV_VALUES[Math.floor(rand() * KV_VALUES.length)];
    const kvKeyB = KV_KEYS[(i + 2) % KV_KEYS.length];
    const kvValB = KV_VALUES[(i + 3) % KV_VALUES.length];

    const isNeedle = i % 50 === 0;
    const title = isNeedle
      ? `Tutorial C++ (demo) #${i}`
      : `Sesión técnica de vídeo #${i}`;

    docs.push({
      _id: new ObjectId(),
      userId,
      ownerName: `Usuario ${i % userIds.length}`,
      s3Key: `users/${userId.toHexString()}/seed-${i}.mp4`,
      title,
      description: `Descripción sintética determinista para benchmark número ${i}`,
      tags,
      kv: [
        { key: kvKeyA, value: kvValA },
        { key: kvKeyB, value: kvValB },
      ],
      sizeBytes: 1024 * (500 + (i % 4000)),
      contentType: i % 3 === 0 ? "video/webm" : "video/mp4",
      createdAt: new Date(baseTime + i * 60_000),
      updatedAt: new Date(baseTime + i * 60_000),
    });
  }

  return docs;
}

async function measureQuery(collection, label, runFn, explainFn) {
  const explain = await explainFn();
  const execStats = explain.executionStats || {};
  const stage = extractPrimaryStage(
    explain.queryPlanner?.winningPlan || execStats.executionStages,
  );

  // Warm-up
  await runFn();

  const start = performance.now();
  let lastCount = 0;
  for (let i = 0; i < ITERATIONS_PER_QUERY; i += 1) {
    lastCount = await runFn();
  }
  const elapsedMs = performance.now() - start;
  const avgMs = elapsedMs / ITERATIONS_PER_QUERY;

  return {
    label,
    avgMs: Number(avgMs.toFixed(3)),
    stage,
    totalDocsExamined: execStats.totalDocsExamined ?? -1,
    nReturned: execStats.nReturned ?? lastCount,
  };
}

async function runPass(db, passNumber) {
  const userIds = Array.from({ length: 20 }, () => new ObjectId());
  const targetUser = userIds[0];

  console.log(`\n==================== PASADA ${passNumber} ====================`);

  for (const n of SIZES) {
    const colName = `videos_bench_p${passNumber}_n${n}`;
    const col = db.collection(colName);
    await col.drop().catch(() => undefined);

    const docs = buildDataset(n, userIds, 20261230 + n);
    await col.insertMany(docs, { ordered: false });

    await col.createIndexes([
      { key: { s3Key: 1 }, unique: true, name: "videos_s3key_unique" },
      { key: { userId: 1, createdAt: -1 }, name: "videos_user_created_desc" },
      { key: { createdAt: -1 }, name: "videos_created_desc" },
      { key: { tags: 1 }, name: "videos_tags" },
      { key: { "kv.key": 1, "kv.value": 1 }, name: "videos_kv_key_value" },
    ]);

    const qUserRecent = await measureQuery(
      col,
      "userId + createdAt desc (limit 12)",
      async () =>
        (
          await col
            .find({ userId: targetUser })
            .sort({ createdAt: -1 })
            .limit(12)
            .toArray()
        ).length,
      () =>
        col
          .find({ userId: targetUser })
          .sort({ createdAt: -1 })
          .limit(12)
          .explain("executionStats"),
    );

    const qTag = await measureQuery(
      col,
      "tag exacto (tags: 'rustfs')",
      async () => (await col.find({ tags: "rustfs" }).limit(12).toArray()).length,
      () => col.find({ tags: "rustfs" }).limit(12).explain("executionStats"),
    );

    const qKv = await measureQuery(
      col,
      "kv $elemMatch (proyecto: videovault)",
      async () =>
        (
          await col
            .find({
              kv: { $elemMatch: { key: "proyecto", value: "videovault" } },
            })
            .limit(12)
            .toArray()
        ).length,
      () =>
        col
          .find({
            kv: { $elemMatch: { key: "proyecto", value: "videovault" } },
          })
          .limit(12)
          .explain("executionStats"),
    );

    const dashboardPipeline = [
      { $match: { userId: targetUser } },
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
    ];

    // Warm-up dashboard aggregation
    await col.aggregate(dashboardPipeline).toArray();
    const dashExplain = await col
      .aggregate(dashboardPipeline)
      .explain("executionStats");
    const dashStart = performance.now();
    for (let i = 0; i < ITERATIONS_PER_QUERY; i += 1) {
      await col.aggregate(dashboardPipeline).toArray();
    }
    const dashAvgMs = Number(
      ((performance.now() - dashStart) / ITERATIONS_PER_QUERY).toFixed(3),
    );
    const dashFirstStage = dashExplain.stages?.[0]?.$cursor;
    const dashStage = extractPrimaryStage(
      dashFirstStage?.queryPlanner?.winningPlan,
    );
    const dashDocsExamined =
      dashFirstStage?.executionStats?.totalDocsExamined ?? -1;
    const dashReturned = dashFirstStage?.executionStats?.nReturned ?? -1;

    const regexFilter = {
      $or: [
        { title: { $regex: "C\\+\\+ \\(demo\\)", $options: "i" } },
        { description: { $regex: "C\\+\\+ \\(demo\\)", $options: "i" } },
        { tags: { $regex: "C\\+\\+ \\(demo\\)", $options: "i" } },
        { "kv.value": { $regex: "C\\+\\+ \\(demo\\)", $options: "i" } },
      ],
    };
    const qRegex = await measureQuery(
      col,
      "regex insensible q='C++ (demo)' (sin limit)",
      async () => (await col.find(regexFilter).toArray()).length,
      () => col.find(regexFilter).explain("executionStats"),
    );

    console.log(`\n--- N = ${n} documentos (promedio de ${ITERATIONS_PER_QUERY} ejecuciones) ---`);
    console.table([
      qUserRecent,
      qTag,
      qKv,
      {
        label: "dashboard $match+$facet+$group",
        avgMs: dashAvgMs,
        stage: dashStage,
        totalDocsExamined: dashDocsExamined,
        nReturned: dashReturned,
      },
      qRegex,
    ]);

    await col.drop().catch(() => undefined);
  }
}

async function main() {
  const server = await MongoMemoryServer.create();
  const client = new MongoClient(server.getUri());
  await client.connect();
  const db = client.db("videovault_benchmark");

  try {
    console.log(
      `Benchmark VideoVault | Node ${process.version} | N=${SIZES.join(",")} | ${PASSES} pasadas | ${ITERATIONS_PER_QUERY} iters/consulta`,
    );
    for (let pass = 1; pass <= PASSES; pass += 1) {
      await runPass(db, pass);
    }
  } finally {
    await db.dropDatabase().catch(() => undefined);
    await client.close();
    await server.stop();
  }
}

await main();
