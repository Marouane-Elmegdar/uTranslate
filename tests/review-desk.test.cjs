// Exercise the shipped desk and ICU code without signing in or writing to Supabase.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (name) => fs.readFileSync(path.join(__dirname, "../public", name), "utf8");
const html = read("index.html");
const app = read("app.js").split(/\(async \(\) => \{\s+cloudDashboardIsHome = true;/)[0];
const noop = () => {};
function element() {
  return {
    value: "", checked: false, options: [], dataset: {}, style: { removeProperty: noop },
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, parentElement: {},
    events: {}, addEventListener(name, fn) { this.events[name] = fn; },
    setAttribute: noop, removeAttribute: noop, appendChild: noop,
    replaceChildren(...options) { this.options = options; this.value = options[0].value; },
    querySelector: () => null,
  };
}

function desk(source = []) {
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => [m[1], element()]));
  const get = (id) => elements.get(id);
  get("icuRuleType").options = [{}, {}];
  const document = {
    ...element(), body: element(), documentElement: element(),
    getElementById: get, createElement: element, querySelectorAll: () => [],
  };
  const ctx = vm.createContext({
    document, console, source, saves: [], messages: [], allow: true, Blob, TextEncoder, TextDecoder, clearTimeout,
    window: { ...element(), UTranslateCloud: { client: {} }, matchMedia: element },
    Option: class { constructor(text, value) { this.text = text; this.value = value; } },
    confirm(msg) { ctx.messages.push(msg); return ctx.allow; },
  });
  const run = (cmd) => vm.runInContext(cmd, ctx);
  run(read("icu-bundle.js"));
  run(read("workspace-parts.js"));
  ctx.window.UTranslateParts = ctx.UTranslateParts;
  run(app);
  run(`
    persist = () => saves.push(workspaceSnapshot({backup:true}));
    notify = (message, duration, undo) => { pendingToastUndo = undo; };
    rows = source.map((item, i) => normalizePersistedRow({
      key: "test." + i, key_id: i + 1, originalIndex: i, tags: ["China Only"],
      english: "Current", proposal: "Suggested", decision: "pending",
      _targetField: "english", translation_state: "TRANSLATED", ...item
    }));
    tolgee = { project: {id: 124, branch: "main"}, translations: rows
      .filter(r => !isDeletedAfterUpdate(r)).map(({key, key_id, english, tags, translation_state}) =>
        ({key, key_id, english, tags, translation_state})) };
    originalTolgeeJson = clone(tolgee);
    $("pageSize").value = "10";
    $("confidence").value = "any";
    setView("chinaOnly");
  `);
  return { get, run, ctx, rows: run("rows") };
}

test("Ignore all sends every undecided China Only key across pages and parts to Rejected", () => {
  const source = Array.from({ length: 1314 }, () => ({
    tags: [], decision: "edited", finalEnglish: "Reviewed",
  }));
  for (let i = 0; i < 91; i++) {
    source[i * 14] = { proposal: i < 41 ? "New" : i < 43 ? "" : "Current" };
  }
  const { get, run, ctx } = desk(source);
  assert.equal(get("nChinaOnly").textContent, 91);
  assert.equal(get("nPending").textContent, 0);
  assert.equal(get("nUnchanged").textContent, 0);
  assert.equal(get("nAll").textContent, 1314);
  assert.match(get("chinaOnlySummary").textContent, /without a suggestion \(2\)/);
  assert.equal(run("workspaceProgressSummaryForRows(rows).completed_entries"), 1223);
  assert.equal(run("finalTransferReadiness().pending.length"), 43);
  assert.match(run("finalTransferBlockingMessage(finalTransferReadiness())"), /91 keys tagged China Only/);
  run('setView("unchanged")');
  assert.equal(run("visibleRows().length"), 0);
  run('setView("pending"); $("projectPart").value = "2"; render()');
  assert.equal(run("visibleRows().length"), 0);
  assert.equal(get("progress").textContent, "100%");
  get("ignoreChinaOnly").onclick();
  assert.equal(ctx.saves.length, 0);
  run('setView("chinaOnly"); $("q").value = "hidden"; render()');
  assert.equal(run("visibleRows().length"), 0);
  ctx.allow = false;
  get("ignoreChinaOnly").onclick();
  assert.equal(ctx.saves.length, 0);
  ctx.allow = true;
  get("ignoreChinaOnly").onclick();
  assert.equal(ctx.saves.length, 1);
  assert.match(ctx.messages.at(-1), /91 China Only/);
  assert.equal(get("progress").textContent, "100%");
  assert.equal(get("chinaOnlySummary").textContent, "All China Only keys have been reviewed.");
  assert.equal(get("list").innerHTML, "");
  assert.equal(get("applyChinaOnly").disabled, true);
  assert.equal(get("ignoreChinaOnly").disabled, true);
  assert.equal(get("nChinaOnly").textContent, 0);
  assert.equal(get("nRejected").textContent, 91);
  assert.equal(get("nCheckedUnchanged").textContent, 0);
  run('rows = clone(saves[0].rows).map(normalizePersistedRow); $("q").value = ""; $("projectPart").value = ""; setView("rejected")');
  assert.equal(run("visibleRows().length"), 91);
  assert.equal(run("workspaceProgressSummaryForRows(rows).completed_entries"), 1314);
  assert.equal(run("finalTransferBlockingMessage(finalTransferReadiness())"), "");
  const { finalDocument, report } = run("buildFinalDocumentAndReport()");
  assert.equal(report.summary.reviewed_keys, 1314);
  assert.equal(report.summary.rejected, 91);
  assert.equal(finalDocument.translations[0].english, "Current");
  assert.equal(finalDocument.translations[1].english, "Reviewed");
  assert.equal(finalDocument.translations[42 * 14].english, "Current");
});

test("China Only decisions leave regular proposal lists and progress independent for both roles", () => {
  for (const role of ["reviewer", "admin"]) {
    for (const apply of [true, false]) {
      const { get, run } = desk([
        { tags: [] }, { tags: ["Custom"], proposal: "Current" },
        { tags: [], decision: "accepted" },
        { tags: [], proposal: "Current", decision: "accepted" },
        {}, { proposal: "Current", decision: "unchanged" }, { proposal: null },
      ]);
      run(`cloudRole = "${role}"`);
      const show = (view) => Array.from(run(`setView("${view}"); visibleRows()`), r => r.key_id);
      const regular = () => {
        assert.deepEqual(show("pending"), [1]);
        assert.equal(get("progressText").textContent, "1 of 2 decided");
        assert.deepEqual(show("unchanged"), [2]);
        assert.equal(get("progressText").textContent, "1 of 2 accepted or edited");
        assert.deepEqual(show("checkedUnchanged"), [4]);
        assert.equal(get("progressText").textContent, "1 of 2 checked");
      };
      regular();
      assert.deepEqual(show("chinaOnly"), [5, 6, 7]);
      assert.equal(get("progressText").textContent, "0 of 3 reviewed");
      assert.equal(run("workspaceProgressSummaryForRows(rows).completed_entries"), 2);
      get(apply ? "applyChinaOnly" : "ignoreChinaOnly").onclick();
      assert.equal(get("progressText").textContent, "3 of 3 reviewed");
      assert.deepEqual(show("chinaOnly"), []);
      assert.deepEqual(show("accepted").sort(), apply ? [3, 5, 6, 7] : [3]);
      assert.deepEqual(show("rejected").sort(), apply ? [] : [5, 6, 7]);
      regular();
      assert.equal(show("all").length, 7);
      assert.equal(get("progressText").textContent, "5 of 7 reviewed");
      assert.equal(run("workspaceProgressSummaryForRows(rows).completed_entries"), 5);
      assert.equal(run("finalTransferReadiness().pending.length"), 1);
      assert.equal(run("finalTransferReadiness().uncheckedUnchanged.length"), 1);
    }
  }
});

test("keeping a China Only translation preserves exact Arabic ICU text on export", () => {
  const original = "{n, plural, one {مناقشة واحدة} other {# مناقشات}}";
  const suggestion = "{n, plural, one {رسالة واحدة} other {# رسائل}}";
  for (const action of ["applyChinaOnly", "ignoreChinaOnly"]) {
    const { get, run } = desk([
      { english: original, proposal: "  " }, { english: original, proposal: original },
      { english: original, proposal: suggestion },
    ]);
    run('languageConfig.targetCode = languageConfig.targetTag = "ar"');
    get(action).onclick();
    run("rows = clone(saves[0].rows).map(normalizePersistedRow)");
    const { finalDocument, report } = run("buildFinalDocumentAndReport()");
    const actual = finalDocument.translations;
    assert.equal(actual[0].english, original);
    assert.equal(actual[1].english, original);
    assert.equal(actual[2].english, action === "applyChinaOnly"
      ? run("protectRtlIcuBidi(rows[2].proposal)") : original);
    assert.equal(report.summary.target_values_changed, action === "applyChinaOnly" ? 1 : 0);
    assert.equal(report.summary.invalid_icu_entries, 0);
  }
});

test("Ignore all leaves other pending keys, flagged rows, excluded keys and prior decisions alone", async () => {
  const { get, run, rows } = desk([
    { tags: ["Other"] }, { tags: ["China Only - draft"] }, { tags: [] },
    { tags: ["Feature Removed(Pending deletion)", "China Only"] },
    { _deletedAfterUpdate: true }, { clarification_needed: true }, { unable_to_translate: true },
    { decision: "edited", finalEnglish: "Keep me" }, { decision: "accepted" },
    { proposal: null }, { proposal: "Current" },
  ]);
  const original = JSON.stringify(rows.slice(0, 9));
  assert.equal(get("nAll").textContent, 9);
  get("ignoreChinaOnly").onclick();
  assert.equal(JSON.stringify(rows.slice(0, 9)), original);
  assert.equal(get("nPending").textContent, 3);
  assert.equal(get("nCheckedUnchanged").textContent, 0);
  assert.equal(get("nRejected").textContent, 2);
  assert.equal(run("finalTransferReadiness().pending.length"), 3);
  assert.equal(run("finalEnglish(rows[9])"), "Current");
  await run('act(rowIdentity(rows[9]), "undo")');
  run('setView("pending")');
  assert.equal(run("visibleRows().length"), 3);
  assert.equal(get("nChinaOnly").textContent, 1);
  run('setView("chinaOnly")');
  assert.equal(run("visibleRows().length"), 1);
  assert.match(get("list").innerHTML, /Keep existing/);
  await run('act(rowIdentity(rows[9]), "reject")');
  assert.equal(run("visibleRows().length"), 0);
  assert.equal(run("finalEnglish(rows[9])"), "Current");
});

test("Apply all uses exact tags and valid proposals, protects reviewed and flagged rows, and undoes as a batch", () => {
  const icu = "{n, plural, one {# day} other {# days}}";
  const { get, run, rows, ctx } = desk([
    { tags: [{ name: " china ONLY ", id: 4 }], proposal: icu },
    { tags: ["Custom", "China Only"], proposal: "Current" },
    { tags: ["China Only extra"] }, { tags: [] },
    { tags: ["Feature Removed(Pending deletion)", "China Only"] },
    { _deletedAfterUpdate: true }, { unable_to_translate: true },
    { clarification_needed: true }, { proposal: " " },
    { decision: "edited", editedText: "Manual", finalEnglish: "Manual" },
    { decision: "rejected" }, { proposal: "{n, plural, one {# day}}" },
  ]);
  const before = JSON.stringify(rows);
  assert.equal(run("visibleRows().length"), 4);
  get("applyChinaOnly").onclick();
  assert.equal(ctx.saves.length, 1);
  assert.equal(rows[0].finalEnglish, icu);
  assert.equal(rows[1].decision, "accepted");
  assert.equal(rows[0].translation_state, "REVIEWED");
  const { finalDocument, report } = run("buildFinalDocumentAndReport()");
  assert.equal(finalDocument.translations[0].english, icu);
  assert.equal(finalDocument.translations[0].is_plural, true);
  assert.equal(report.summary.accepted_unchanged, 2);
  assert.equal(rows[8].decision, "accepted");
  assert.equal(rows[8].finalEnglish, "Current");
  const untouched = (_, i) => ![0, 1, 8].includes(i);
  assert.equal(JSON.stringify(rows.filter(untouched)), JSON.stringify(JSON.parse(before).filter(untouched)));
  assert.equal(run("visibleRows().length"), 1);
  assert.equal(run("visibleRows()[0].key_id"), 12);
  assert.match(ctx.messages.at(-1), /invalid ICU/);
  assert.equal(run("finalTransferReadiness().unableToTranslate.length"), 1);
  assert.equal(run("finalTransferReadiness().needsClarification.length"), 1);
  run("pendingToastUndo()");
  assert.equal(JSON.stringify(rows), before);
  assert.equal(ctx.saves.length, 2);
  assert.equal(get("nChinaOnly").textContent, 4);
});

test("Apply all accepts changed, unchanged and missing suggestions, preserving existing text after backup and export", async () => {
  const { get, run, rows, ctx } = desk([
    { proposal: "New text" }, { proposal: "Current" }, { proposal: "" },
    { proposal: "   ", english: "Hola {name}" }, { proposal: null, english: "原译文" },
    { proposal: undefined, english: "Keep this" },
  ]);
  get("applyChinaOnly").onclick();
  assert.equal(ctx.saves.length, 1);
  assert.match(ctx.messages.at(-1), /6 China Only keys to Accepted/);
  assert.equal(run("visibleRows().length"), 0);
  assert.equal(get("nChinaOnly").textContent, 0);
  assert.equal(get("nApproved").textContent, 6);
  assert.equal(get("nCheckedUnchanged").textContent, 0);
  assert.equal(get("nRejected").textContent, 0);
  assert.ok(rows.every(row => row.decision === "accepted"));
  run('rows = clone(saves[0].rows).map(normalizePersistedRow); setView("accepted")');
  assert.equal(run("visibleRows().length"), 6);
  assert.equal(run("workspaceProgressSummaryForRows(rows).completed_entries"), 6);
  assert.equal(run("finalTransferBlockingMessage(finalTransferReadiness())"), "");
  const { finalDocument, report } = run("buildFinalDocumentAndReport()");
  assert.deepEqual(Array.from(finalDocument.translations, t => t.english),
    ["New text", "Current", "Current", "Hola {name}", "原译文", "Keep this"]);
  assert.equal(report.summary.target_values_changed, 1);
  assert.equal(report.summary.proposals_accepted, 1);
  assert.equal(report.summary.accepted_unchanged, 5);
  await run('act(rowIdentity(rows[1]), "undo")');
  assert.equal(get("nChinaOnly").textContent, 1);
  assert.equal(get("nUnchanged").textContent, 0);
  assert.equal(get("nApproved").textContent, 5);
});

test("admin tag filter cannot redirect the batch, and double check cannot run it", () => {
  const { run, get, rows, ctx } = desk([
    { tags: ["Custom"] }, { tags: ["Feature Removed(Pending deletion)"] },
    { tags: ["China Only", "Feature Removed(Pending deletion)"] }, { proposal: null },
  ]);
  run('cloudRole = "admin"; setView("all"); $("tagFilter").value = "Custom"; setView("chinaOnly")');
  assert.equal(run("visibleRows().length"), 1);
  assert.match(get("list").innerHTML, /Keep existing/);
  get("applyChinaOnly").onclick();
  assert.equal(rows[2].decision, "pending");
  assert.equal(rows[0].decision, "pending");
  assert.equal(rows[1].decision, "pending");
  assert.equal(rows[3].decision, "accepted");
  assert.equal(rows[3].finalEnglish, "Current");
  run("pendingToastUndo(); doubleCheckMode = true; render()");
  assert.equal(get("chinaOnlyPanel").hidden, true);
  get("ignoreChinaOnly").onclick();
  assert.equal(ctx.saves.length, 2);
  assert.equal(rows[3].decision, "pending");
});

const removed = "Feature Removed(Pending deletion)";
test("only 95 of 100 keys require review, while both export paths keep all 100 originals in order", () => {
  const source = Array.from({ length: 100 }, () => ({
    tags: [], decision: "accepted", doubleChecked: true,
  }));
  source[0] = { tags: [removed], clarification_needed: true };
  source[23] = { tags: ["China Only", { id: 35, name: removed }], unable_to_translate: true };
  source[42] = { tags: [" Feature Removed (Pending deletion) "], proposal: "Current" };
  source[56] = { tags: [removed.toUpperCase()], decision: "edited", finalEnglish: "Old edit", doubleCheckEdited: true };
  source[97] = { tags: [removed], english: "{n, plural, one {أحد} other {#}}", proposal: "{n, plural, one {bad}}" };
  for (const role of ["reviewer", "admin"]) {
    const { get, run } = desk(source);
    run(`cloudRole = "${role}"; languageConfig.targetCode = "ar";
      originalTolgeeJson.translations[0].english = null;
      originalTolgeeJson.translations[56].translation_state_raw = "TRANSLATED";
      originalTolgeeJson.translations[97].is_plural = false;
      originalTolgeeJson.translations[97].plural_arg_name = null;
      syncProject(); setView("all");`);
    assert.match(get("notice").textContent, /95 keys for review/);
    assert.match(get("list").innerHTML, /Key 1 of 95/);
    assert.equal(get("nAll").textContent, 95);
    for (const id of ["nPending", "nUnchanged", "nChinaOnly", "nClarification", "nUntranslatable"])
      assert.equal(get(id).textContent, 0);
    assert.equal(get("progressText").textContent, "95 of 95 reviewed");
    assert.equal(get("progress").textContent, "100%");
    assert.equal(run("workspaceTagNames().length"), 0);
    assert.equal(run("finalTransferBlockingMessage(validateDoubleCheckBackup({rows}))"), "");
    const originals = JSON.parse(run("JSON.stringify(originalTolgeeJson.translations)"));
    for (const doubleCheck of [false, true]) {
      run(`doubleCheckMode = ${doubleCheck}; render()`);
      assert.equal(run("doubleCheckVisibleRows().length"), 95);
      const progress = run("workspaceProgressSummaryForRows(rows, doubleCheckMode)");
      assert.equal(progress.total_entries, 95);
      assert.equal(progress.completed_entries, 95);
      assert.equal(progress.pending_entries, 0);
      assert.equal(progress.unable_to_translate_entries, 0);
      assert.equal(progress.unchecked_unchanged_entries, 0);
      assert.equal(run("finalTransferBlockingMessage(finalTransferReadiness())"), "");
      const handoff = run("globalThis.handoff = clone(buildFinalTransferSnapshot(finalTransferReadiness()))");
      assert.equal(handoff.final_transfer_summary.total_entries, 95);
      assert.equal(handoff.rows.length, 100);
      for (const cmd of ["buildPackageFromFinalTransfer(handoff)", "buildPackageFromWorkspaceData(workspaceSnapshot({backup:true}))"]) {
        const [finalFile, reportFile] = run(cmd).files;
        const entries = JSON.parse(finalFile.content).translations;
        const report = JSON.parse(reportFile.content);
        assert.deepEqual(entries.map(e => e.key_id), originals.map(e => e.key_id));
        for (const i of [0, 23, 42, 56, 97]) assert.deepEqual(entries[i], originals[i]);
        assert.equal(entries[1].english, "Suggested");
        assert.equal(entries[1].translation_state, "REVIEWED");
        assert.equal(report.summary.total_keys, 100);
        assert.equal(report.summary.reviewable_keys, 95);
        assert.equal(report.summary.reviewed_keys, 95);
        assert.equal(report.summary.pending_review, 0);
        assert.equal(report.summary.unchanged_unreviewed, 0);
        assert.equal(report.summary.unable_to_translate, 0);
        assert.equal(report.summary.double_check_edited, 0);
        assert.equal(report.plural_metadata_changes.length, 0);
        for (const list of [report.changed_entries, report.reviewed_entries]) {
          assert.equal(list.length, 95);
          assert.ok(list.every(r => entries[r.original_order_index].key_id === r.key_id && !entries[r.original_order_index].tags.length));
        }
      }
    }
  }
});

test("ignores pending deletion before splitting 500-key parts, term replacement or direct actions", async () => {
  const source = Array.from({ length: 506 }, (_, i) => ({
    tags: i < 5 ? [removed] : [removed + " - draft"],
  }));
  const { run, rows, get } = desk(source);
  run('cloudRole = "admin"; $("projectPart").value = "2"; setView("pending")');
  assert.deepEqual(Array.from(get("projectPart").options, o => o.text), ["All parts · 0/501", "Part 1 · 0/500", "Part 2 · 0/1"]);
  assert.deepEqual(Array.from(run("visibleRows()"), r => r.key_id), [506]);
  assert.match(get("list").innerHTML, /Key 501 of 501/);
  assert.deepEqual(Array.from(run("workspaceTagNames()")), [removed + " - draft"]);
  assert.equal(run("finalTransferReadiness().pending.length"), 501);
  const before = JSON.stringify(rows.slice(0, 5));
  await run('act(rowIdentity(rows[0]), "accept")');
  run('$("replaceFind").value = "Suggested"; $("replaceWith").value = "Changed"; $("replaceScope").value = "all"');
  assert.equal(run("proposalReplacementPreview().affectedRows.length"), 501);
  assert.equal(JSON.stringify(rows.slice(0, 5)), before);
});

test("a project containing only excluded keys can export unchanged, but stale zero totals do not permit other keys", async () => {
  const { run, get, ctx } = desk([
    { tags: [removed], clarification_needed: true },
    { tags: [removed, "China Only"], decision: "edited", finalEnglish: "Old edit" },
  ]);
  run('cloudRole="admin"; setView("all")');
  assert.equal(get("nAll").textContent, 0);
  assert.match(get("list").innerHTML, /No keys require review/);
  assert.equal(run("finalTransferBlockingMessage(finalTransferReadiness())"), "");
  ctx.record = { id: "zero", total_entries: 0, ready_for_export: false, workspace_data: run("clone(workspaceSnapshot({backup:true}))") };
  ctx.window.UTranslateCloud.client.from = () => ({
    select() { return this; }, eq() { return this; },
    single: async () => ({ data: ctx.record }),
  });
  assert.match(run("cloudProjectCard(record, '', true, true)"), /data-cloud-package="zero"/);
  const result = await run('readCloudWorkspace("zero", {requireReady:true})');
  ctx.opened = result.snapshot;
  const files = run("buildPackageFromWorkspaceData(opened).files");
  assert.equal(JSON.stringify(JSON.parse(files[0].content).translations), run("JSON.stringify(originalTolgeeJson.translations)"));
  assert.equal(JSON.parse(files[1].content).summary.reviewable_keys, 0);
  ctx.record.workspace_data.rows[0].tags = [];
  ctx.record.workspace_data.originalTolgeeJson.translations[0].tags = [];
  await assert.rejects(run('readCloudWorkspace("zero", {requireReady:true})'), /review totals/);
});

test("an older project's totals refresh once, using only counters with an optimistic version check", async () => {
  const { run, ctx, get } = desk([
    { tags: [], decision: "accepted", doubleChecked: true },
    { tags: [removed], unable_to_translate: true },
  ]);
  const snapshot = run("clone(workspaceSnapshot({backup:true}))");
  // A workspace predating row-level tags still has the original tags by key ID.
  delete snapshot.rows[1].tags;
  const original = JSON.stringify(snapshot);
  ctx.snapshot = snapshot;
  assert.equal(run("finalTransferBlockingMessage(validateDoubleCheckBackup(snapshot))"), "");
  assert.equal(run("JSON.parse(buildPackageFromWorkspaceData(snapshot).files[1].content).summary.reviewed_keys"), 1);
  const writes = [];
  const conditions = {};
  ctx.window.UTranslateCloud.client.from = table => ({
    update(fields) { writes.push([table, { ...fields }]); return this; },
    eq(key, value) { conditions[key] = value; return this; },
    select() { return this; },
    async maybeSingle() { return { data: { sync_version: 8, updated_at: "2026-01-02" } }; },
  });
  ctx.record = { id: "sample", sync_version: 7, total_entries: 2, workflow_mode: "review" };
  run(`cloudUser = {id: "local-test"}; tolgee = null; applyToolLanguage = () => {};
       readCloudWorkspace = async () => ({record, snapshot, manifest: null});`);
  assert.equal(await run('openCloudWorkspace("sample")'), true);
  assert.equal(run("cloudWorkspaceVersion"), 8);
  assert.equal(get("nAll").textContent, 1);
  await run("refreshExcludedKeyProgress(record, snapshot)");
  assert.deepEqual(writes, [["review_workspaces", {
    total_entries: 1, completed_entries: 1, pending_entries: 0, unable_to_translate_entries: 0,
    unchecked_unchanged_entries: 0,
  }]]);
  assert.deepEqual(conditions, { id: "sample", sync_version: 7 });
  assert.equal(ctx.record.sync_version, 8);
  assert.equal(JSON.stringify(snapshot), original);
  // The two dashboard queries return computed values along with the corrected counters.
  Object.assign(ctx.record, { completion_percent: 100, ready_for_export: true, can_edit: true });
  run("teamCloudRecords = adminCloudRecords = [record]; renderTeamCloudProjects(); renderAdminCloudProjects()");
  for (const id of ["cloudProjectsList", "cloudAdminList"]) {
    assert.match(get(id).innerHTML, /100\.0%/);
    assert.match(get(id).innerHTML, /1\/1/);
  }
  assert.match(get("cloudAdminList").innerHTML, /data-cloud-package="sample"/);
  assert.doesNotMatch(get("cloudProjectsList").innerHTML, /data-cloud-package/);
});

test("refreshing tags hides a previously edited key without losing its saved decision", async () => {
  const { run, get, rows } = desk([{ decision: "edited", finalEnglish: "Saved edit" }, { tags: [] }]);
  run('setView("all")');
  await run(`refreshKeyTags({project:tolgee.project, translations:[{key_id:1,tags:[{id:9,name:"${removed}"}]}]})`);
  assert.equal(get("nAll").textContent, 1);
  assert.match(get("notice").textContent, /1 key for review/);
  assert.equal(rows[0].finalEnglish, "Saved edit");
  assert.equal(run("buildFinalDocumentAndReport().finalDocument.translations[0].english"), "Current");
  await run("refreshKeyTags({project:tolgee.project, translations:[{key_id:1,tags:[]}]})");
  assert.equal(get("nAll").textContent, 2);
  assert.equal(get("nApproved").textContent, 1);
  assert.equal(run("buildFinalDocumentAndReport().finalDocument.translations[0].english"), "Saved edit");
});

test("project updates retain new and changed excluded originals without requiring proposals for them", async () => {
  const { run, ctx } = desk([{ tags: [], decision: "accepted" }, { tags: [removed] }]);
  ctx.latest = JSON.parse(run("JSON.stringify(originalTolgeeJson)"));
  ctx.latest.translations[1].chinese = "新内容";
  ctx.latest.translations[1].english = "Latest value";
  ctx.latest.translations.push({ key: "added", key_id: 3, tags: [removed], english: null });
  run("download = () => {}");
  const analysis = await run("prepareProjectUpdate(latest)");
  assert.equal(analysis.reviewCount, 1);
  assert.equal(analysis.requiresTranslation.length, 0);
  await run("applyProjectUpdate(latest, null)");
  const result = JSON.parse(run("JSON.stringify(buildFinalDocumentAndReport().finalDocument.translations)"));
  assert.equal(result[0].english, "Suggested");
  assert.deepEqual(result.slice(1), ctx.latest.translations.slice(1));
  ctx.latest.translations.push({ key: "active", key_id: 4, tags: [], english: "Review me" });
  const delta = run("buildProjectUpdateTranslationInput(latest, analyzeProjectUpdate(latest))");
  assert.deepEqual(Array.from(delta.translations, r => r.key_id), [4]);
  ctx.delta = delta;
  await assert.rejects(run("applyProjectUpdate(delta, null)"), /complete latest Tolgee JSON/);
  await assert.rejects(run("applyProjectUpdate(latest, null)"), /proposal workspace/);
  await run(`applyProjectUpdate(latest, {
    proposal_package_schema_version: 1, originalTolgeeJson: delta, tolgee: delta,
    languageConfig: {baseCode:"zh",targetCode:"en"},
    rows: [{...delta.translations[0], originalIndex:0, proposal:"New translation", decision:"pending"}],
  })`);
  assert.deepEqual(Array.from(run("visibleRows()"), r => r.key_id), [4]);
  assert.equal(run("workspaceProgressSummaryForRows(rows).total_entries"), 2);
  assert.equal(run("workspaceProgressSummaryForRows(rows).completed_entries"), 1);
});

function dashboard() {
  const { get, run, ctx } = desk();
  ctx.projects = [
    ["ready", "en", "Jo", true, false],
    ["sent", "ar", "Jo, May", true, true],
    ["reopened", "ar", "May", false, true],
    ["pending", "en", "May", false, false],
  ].map(([id, target_language_tag, assigned_reviewers, ready_for_export, pushed_to_tolgee]) => ({
    id, project_name: id, target_language_tag, assigned_reviewers, ready_for_export, pushed_to_tolgee,
    total_entries: 10, completed_entries: ready_for_export ? 10 : 0, can_edit: id !== "reopened",
  }));
  run("teamCloudRecords = adminCloudRecords = projects; renderTeamCloudProjects(); renderAdminCloudProjects()");
  return { get, run, ctx };
}

test("both dashboards count pushed projects separately even when their cards are hidden", () => {
  const { get } = dashboard();
  for (const admin of [false, true]) {
    const summary = get(admin ? "cloudAdminSummary" : "cloudProjectsSummary");
    const list = get(admin ? "cloudAdminList" : "cloudProjectsList");
    const toggle = get(admin ? "cloudAdminShowPushed" : "cloudShowPushed");
    const before = summary.innerHTML;
    assert.match(before, /4 projects/);
    assert.match(before, admin ? /2 reviewers/ : /50% overall review progress/);
    assert.match(before, /1 ready for export<\/span><span>2 pushed to Tolgee/);
    const names = () => Array.from(list.innerHTML.matchAll(/<h3>(.*?)<\/h3>/g), (m) => m[1]);
    assert.deepEqual(names(), ["ready", "pending"]);
    toggle.checked = true;
    toggle.onchange();
    assert.deepEqual(names(), ["ready", "sent", "reopened", "pending"]);
    assert.equal(summary.innerHTML, before);
    assert.equal(list.innerHTML.match(/>Pushed to Tolgee<\/span>/g).length, 2);
    assert.equal(list.innerHTML.match(/>Ready for export<\/span>/g).length, 1);
    if (admin) {
      assert.match(list.innerHTML, /data-cloud-pushed="sent" aria-pressed="true"/);
      assert.match(list.innerHTML, /data-cloud-package="sent"/);
      assert.doesNotMatch(list.innerHTML, /data-cloud-package="reopened"/);
    } else {
      assert.match(list.innerHTML, /is-pushed is-readonly/);
      assert.doesNotMatch(list.innerHTML, /data-cloud-pushed|data-cloud-open="reopened"/);
    }
    toggle.checked = false;
    toggle.onchange();
    assert.deepEqual(names(), ["ready", "pending"]);
    assert.equal(summary.innerHTML, before);
  }
});

test("reviewer and language filters narrow both counts and distinguish hidden from missing projects", () => {
  const { get, run } = dashboard();
  for (const admin of [false, true]) {
    const filter = admin ? "cloudAdmin" : "cloud";
    const summary = get(admin ? "cloudAdminSummary" : "cloudProjectsSummary");
    const list = get(admin ? "cloudAdminList" : "cloudProjectsList");
    const reviewer = get(filter + "ReviewerFilter");
    const target = get(filter + "TargetFilter");
    reviewer.value = "Jo";
    reviewer.onchange();
    assert.match(summary.innerHTML, /2 projects.*1 ready for export.*1 pushed to Tolgee/);
    target.value = "ar";
    target.onchange();
    assert.match(summary.innerHTML, /1 project<\/span>.*0 ready for export.*1 pushed to Tolgee/);
    assert.match(list.innerHTML, /All matching projects.*Show pushed to Tolgee/);
    const toggle = get(filter + "ShowPushed");
    toggle.checked = true;
    toggle.onchange();
    assert.match(list.innerHTML, /<h3>sent<\/h3>/);
    assert.doesNotMatch(list.innerHTML, /<h3>reopened<\/h3>/);
    reviewer.value = "Nobody";
    reviewer.onchange();
    assert.match(summary.innerHTML, /0 projects.*0 ready for export.*0 pushed to Tolgee/);
    assert.match(list.innerHTML, /No matching synchronized projects/);
    reviewer.value = "";
    toggle.checked = false;
  }
  run('languageConfig.toolLanguage = "zh"; applyToolLanguage()');
  for (const id of ["cloudShowPushedLabel", "cloudAdminShowPushedLabel"])
    assert.equal(get(id).textContent, "显示已推送至 Tolgee 的项目");
  for (const id of ["cloudProjectsSummary", "cloudAdminSummary"])
    assert.match(get(id).innerHTML, /0 个可导出.*2 个已推送至 Tolgee/);
  for (const id of ["cloudProjectsList", "cloudAdminList"])
    assert.match(get(id).innerHTML, /勾选“显示已推送至 Tolgee 的项目”/);
});

test("loading both dashboards uses existing push markers and keeps the visibility choice on refresh", async () => {
  const { get, run, ctx } = desk();
  const records = [
    { id: "a", project_name: "Draft", ready_for_export: true },
    { id: "b", project_name: "Released", ready_for_export: true },
    { id: "c", project_name: "Other", ready_for_export: false },
  ];
  const tables = {
    review_workspaces: records,
    profiles: [{ id: "me", display_name: "Jo" }],
    review_workspace_members: ["a", "b"].map(workspace_id => ({ workspace_id, user_id: "me" })),
    review_workspace_admin_status: [{ workspace_id: "b", pushed_to_tolgee: true }],
  };
  ctx.window.UTranslateCloud.client.from = (name) => ({
    data: tables[name], select() { return this; }, order() { return this; },
  });
  ctx.window.UTranslateCloud.client.rpc = async (name) => {
    assert.equal(name, "list_team_workspace_summaries");
    return { data: records.map(r => ({
      ...r, assigned_reviewers: r.id === "c" ? "May" : "Jo", pushed_to_tolgee: r.id === "b",
    })) };
  };
  run('cloudUser = { id: "me" }; cloudProfile = { display_name: "Jo" }');
  await get("refreshCloudProjects").onclick();
  await get("refreshCloudAdmin").onclick();
  assert.match(get("cloudProjectsSummary").innerHTML, /2 projects.*1 ready for export.*1 pushed to Tolgee/);
  assert.match(get("cloudAdminSummary").innerHTML, /3 projects.*1 reviewer<\/span>.*1 ready for export.*1 pushed to Tolgee/);
  for (const admin of [false, true]) {
    const list = get(admin ? "cloudAdminList" : "cloudProjectsList");
    const checkbox = get(admin ? "cloudAdminShowPushed" : "cloudShowPushed");
    assert.doesNotMatch(list.innerHTML, /<h3>Released<\/h3>/);
    checkbox.checked = true;
    checkbox.onchange();
    await get(admin ? "refreshCloudAdmin" : "refreshCloudProjects").onclick();
    assert.match(list.innerHTML, /<h3>Released<\/h3>/);
    assert.match(list.innerHTML, /<h3>Draft<\/h3>/);
  }
});

test("admin push markers move projects between counters immediately and respect the checkbox", async () => {
  const { get, run, ctx } = dashboard();
  const calls = [];
  ctx.window.UTranslateCloud.client.rpc = async (name, args) => {
    calls.push([name, args.workspace, args.pushed]);
    return { error: null };
  };
  const toggle = get("cloudAdminShowPushed");
  const summary = get("cloudAdminSummary");
  const list = get("cloudAdminList");
  const mark = () => run('toggleCloudTolgeePushStatus("ready")');
  await mark();
  assert.equal(calls.length, 0);
  run('cloudRole = "admin"; cloudUser = { id: "admin" }');
  await mark();
  assert.match(summary.innerHTML, /0 ready for export.*3 pushed to Tolgee/);
  assert.doesNotMatch(list.innerHTML, /<h3>ready<\/h3>/);
  toggle.checked = true;
  toggle.onchange();
  assert.match(list.innerHTML, /data-cloud-pushed="ready" aria-pressed="true"/);
  await mark();
  assert.match(summary.innerHTML, /1 ready for export.*2 pushed to Tolgee/);
  assert.match(list.innerHTML, /data-cloud-pushed="ready" aria-pressed="false"/);
  assert.deepEqual(calls, [
    ["set_workspace_tolgee_push_status", "ready", true],
    ["set_workspace_tolgee_push_status", "ready", false],
  ]);
  get("cloudShowPushed").checked = true;
  await run("loadCloudIdentity(null)");
  assert.equal(toggle.checked, false);
  assert.equal(get("cloudShowPushed").checked, false);
});

test("Continue shows loading on the clicked dashboard even if the hidden list contains the same project", async () => {
  for (const role of ["admin", "reviewer"]) {
    const { run, get, ctx } = desk();
    const clicked = Object.assign(element(), {
      dataset: { cloudOpen: "same-id" },
      closest(selector) { return selector === "[data-cloud-open]" ? this : null; },
    });
    const hidden = element();
    ctx.document.querySelector = () => hidden;
    run(`cloudRole = "${role}"; cloudUser = {id: "local-test"};
      readCloudWorkspace = (id, {progress}) => new Promise(resolve => {
        globalThis.reportLoad = progress;
        globalThis.finish = () => { cloudSession++; resolve({}); };
      });`);
    get(role === "admin" ? "cloudAdminList" : "cloudProjectsList").events.click({ target: clicked });
    assert.equal(clicked.textContent, "Loading 0%");
    assert.equal(clicked.disabled, true);
    ctx.reportLoad(3, 4);
    assert.equal(clicked.textContent, "Loading 75%");
    assert.equal(hidden.textContent, undefined);
    ctx.finish();
    await new Promise(setImmediate);
    assert.equal(clicked.disabled, false);
    assert.equal(clicked.textContent, "Continue");
  }
});
