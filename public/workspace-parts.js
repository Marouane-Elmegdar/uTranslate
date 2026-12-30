// Cloud-only representation. Backups and final exports always use the full JSON.
(() => {
  "use strict";
  const FORMAT = "utranslate-parts-v1";
  const TABLE = "review_workspace_parts";
  // This is part of the v1 storage format and is independent of the UI filter.
  const GROUP_SIZE = 100;
  const INLINE_LIMIT = 1024 * 1024;
  const PAYLOAD_LIMIT = 240 * 1024;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const isManifest = (data) => data?.storage === FORMAT;

  // Fixed key boundaries keep a decision in one group even when the text grows.
  // Separate metadata can change on every save without rewriting other groups.
  function serializeGroups(snapshot) {
    const arrays = [snapshot.rows];
    const header = { ...snapshot, rows: [] };
    for (const field of ["tolgee", "originalTolgeeJson"]) {
      const document = snapshot[field];
      if (!Array.isArray(document?.translations)) continue;
      arrays.push(document.translations);
      header[field] = { ...document, translations: [] };
    }
    const lengths = arrays.map((a) => a.length);
    const groups = [JSON.stringify({ header, lengths })];
    const length = Math.max(...lengths);
    for (let start = 0; start < length; start += GROUP_SIZE) {
      groups.push(JSON.stringify(arrays.map((a) => a.slice(start, start + GROUP_SIZE))));
    }
    return groups;
  }

  function assembleGroups(groups) {
    const { header, lengths } = groups[0];
    const arrays = [header.rows, header.tolgee?.translations, header.originalTolgeeJson?.translations]
      .filter(Array.isArray);
    if (!Array.isArray(header.rows) || arrays.length !== lengths.length ||
        groups.length !== 1 + Math.ceil(Math.max(...lengths) / GROUP_SIZE))
      throw Error("The project has an incomplete set of review parts.");
    for (let i = 1; i < groups.length; i++) {
      const slices = groups[i];
      arrays.forEach((a, index) => {
        const slice = slices[index];
        if (!Array.isArray(slice) || slice.length !== Math.min(GROUP_SIZE, lengths[index] - a.length))
          throw Error("A project part is missing entries. Reopen the project.");
        a.push(...slice);
      });
    }
    return header;
  }

  async function checksum(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
  }

  async function transform(bytes, stream) {
    const result = new Blob([bytes]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(result).arrayBuffer());
  }

  async function encode(bytes) {
    const gzip = typeof CompressionStream === "function" && typeof DecompressionStream === "function";
    if (gzip) bytes = await transform(bytes, new CompressionStream("gzip"));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return (gzip ? "gzip:" : "raw:") + btoa(binary);
  }

  async function decode(payload) {
    const gzip = payload.startsWith("gzip:");
    if (!gzip && !payload.startsWith("raw:")) throw Error("Unknown project part format.");
    const binary = atob(payload.slice(gzip ? 5 : 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if (!gzip) return bytes;
    if (typeof DecompressionStream !== "function")
      throw Error("Please open this project in a browser that supports gzip decompression.");
    return transform(bytes, new DecompressionStream("gzip"));
  }

  function partLists(manifest) {
    const { part_ids: ids, groups } = manifest;
    if (!Array.isArray(ids) || !Array.isArray(groups) || !groups.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)))
      throw Error("Invalid project part list.");
    let offset = 0;
    const lists = groups.map(({ count }) => {
      if (!Number.isSafeInteger(count) || count < 1) throw Error("Invalid project part count.");
      const list = ids.slice(offset, offset + count);
      offset += count;
      return list;
    });
    if (offset !== ids.length) throw Error("Incomplete project part list.");
    return lists;
  }

  async function request(makeRequest) {
    for (let attempt = 0; ; attempt++) {
      const result = await makeRequest();
      if (!result.error) return result.data;
      const { error, status } = result;
      if (["PGRST205", "42P01"].includes(error.code))
        throw Error("Cloud project parts are unavailable. Ask the admin to run supabase/workspace-parts.sql, then retry.");
      if (attempt >= 2 || !(status === 0 || status === 429 || status >= 500 || error.code === "57014"))
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }

  // Only the subsequent version-checked parent write publishes the staged parts.
  async function stage(client, snapshot, previous, progress = () => {}) {
    if (!isManifest(previous) && encoder.encode(JSON.stringify(snapshot)).length <= INLINE_LIMIT)
      return snapshot;
    const old = isManifest(previous) ? partLists(previous) : [];
    const groups = [];
    const part_ids = [];
    const changed = [];
    const texts = serializeGroups(snapshot);
    for (let i = 0; i < texts.length; i++) {
      const bytes = encoder.encode(texts[i]);
      const hash = await checksum(bytes);
      if (old[i] && previous.groups[i].hash === hash) {
        groups.push(previous.groups[i]);
        part_ids.push(...old[i]);
        continue;
      }
      const payload = await encode(bytes);
      const count = Math.ceil(payload.length / PAYLOAD_LIMIT);
      groups.push({ count, hash });
      for (let start = 0; start < payload.length; start += PAYLOAD_LIMIT) {
        changed.push({ index: part_ids.length, payload: payload.slice(start, start + PAYLOAD_LIMIT) });
        part_ids.push(null);
      }
    }
    // Bound each POST even for an unusually long single translation. Retrying
    // with fresh IDs is safe if a response was lost after a successful INSERT.
    let done = 0;
    while (done < changed.length) {
      const batch = [];
      let size = 0;
      while (done + batch.length < changed.length) {
        const next = changed[done + batch.length];
        if (size + next.payload.length > PAYLOAD_LIMIT) break;
        batch.push(next);
        size += next.payload.length;
      }
      progress(done, changed.length);
      await request(() => client.from(TABLE).insert(batch.map(({ index, payload }) => {
        const id = crypto.randomUUID();
        part_ids[index] = id;
        return { id, payload };
      })));
      done += batch.length;
      progress(done, changed.length);
    }
    return { storage: FORMAT, groups, part_ids };
  }

  async function read(client, record, progress = () => {}) {
    const data = record.workspace_data;
    if (!isManifest(data)) return data;
    const ids = data.part_ids;
    const lists = partLists(data);
    const payloads = new Map();
    for (let start = 0; start < ids.length; start += 4) {
      progress(start, ids.length);
      const batch = ids.slice(start, start + 4);
      const result = await request(() => client.from(TABLE)
        .select("id,payload").eq("workspace_id", record.id).in("id", batch));
      for (const part of result) payloads.set(part.id, part.payload);
      if (batch.some((id) => !payloads.has(id)))
        throw Error("Some project parts are missing or changed. Reopen the project.");
    }
    const decoded = [];
    for (const [i, list] of lists.entries()) {
      const bytes = await decode(list.map((id) => payloads.get(id)).join(""));
      if (await checksum(bytes) !== data.groups[i].hash)
        throw Error("Project part verification failed. Reopen the project.");
      decoded.push(JSON.parse(decoder.decode(bytes)));
    }
    progress(ids.length, ids.length);
    return assembleGroups(decoded);
  }

  globalThis.UTranslateParts = Object.freeze({ isManifest, stage, read });
})();
