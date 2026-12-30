// Run with node --test tests/workspace-parts.test.cjs (Node 22+).
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
require("../public/workspace-parts.js");
const { stage, read, isManifest } = globalThis.UTranslateParts;

function testStore() {
  const parts = new Map();
  const posts = [];
  const client = {
    from(name) {
      assert.equal(name, "review_workspace_parts");
      return {
        insert(batch) {
          posts.push(Buffer.byteLength(JSON.stringify(batch)));
          for (const part of batch) parts.set(part.id, part);
          return { error: null };
        },
        select() { return this; },
        eq(key, id) {
          assert.equal(key, "workspace_id");
          assert.equal(id, "example");
          return this;
        },
        in(key, ids) {
          assert.equal(key, "id");
          return { data: ids.map((id) => parts.get(id)).filter(Boolean).reverse() };
        },
      };
    },
  };
  return { client, parts, posts, load: (workspace_data) => read(client, { id: "example", workspace_data }) };
}

function workspace() {
  const translations = Array.from({ length: 2233 }, (_, key_id) => ({
    key_id, base: "提交 {0} ✅", target: "Entrega {0}",
    context_description: "A course label", tags: [{ id: 1, name: "Demo" }],
    screenshots: [{ file_url: "https://example.invalid/test.png" }],
  }));
  return {
    backup_schema_version: 1,
    tolgee: { project: { id: 96 }, translations, review_config: { targetTag: "es" } },
    originalTolgeeJson: { project: { id: 96 }, translations: structuredClone(translations) },
    rows: translations.map((entry, originalIndex) => ({
      ...entry, originalIndex, decision: "pending", proposal: "{n, plural, one {# día} other {# días}}",
    })),
  };
}

test("small workspaces and legacy cloud reads need no parts table", async () => {
  const data = { tolgee: {}, rows: [] };
  assert.equal(await stage(null, data), data);
  assert.equal(await read(null, { workspace_data: data }), data);
  assert.equal(await read(null, { workspace_data: workspace() }).then((w) => w.rows.length), 2233);
});

test("round-trip preserves independent original metadata, ordering and archived decisions", async () => {
  const store = testStore();
  const source = workspace();
  source.originalTolgeeJson.translations[1].target = "Antes";
  source.rows.push({ key_id: 9000, decision: "edited", _deletedAfterUpdate: true });
  const first = await stage(store.client, source);
  assert.ok(isManifest(first));
  assert.ok(store.posts.every((size) => size < 256 * 1024));
  assert.deepEqual(await store.load(first), source);
  const postCount = store.posts.length;
  assert.deepEqual(await stage(store.client, source, first), first);
  assert.equal(store.posts.length, postCount);
  source.rows[2000].decision = "accepted";
  const second = await stage(store.client, source, first);
  assert.equal(second.part_ids.filter((id) => !first.part_ids.includes(id)).length, 1);
  assert.equal((await store.load(first)).rows[2000].decision, "pending");
  assert.deepEqual(await store.load(second), source);
});

test("oversized translations split within a group and missing or corrupt data cannot open", async () => {
  const store = testStore();
  const source = workspace();
  source.rows[15].proposal = randomBytes(600000).toString("base64");
  const manifest = await stage(store.client, source);
  assert.ok(store.posts.length > 1 && store.posts.every((size) => size < 256 * 1024));
  assert.ok(manifest.groups[1].count > 1);
  assert.deepEqual(await store.load(manifest), source);
  const wrong = structuredClone(manifest);
  wrong.groups[1].hash = "incorrect";
  await assert.rejects(store.load(wrong), /verification failed/);
  store.parts.delete(manifest.part_ids[1]);
  await assert.rejects(store.load(manifest), /missing/);
});

test("a failed write cannot replace the last complete snapshot", async () => {
  const store = testStore();
  const source = workspace();
  const first = await stage(store.client, source);
  const changed = structuredClone(source);
  changed.rows[15].decision = "accepted";
  const unavailable = {
    from: () => ({ insert: () => ({ status: 404, error: { code: "PGRST205" } }) }),
  };
  await assert.rejects(stage(unavailable, changed, first), /workspace-parts.sql/);
  assert.deepEqual(await store.load(first), source);
});
