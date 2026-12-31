// ULearning Translation Review Desk v39 — Arabic RTL previews with multi-rule ICU editing
      "use strict";
      const $ = (id) => document.getElementById(id);
      const nativeApp = window.UTranslateNative?.isNative === true;
      const cloudClient = window.UTranslateCloud?.client || null;
      const workspaceParts = window.UTranslateParts;
      const REVIEW_PART_SIZE = 500;
      document.documentElement.classList.toggle("native-app", nativeApp);
      const logClientError = (context, error) =>
        console.error(`[uTranslate] ${context}`, error);
      window.addEventListener("error", (event) =>
        logClientError("Unhandled browser error", event.error || event.message),
      );
      window.addEventListener("unhandledrejection", (event) =>
        logClientError("Unhandled promise rejection", event.reason),
      );
      const THEME_STORAGE_KEY = "ulearning-review-theme-v2";
      const DEFAULT_THEME = "palette-3";
      const VALID_THEMES = new Set([
        "original",
        "palette-1",
        "palette-2",
        "palette-3",
        "palette-4",
        "palette-5",
        "palette-6",
        "palette-7",
      ]);
      const CHINA_ONLY_TAG = "China Only";
      const FEATURE_REMOVED_TAG = "Feature Removed(Pending deletion)";
      const REVIEW_TAGS = [CHINA_ONLY_TAG];
      const REGULAR_PROPOSAL_VIEWS = new Set([
        "pending", "unchanged", "checkedUnchanged", "needs",
      ]);
      function isAdminUser() {
        return cloudRole === "admin";
      }
      function normalizedTagName(value) {
        return String(value ?? "").trim().toLocaleLowerCase();
      }
      function rowHasReviewTag(row, tagName) {
        const wanted = normalizedTagName(tagName);
        return normalizeKeyTags(row?.tags).some(
          (tag) => normalizedTagName(tag.name) === wanted,
        );
      }
      // Pending deletion is a pass-through, even for admins and China Only.
      // Match the whole tag, with or without the space before the parenthesis.
      function isPendingDeletion(row) {
        const tags = row?.tags ?? row?.keyTags;
        return Array.isArray(tags) && tags.some((tag) =>
          normalizedTagName(typeof tag === "string" ? tag : tag?.name)
            .replace(/\s+\(/, "(") === FEATURE_REMOVED_TAG.toLowerCase(),
        );
      }
      function isReviewableRow(row) {
        return !isDeletedAfterUpdate(row) && !isPendingDeletion(row);
      }
      function isReviewArchiveRow(row) {
        return isDeletedAfterUpdate(row) && !isPendingDeletion(row);
      }
      function isChinaOnlyRow(row) {
        return isReviewableRow(row) && rowHasReviewTag(row, CHINA_ONLY_TAG);
      }
      function selectedReviewTag() {
        return isAdminUser() && currentView !== "chinaOnly" ? $("tagFilter").value : "";
      }
      function workspaceTagNames(reviewRows = rows.filter(isReviewableRow)) {
        return [
          ...new Set(
            reviewRows.flatMap((row) => normalizeKeyTags(row?.tags).map((tag) => tag.name)),
          ),
        ].sort((a, b) => a.localeCompare(b));
      }
      function refreshTagFilterOptions(reviewRows) {
        const select = $("tagFilter");
        if (!select) return;
        const previous = select.value;
        const names = workspaceTagNames(reviewRows).filter((name) =>
          doubleCheckMode || !REGULAR_PROPOSAL_VIEWS.has(currentView) ||
          normalizedTagName(name) !== normalizedTagName(CHINA_ONLY_TAG),
        );
        select.innerHTML = "";
        const all = document.createElement("option");
        all.value = "";
        all.textContent =
          languageConfig.toolLanguage === "zh" ? "全部标签" : "All tags";
        select.appendChild(all);
        names.forEach((name) => {
          const option = document.createElement("option");
          option.value = name;
          option.textContent = name;
          select.appendChild(option);
        });
        if (names.includes(previous)) select.value = previous;
        else select.value = "";
        select.hidden = !isAdminUser() || currentView === "chinaOnly";
      }
      function cardTagNamesForCurrentUI() {
        const selected = selectedReviewTag();
        return selected ? [selected] : REVIEW_TAGS;
      }
      function applyTheme(value, persist = true) {
        const theme = VALID_THEMES.has(value) ? value : DEFAULT_THEME;
        const stylesheet = $("themeStylesheet");
        if (theme === "original") {
          stylesheet.disabled = true;
        } else {
          stylesheet.href = `./themes/${theme}.css`;
          stylesheet.disabled = false;
        }
        document.documentElement.dataset.theme = theme;
        document
          .querySelectorAll("[data-theme-selector]")
          .forEach((selector) => (selector.value = theme));
        if (persist) {
          try {
            localStorage.setItem(THEME_STORAGE_KEY, theme);
          } catch (error) {}
        }
      }
      let initialTheme = DEFAULT_THEME;
      try {
        initialTheme = localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME;
      } catch (error) {}
      applyTheme(initialTheme, false);
      const esc = (s) =>
        String(s ?? "").replace(
          /[&<>"']/g,
          (c) =>
            ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            })[c],
        );
      const clone = (x) => JSON.parse(JSON.stringify(x));
      function screenshotImageUrl(screenshot, { preferThumbnail = false } = {}) {
        if (!screenshot || typeof screenshot !== "object") return "";
        const candidates = preferThumbnail
          ? [
              screenshot.thumbnail_url,
              screenshot.thumbnailUrl,
              screenshot.middle_sized_url,
              screenshot.middleSizedUrl,
              screenshot.remote_file_url,
              screenshot.file_url,
              screenshot.fileUrl,
              screenshot._previewDataUrl,
            ]
          : [
              screenshot.remote_file_url,
              screenshot.file_url,
              screenshot.fileUrl,
              screenshot.middle_sized_url,
              screenshot.middleSizedUrl,
              screenshot.thumbnail_url,
              screenshot.thumbnailUrl,
              screenshot._previewDataUrl,
            ];
        const value = candidates.find(
          (candidate) =>
            typeof candidate === "string" && candidate.trim().length > 0,
        );
        return value ? value.trim() : "";
      }
      function noScreenshotMessage() {
        return languageConfig.toolLanguage === "zh"
          ? "此键没有截图。"
          : "No screenshot for this key.";
      }
      const preloadedScreenshotUrls = new Set();
      const preloadingScreenshotUrls = new Set();
      function preloadScreenshotUrl(url) {
        return new Promise((resolve) => {
          const image = new Image();
          let settled = false;
          const finish = (loaded) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            image.onload = null;
            image.onerror = null;
            preloadingScreenshotUrls.delete(url);
            if (loaded) preloadedScreenshotUrls.add(url);
            resolve(loaded);
          };
          const timeout = setTimeout(() => finish(false), 30000);
          image.decoding = "async";
          image.onload = () => finish(true);
          image.onerror = () => finish(false);
          image.src = url;
        });
      }
      function preloadScreenshotsForRows(pageRows) {
        const urls = [
          ...new Set(
            (Array.isArray(pageRows) ? pageRows : []).flatMap((row) =>
              (Array.isArray(row?.screenshots) ? row.screenshots : [])
                .map((screenshot) => screenshotImageUrl(screenshot))
                .filter(Boolean),
            ),
          ),
        ].filter(
          (url) =>
            !preloadedScreenshotUrls.has(url) &&
            !preloadingScreenshotUrls.has(url),
        );
        if (!urls.length) return;
        urls.forEach((url) => preloadingScreenshotUrls.add(url));
        let next = 0;
        const worker = async () => {
          while (next < urls.length) {
            const url = urls[next++];
            await preloadScreenshotUrl(url);
          }
        };
        Promise.all(
          Array.from({ length: Math.min(4, urls.length) }, worker),
        ).catch((error) =>
          logClientError("Page screenshot preload failed", error),
        );
      }
      const ICU = window.UTranslateICU;
      if (!ICU)
        throw Error("The embedded ICU validation library could not be loaded.");
      function looksLikeIcuRule(value) {
        return /\{\s*[^,{}]+\s*,\s*(?:plural|select|selectordinal)\s*,/i.test(
          String(value ?? ""),
        );
      }
      function tolgeePluralEligibility(value) {
        try {
          const analysis = ICU.analyze(String(value ?? ""), icuLocale("target"));
          const rules = Array.isArray(analysis.rules) ? analysis.rules : [];
          if (
            !analysis.isIcu ||
            rules.length !== 1 ||
            rules[0].type !== "plural"
          )
            return {
              eligible: false,
              variable: null,
              type: null,
              reason:
                "Tolgee Use plural forms requires exactly one cardinal plural rule. Ordinal ICU remains valid raw ICU without this key setting.",
            };
          return {
            eligible: true,
            variable: rules[0].variable,
            type: rules[0].type,
            reason: "",
          };
        } catch (error) {
          return {
            eligible: false,
            variable: null,
            type: null,
            reason: String(error.message || error),
          };
        }
      }
      const RTL_LANGUAGE_CODES = new Set([
        "ar",
        "fa",
        "he",
        "ur",
        "ps",
        "sd",
        "ku",
        "ug",
        "yi",
      ]);
      function isRtlLanguage(language = languageConfig.targetCode) {
        return RTL_LANGUAGE_CODES.has(
          String(language || "").toLowerCase().split("-")[0],
        );
      }
      function hasRtlScript(value) {
        return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.test(
          String(value ?? ""),
        );
      }
      function stripBidiControls(value) {
        return String(value ?? "").replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "");
      }
      // Keep numeric/Latin placeholders together when an ICU message is shown in RTL text.
      // The controls are invisible and are only added to exported RTL ICU messages.
      function protectRtlIcuBidi(value, language = languageConfig.targetCode) {
        const text = String(value ?? "");
        if (!isRtlLanguage(language) || !looksLikeIcuRule(text)) return text;
        let protectedBranches = 0;
        const branchProtected = text.replace(
          /((?:zero|one|two|few|many|other|=\d+)\s*\{)((?:[^{}]|\{[A-Za-z_][A-Za-z0-9_.-]*\})*)(\})/g,
          (match, open, body, close) => {
            if (/\u2066|\u2067/.test(body)) return match;
            protectedBranches += 1;
            return `${open}\u2066${body}\u2069${close}`;
          },
        );
        if (protectedBranches) return branchProtected;
        return text.replace(
          /(?<![\u2066\u2067])\{([A-Za-z_][A-Za-z0-9_.-]*)\}(?![\u2069])/g,
          "\u2066{$1}\u2069",
        );
      }
      function icuLocale(kind = "target") {
        return (
          exactLanguageTag(kind) ||
          (kind === "base"
            ? languageConfig.baseCode
            : languageConfig.targetCode) ||
          "en"
        );
      }
      function validateIcuTranslation(row, value) {
        const text = String(value ?? "");
        const suspectedIcu = looksLikeIcuRule(text);
        let candidate;
        try {
          candidate = ICU.analyze(text, icuLocale("target"));
        } catch (error) {
          return {
            isIcu: suspectedIcu,
            valid: !suspectedIcu,
            error: suspectedIcu ? String(error.message || error) : "",
            analysis: null,
          };
        }
        if (!candidate.isIcu)
          return { isIcu: false, valid: true, error: "", analysis: candidate };

        return { isIcu: true, valid: true, error: "", analysis: candidate };
      }
      function serializeIcuLiteral(value, inPlural = false) {
        let output = String(value ?? "")
          .replace(/'/g, "''")
          .replace(/[{}]/g, (character) => `'${character}'`);
        if (inPlural) output = output.replace(/#/g, "'#'");
        return output;
      }
      function serializeIcuElement(element, inPlural = false) {
        if (!element || typeof element !== "object") return null;
        if (element.type === 0)
          return serializeIcuLiteral(element.value, inPlural);
        if (element.type === 1) return `{${element.value}}`;
        if (element.type === 7) return "#";
        if (element.type === 5 || element.type === 6) {
          const ruleType =
            element.type === 5
              ? "select"
              : element.pluralType === "ordinal"
                ? "selectordinal"
                : "plural";
          const offset =
            element.type === 6 && element.offset
              ? ` offset:${element.offset}`
              : "";
          const options = Object.entries(element.options || {})
            .map(([selector, option]) => {
              const body = serializeIcuElements(
                option.value,
                element.type === 6,
              );
              return body == null ? null : `${selector} {${body}}`;
            });
          if (options.some((option) => option == null)) return null;
          return `{${element.value}, ${ruleType},${offset} ${options.join(" ")}}`;
        }
        return null;
      }
      function serializeIcuElements(elements, inPlural = false) {
        const output = (elements || []).map((element) =>
          serializeIcuElement(element, inPlural),
        );
        return output.some((part) => part == null) ? null : output.join("");
      }
      function icuSampleValues(
        value,
        requestedValues = {},
        languageKind = "target",
      ) {
        try {
          const analysis = ICU.analyze(
            String(value ?? ""),
            icuLocale(languageKind),
          );
          const ruleVariables = new Set(
            (analysis.rules || []).map((rule) => rule.variable),
          );
          return Object.fromEntries(
            Object.entries(analysis.arguments || {}).map(([name, type]) => {
              if (!ruleVariables.has(name) && type === "argument")
                return [name, "{" + name + "}"];
              const hasRequestedValue = Object.prototype.hasOwnProperty.call(
                requestedValues || {},
                name,
              );
              return [
                name,
                hasRequestedValue
                  ? ["number", "plural", "selectordinal"].includes(type) &&
                    requestedValues[name] !== ""
                    ? Number(requestedValues[name])
                    : requestedValues[name]
                  : type === "select"
                    ? "other"
                    : DEFAULT_ICU_PREVIEW_VALUE,
              ];
            }),
          );
        } catch (_) {
          return {};
        }
      }
      function cardIcuView(
        value,
        showRaw = false,
        previewValues = {},
        languageKind = "target",
      ) {
        const text = String(value ?? "");
        if (!looksLikeIcuRule(text) || showRaw)
          return { text: stripBidiControls(text), note: "", preview: false };
        try {
          const analysis = ICU.analyze(text, icuLocale(languageKind));
          const values = icuSampleValues(text, previewValues, languageKind);
          const languageCode =
            languageKind === "base"
              ? languageConfig.baseCode
              : languageConfig.targetCode;
          const formatted = ICU.format(
            protectRtlIcuBidi(text, languageCode),
            icuLocale(languageKind),
            values,
          );
          const ruleVariables = new Set(
            (analysis.rules || []).map((rule) => rule.variable),
          );
          const displayedValues = Object.fromEntries(
            Object.entries(values).filter(([name]) => ruleVariables.has(name)),
          );
          const displayedTypes = Object.fromEntries(
            Object.entries(analysis.arguments || {}).filter(([name]) =>
              ruleVariables.has(name),
            ),
          );
          const assignments = Object.entries(displayedValues)
            .map(([name, sample]) => `${name}=${sample}`)
            .join(", ");
          return {
            text: stripBidiControls(formatted),
            note: assignments
              ? `${languageConfig.toolLanguage === "zh" ? "示例" : "Sample"}: ${assignments}`
              : languageConfig.toolLanguage === "zh"
                ? "ICU 预览"
                : "ICU preview",
            preview: true,
            previewValues: displayedValues,
            previewTypes: displayedTypes,
          };
        } catch (_) {
          return { text: stripBidiControls(text), note: "", preview: false };
        }
      }
      const DB_NAME = "ulearning-translation-review",
        DB_VERSION = 1,
        STORE = "workspace";
      const REPLACEMENT_GLOSSARY_STORAGE_KEY =
        "ulearning-translation-review-proposal-glossary-v1";
      let db = null,
        tolgee = null,
        originalTolgeeJson = null,
        rows = [],
        currentView = "pending",
        page = 1,
        pageByView = {},
         activeEditKey = null,
         activeEditSource = null,
        activeIcuToolsExpanded = false,
        restoreModalContext = "workspace",
        activeScreenshotKey = null,
        activeScreenshotIndexes = [],
        activeScreenshotPosition = 0,
        activeContextProfileKey = null,
        activeContextProfileIndexes = [],
        activeContextProfilePosition = 0,
        activePluralModeDraft = false,
        importedAt = null,
        proposalCount = 0,
        autosaveDirectoryHandle = null,
        autosaveFileHandle = null,
        persistQueue = Promise.resolve(),
        lastSavedAt = null,
        setupScreenshotsHandled = false,
        icuRawVisible = new Set(),
         replacementGlossary = storedReplacementGlossary();
      let cloudUser = null,
        cloudProfile = null,
        cloudRole = "reviewer",
        cloudWorkspaceId = null,
        cloudWorkspaceKey = null,
        cloudWorkspaceVersion = null,
        cloudManifest = null,
        cloudSession = 0,
        cloudWorkspaceOwnerId = null,
        cloudBlockedWorkspaceKey = null,
        restoredCloudLink = null,
        cloudHydrating = false,
        cloudSyncTimer = null,
        pendingCloudSnapshot = null,
        cloudChangeRevision = 0,
        cloudSyncedRevision = 0,
        teamCloudRecords = [],
        adminCloudRecords = [],
        teamReviewerFilterInitialized = false,
        cloudDashboardIsHome = false,
        cloudAuthReturnScreen = "dashboard",
        activeAssignmentWorkspace = null,
        activeCloudReuploadRecord = null,
        pendingCloudMetadataWorkspaceId = null,
        cloudSyncQueue = Promise.resolve();
      const CLOUD_DEVICE_ID_KEY = "utranslate-cloud-device-id-v1";
      let cloudDeviceId = "";
      try {
        cloudDeviceId = localStorage.getItem(CLOUD_DEVICE_ID_KEY) || "";
        if (!cloudDeviceId) {
          cloudDeviceId = crypto.randomUUID();
          localStorage.setItem(CLOUD_DEVICE_ID_KEY, cloudDeviceId);
        }
      } catch (_) {
        cloudDeviceId = `device-${Math.random().toString(36).slice(2)}`;
      }
      const DEFAULT_ICU_PREVIEW_VALUE = 6;
      const icuPreviewValuesByRow = new Map();
      function rowIcuPreviewValues(row) {
        return icuPreviewValuesByRow.get(rowIdentity(row)) || {};
      }
      let doubleCheckMode = false;
      let pendingToastUndo = null;
      const mobileDeckMedia = window.matchMedia("(max-width: 700px)");
      let mobileDeckState = {
        signature: "",
        deckNumber: 1,
        size: 10,
        identities: [],
        initialSize: 0,
        complete: false,
      };
      let mobileDeckGesture = null;
      let suppressMobileDeckClickUntil = 0;
      let pendingMobileExport = null;
      let nativeRestoreBackupSelection = null;
      let languageConfig = {
        baseCode: "zh",
        targetCode: "en",
        baseTag: "zh",
        targetTag: "en",
        toolLanguage: "en",
      };
      const LANGUAGES = {
        zh: { name: "Chinese (中文)", field: "chinese" },
        en: { name: "English", field: "english" },
        es: { name: "Spanish (español)", field: "spanish" },
        pt: { name: "Portuguese (português)", field: "portuguese" },
        ar: { name: "Arabic (العربية)", field: "arabic" },
      };
      function normalizeReplacementGlossary(entries) {
        const byIdentity = new Map();
        (Array.isArray(entries) ? entries : []).forEach((entry) => {
          const targetLanguage = String(entry?.target_language || "")
            .trim()
            .toLowerCase();
          const sourceTerm =
            typeof entry?.source_term === "string" ? entry.source_term : "";
          const replacementTerm =
            typeof entry?.replacement_term === "string"
              ? entry.replacement_term
              : "";
          if (!targetLanguage || !sourceTerm || sourceTerm === replacementTerm)
            return;
          byIdentity.set(`${targetLanguage}\u0000${sourceTerm}`, {
            target_language: targetLanguage,
            source_term: sourceTerm,
            replacement_term: replacementTerm,
            created_at: entry.created_at || new Date().toISOString(),
            updated_at:
              entry.updated_at || entry.created_at || new Date().toISOString(),
            application_count: Number(entry.application_count) || 0,
            total_occurrences_changed:
              Number(entry.total_occurrences_changed) || 0,
            last_affected_proposals:
              Number(entry.last_affected_proposals) || 0,
          });
        });
        return [...byIdentity.values()];
      }
      function normalizedPluralModeRequest(value) {
        if (
          !value ||
          value.action !== "enable" ||
          (value.rule_type && value.rule_type !== "plural") ||
          typeof value.plural_arg_name !== "string" ||
          !value.plural_arg_name.trim()
        )
          return null;
        return {
          action: "enable",
          plural_arg_name: value.plural_arg_name.trim(),
          rule_type: "plural",
        };
      }
      function normalizeKeyTags(value) {
        if (!Array.isArray(value)) return [];
        const normalized = [];
        const seen = new Set();
        value.forEach((tag) => {
          const source =
            typeof tag === "string"
              ? { id: null, name: tag }
              : tag && typeof tag === "object"
                ? tag
                : null;
          if (!source) return;
          const name = String(source.name ?? "").trim();
          if (!name) return;
          const id = source.id == null || String(source.id).trim() === ""
            ? null
            : source.id;
          const identity = id == null
            ? `name:${name.toLocaleLowerCase()}`
            : `id:${String(id)}`;
          if (seen.has(identity)) return;
          seen.add(identity);
          normalized.push({ id, name });
        });
        return normalized;
      }
      // Some older workspaces only copied tags into the original import.
      // Recover the exclusion by key ID without changing the saved source.
      function workspaceRowsWithTags(data) {
        const source = data.originalTolgeeJson?.translations ?? data.tolgee?.translations;
        if (!Array.isArray(source)) return data.rows;
        const excluded = new Map();
        for (const entry of source) {
          if (entry?.key_id != null && isPendingDeletion(entry))
            excluded.set(String(entry.key_id), entry);
        }
        if (!excluded.size) return data.rows;
        return data.rows.map((row) => {
          const entry = excluded.get(String(row.key_id));
          if (!entry || isPendingDeletion(row) || isDeletedAfterUpdate(row)) return row;
          return { ...row, tags: normalizeKeyTags([
            ...(entry.tags ?? entry.keyTags), ...normalizeKeyTags(row.tags ?? row.keyTags),
          ]) };
        });
      }
      function normalizePersistedRow(row) {
        if (!row || typeof row !== "object") return row;
        const hasCurrentHumanEdit = row.decision === "edited";
        const hasImportedProposal =
          row._proposalImported === true ||
          (typeof row.proposal === "string" && row.proposal.trim() !== "");
        const normalized = {
          ...row,
          tags: normalizeKeyTags(row.tags ?? row.keyTags),
          // Combined proposal workspaces do not need to serialize this internal
          // marker. Infer it from their proposal value when they are opened.
          _proposalImported: hasImportedProposal,
          _originalIsPlural:
            typeof row._originalIsPlural === "boolean"
              ? row._originalIsPlural
              : null,
          _originalPluralArgName:
            typeof row._originalPluralArgName === "string"
              ? row._originalPluralArgName
              : null,
          pluralModeRequest: normalizedPluralModeRequest(
            row.pluralModeRequest,
          ),
          editedFrom: hasCurrentHumanEdit ? row.editedFrom : null,
          editedText: hasCurrentHumanEdit ? row.editedText : null,
          doubleChecked: row.doubleChecked === true,
          doubleCheckEdited: row.doubleCheckEdited === true,
          _deletedAfterUpdate: row._deletedAfterUpdate === true,
        };
        normalized.unable_to_translate = row.unable_to_translate === true;
        normalized.clarification_needed =
          !normalized.unable_to_translate && row.clarification_needed === true;
        if (
          normalized.unable_to_translate ||
          normalized.clarification_needed
        ) {
          normalized.decision =
            hasImportedProposal && normalized.proposal !== normalized.english
              ? "pending"
              : "unchanged";
          normalized.decisionAt = null;
          normalized.finalEnglish = undefined;
          normalized.pluralModeRequest = null;
          normalized.editedFrom = null;
          normalized.editedText = null;
          normalized.doubleChecked = false;
          normalized.doubleCheckEdited = false;
          normalized.doubleCheckEditedAt = null;
        }
        return normalized;
      }
      function storedReplacementGlossary() {
        try {
          return normalizeReplacementGlossary(
            JSON.parse(localStorage.getItem(REPLACEMENT_GLOSSARY_STORAGE_KEY)),
          );
        } catch (_) {
          return [];
        }
      }
      function saveReplacementGlossary(entries) {
        replacementGlossary = normalizeReplacementGlossary(entries);
        try {
          localStorage.setItem(
            REPLACEMENT_GLOSSARY_STORAGE_KEY,
            JSON.stringify(replacementGlossary),
          );
        } catch (_) {}
      }
      function currentGlossaryLanguage() {
        return String(
          languageConfig.targetTag || languageConfig.targetCode || "",
        )
          .trim()
          .toLowerCase();
      }
      function recordReplacementRule(
        sourceTerm,
        replacementTerm,
        occurrences,
        affectedProposals,
      ) {
        const now = new Date().toISOString();
        const targetLanguage = currentGlossaryLanguage();
        const entries = normalizeReplacementGlossary(replacementGlossary);
        const existing = entries.find(
          (entry) =>
            entry.target_language === targetLanguage &&
            entry.source_term === sourceTerm,
        );
        if (existing) {
          existing.replacement_term = replacementTerm;
          existing.updated_at = now;
          existing.application_count += 1;
          existing.total_occurrences_changed += occurrences;
          existing.last_affected_proposals = affectedProposals;
        } else {
          entries.push({
            target_language: targetLanguage,
            source_term: sourceTerm,
            replacement_term: replacementTerm,
            created_at: now,
            updated_at: now,
            application_count: 1,
            total_occurrences_changed: occurrences,
            last_affected_proposals: affectedProposals,
          });
        }
        saveReplacementGlossary(entries);
      }
      const UI = {
        en: {
          setupTitle: "Prepare your review workspace",
          setupIntro:
            "The source and target languages are read automatically from the project JSON. Choose the interface language, then open a workspace.",
          configTitle: "1. Interface language",
          baseLabel: "Base / source language",
          targetLabel: "Target / translation language",
          uiLabel: "Tool interface language",
          importTitle: "2. Open your review workspace",
          importDesc:
            "Open one combined workspace JSON to start a new review or resume existing work. Tolgee screenshot links load automatically when available.",
          importJson: "Import original + proposal JSON",
          restore: "Open review workspace",
          legacyImportSummary: "Legacy two-file import",
          legacyImportHelp:
            "For older projects that still use separate original Tolgee and proposal JSON files.",
          doubleCheck: "Conduct double check",
          generateFinalPackage: "Generate final package",
          screenshotsBtn: "Import screenshots folder",
          skipShots: "No screenshots to import — skip",
          folderTitle: "3. Choose where progress is saved",
          folderDesc:
            "Select the folder containing this standalone HTML file if you want file autosave. The tool creates a save/ subfolder and writes a separate progress JSON for the current project.",
          chooseFolder: "Choose saving folder",
          continueBrowser: "Continue with browser autosave instead",
          navTitle: "Review views",
          chinaOnly: "China Only",
          ignoreChinaOnly: "Ignore all",
          applyChinaOnly: "Apply all",
          keepExisting: "Keep existing",
          needs: "Needs review",
          pending: "Pending review",
          accepted: "Accepted / edited",
          rejected: "Rejected",
          unchanged: "Unchanged proposals",
          checkedUnchanged: "Checked unchanged proposals",
          doubleToCheck: "To be checked",
          doubleChecked: "Checked",
          reviewed: "Reviewed keys",
          untranslatable: "Unable to translate",
          all: "All strings",
          importTop: "Import screenshots folder",
          replaceTerms: "Replace glossary terms",
          chooseToolFolder: "Change saving location",
          backup: "Download backup",
          report: "Download review report",
          restoreTop: "Restore backup",
          refreshKeyTags: "Refresh key tags",
          refreshScreenshotLinks: "Refresh screenshot links",
          refreshContext: "Refresh context descriptions",
          refreshProjectMetadata: "Refresh project metadata",
          tagFilter: "Filter by tag",
          updateProject: "Update existing project",
          deletedAfterUpdate: "Deleted after update",
          clear: "Clear workspace",
          export: "Export final file",
          loaded: "All strings",
          pendingStat: "Pending review",
          approvedStat: "Accepted / edited",
          rejectedStat: "Rejected",
          progress: "Decision progress",
          search: "Search selected fields…",
          searchInAll: "Search in: all fields",
          searchInCount: "Search in {count} fields",
          searchSource: "Source text",
          searchOriginal: "Original translation",
          searchProposal: "ChatGPT proposal",
          searchFinal: "Final result",
          searchKeyName: "Key name",
          searchKeyId: "Key ID",
          selectAllSearch: "Select all fields",
          unchangedGroup: "Unchanged proposal review",
          changedGroup: "Changed proposal review",
          attentionGroup: "Attention",
          restoreTitle: "Open review workspace",
          restoreIntro:
            "Select a new proposal workspace, progress backup, or final-transfer JSON. Tolgee screenshot links load automatically when available.",
          restoreFile: "Review workspace JSON (required)",
          restoreScreenshots: "Screenshots folder (optional)",
          restoreScreenshotsHelp:
            "You can continue without this folder. Screenshot metadata remains in the backup, but images will stay unavailable until loaded.",
          continueRestore: "Open workspace",
          anyConfidence: "Any confidence",
          low: "Low (<70)",
          medium: "Medium (70–89)",
          high: "High (90–100)",
          none: "No estimate",
          clarification: "Needs human clarification",
          unable: "Unable to translate",
          sourceOrder: "Source order",
          keySort: "Key A–Z",
          lowest: "Lowest confidence first",
          highest: "Highest confidence first",
          page10: "10 / page",
          page20: "20 / page",
          page50: "50 / page",
          page100: "100 / page",
          first: "« First",
          previous: "‹ Previous",
          next: "Next ›",
          last: "Last »",
          existing: "EXISTING",
          original: "ORIGINAL",
          proposal: "PROPOSAL",
          final: "FINAL",
          exportResult: "EXPORT RESULT",
          clickOriginal: "Click text to edit from original",
          clickProposal: "Click text to edit from proposal",
          accept: "✓ Accept",
          acceptUnchanged: "✓ Accept as reviewed",
          rejectBtn: "✕ Reject",
          undo: "Undo decision",
          unableFlag: "⚑ Flag unable to translate",
          flagged: "✓ Flagged unable to translate",
          context: "Context description and metadata",
          editTitle: "Edit final translation",
          editLabel: "Final translation to export",
          fromProposal: "Start from proposal",
          fromOriginal: "Start from original translation",
          saveEdit: "Save edit",
          cancel: "Cancel",
          clarificationNeeded: "Clarification needed",
          noSource: "(No source text)",
          emptyTarget: "(Empty target value)",
          noProposal: "No proposal imported for this key.",
          showScreenshot: "Show screenshot",
          screenshots: "Entry screenshots",
          noStrings: "No strings match this view",
          noReviewKeys: "No keys require review.",
          tryFilter: "Try another filter or search term.",
          noSourceLoaded: "Import the Tolgee JSON to begin.",
          reviewIntro:
            "Compare the source, existing translation, and proposal. Accept, reject, or edit each suggestion. Export one final file for handoff; Generate final package creates the final JSON and matching report.",
          exportTarget: "Export target-language update JSON",
          setupFootnote:
            "Signed-in workspaces synchronize online. Download backup remains available for manual handoff and recovery. The tool does not connect directly to Tolgee or call an AI service.",
          setupEyebrow: "FIRST-TIME WORKSPACE SETUP",
          languageHint:
            "The imported workspace supplies the exact source and target language tags used by review, cloud sync, and exports.",
          restoreHint:
            "The same button accepts a new proposal workspace, a progress backup, or a final-transfer file reopened for inspection.",
          liveLanguage: "Interface",
          theme: "Theme",
          signIn: "Sign in",
          account: "Account",
          backToDashboard: "Back to dashboard",
          cloudAuthIntro: "Sign in to synchronize review work between your devices.",
          email: "Email",
          password: "Password",
          signedInAs: "Signed in as",
          role: "Role:",
          reviewerRole: "reviewer",
          adminRole: "administrator",
          signOut: "Sign out",
          teamProjects: "Team projects",
          adminDashboard: "Admin dashboard",
          addNewProject: "Add new project",
          legacyTwoFileImport: "Legacy two-file import",
          refresh: "Refresh",
          backToReview: "Back to review",
          teamProjectsHelp:
            "Use Project tools on an assigned project to update it or refresh its tags, screenshot links, and context together.",
          adminProjectsHelp:
            "Use Project tools on a project to update it or refresh its tags, screenshot links, and context together.",
          teamProjectsIntro:
            "See team progress and continue a project assigned to you.",
          targetLanguage: "Target language",
          reviewer: "Reviewer",
          allTargetLanguages: "All target languages",
          allReviewers: "All reviewers",
          continueProject: "Continue",
          manageReviewers: "Manage reviewers",
          reupload: "Re-upload",
          projectTools: "Project tools",
          updateProjectShort: "Update project",
          uploadedBy: "Uploaded by",
          reviewersLabel: "Reviewers",
          noneAssigned: "None assigned",
          projectLabel: "Project",
          doubleCheckLabel: "Double check",
          reviewLabel: "Review",
          completeLabel: "complete",
          completedLabel: "completed",
          pendingLabel: "pending",
          unableLabel: "unable",
          uncheckedUnchangedLabel: "unchecked unchanged",
          updatedLabel: "Updated",
          readyForExport: "Ready for export",
          notReadyForExport: "Not ready for export",
          pushedToTolgee: "Pushed to Tolgee",
          showPushed: "Show pushed to Tolgee",
          allMatchingPushed: "All matching projects have been pushed to Tolgee. Select “Show pushed to Tolgee” to see them.",
          markPushedToTolgee: "Mark as pushed to Tolgee",
          clearPushedToTolgee: "Clear pushed-to-Tolgee status",
          loadingCloudProjects: "Loading cloud projects…",
          noMatchingProjects: "No matching synchronized projects.",
          projectSummary: "project",
          projectsLabel: "projects",
          reviewerSummary: "reviewer",
          reviewersSummary: "reviewers",
          readySummary: "ready for export",
          pushedSummary: "pushed to Tolgee",
          overallProgress: "overall review progress",
          you: "You",
          anotherReviewer: "Another reviewer",
          signInFirst: "Sign in first.",
          couldNotLoadCloudProjects: "Could not load cloud projects.",
        },
        zh: {
          setupTitle: "准备翻译审核工作区",
          setupIntro:
            "源语言和目标语言会自动从项目 JSON 读取。请选择工具界面语言，然后打开工作区。",
          configTitle: "1. 工具界面语言",
          baseLabel: "基础语言 / 源语言",
          targetLabel: "目标语言 / 待翻译语言",
          uiLabel: "工具界面语言",
          importTitle: "2. 打开审核工作区",
          importDesc:
            "打开一个合并的工作区 JSON，可开始新的审核或继续已有进度。可用的 Tolgee 截图链接会自动加载。",
          importJson: "导入原始 JSON + 提案 JSON",
          restore: "打开审核工作区",
          legacyImportSummary: "旧版双文件导入",
          legacyImportHelp:
            "适用于仍使用独立原始 Tolgee JSON 和提案 JSON 的旧项目。",
          doubleCheck: "进行双重复核",
          generateFinalPackage: "生成最终包",
          screenshotsBtn: "导入截图文件夹",
          skipShots: "无需导入截图，跳过",
          folderTitle: "3. 选择保存位置",
          folderDesc:
            "选择包含此独立 HTML 文件的文件夹以启用文件自动保存。工具会自动创建 save/ 文件夹，并为当前项目保存独立的进度 JSON。",
          chooseFolder: "选择保存文件夹",
          continueBrowser: "改用浏览器自动保存",
          navTitle: "审核视图",
          chinaOnly: "仅限中国",
          ignoreChinaOnly: "全部忽略",
          applyChinaOnly: "全部应用",
          keepExisting: "保留现有译文",
          needs: "需要关注",
          pending: "待审核",
          accepted: "已接受 / 已编辑",
          rejected: "已拒绝",
          unchanged: "未更改的提案",
          checkedUnchanged: "已检查的未更改提案",
          doubleToCheck: "待复核",
          doubleChecked: "已复核",
          reviewed: "已审核条目",
          untranslatable: "无法翻译",
          all: "全部字符串",
          importTop: "导入截图文件夹",
          replaceTerms: "替换术语表术语",
          chooseToolFolder: "更改保存位置",
          backup: "下载备份",
          report: "下载审核报告",
          restoreTop: "恢复备份",
          refreshKeyTags: "刷新键标签",
          refreshScreenshotLinks: "刷新截图链接",
          refreshContext: "刷新上下文说明",
          refreshProjectMetadata: "刷新项目元数据",
          tagFilter: "按标签筛选",
          updateProject: "更新现有项目",
          deletedAfterUpdate: "更新后已删除",
          clear: "清空工作区",
          export: "导出最终文件",
          loaded: "全部字符串",
          pendingStat: "待审核",
          approvedStat: "已接受 / 已编辑",
          rejectedStat: "已拒绝",
          progress: "审核进度",
          search: "搜索所选字段…",
          searchInAll: "搜索范围：全部字段",
          searchInCount: "搜索 {count} 个字段",
          searchSource: "源文本",
          searchOriginal: "原始译文",
          searchProposal: "ChatGPT 提案",
          searchFinal: "最终结果",
          searchKeyName: "键名",
          searchKeyId: "键 ID",
          selectAllSearch: "选择全部字段",
          unchangedGroup: "未更改提案审核",
          changedGroup: "已更改提案审核",
          attentionGroup: "需要关注",
          restoreTitle: "打开审核工作区",
          restoreIntro:
            "请选择新的提案工作区、进度备份或最终交接 JSON。可用的 Tolgee 截图链接会自动加载。",
          restoreFile: "审核工作区 JSON（必需）",
          restoreScreenshots: "截图文件夹（可选）",
          restoreScreenshotsHelp:
            "无需选择截图文件夹也可以继续。截图元数据仍会保留，但图片在加载前不可用。",
          continueRestore: "打开工作区",
          anyConfidence: "所有置信度",
          low: "低（<70）",
          medium: "中（70–89）",
          high: "高（90–100）",
          none: "无估计",
          clarification: "需要人工澄清",
          unable: "无法翻译",
          sourceOrder: "源顺序",
          keySort: "键名 A–Z",
          lowest: "置信度从低到高",
          highest: "置信度从高到低",
          page10: "每页 10 条",
          page20: "每页 20 条",
          page50: "每页 50 条",
          page100: "每页 100 条",
          first: "« 首页",
          previous: "‹ 上一页",
          next: "下一页 ›",
          last: "末页 »",
          existing: "现有译文",
          original: "原文",
          proposal: "翻译提案",
          final: "最终译文",
          exportResult: "导出结果",
          clickOriginal: "点击原译文可从原文开始编辑",
          clickProposal: "点击提案可从提案开始编辑",
          accept: "✓ 接受",
          acceptUnchanged: "✓ 接受并标记已审核",
          rejectBtn: "✕ 拒绝",
          undo: "撤销决定",
          unableFlag: "⚑ 标记为无法翻译",
          flagged: "✓ 已标记为无法翻译",
          context: "上下文说明和元数据",
          editTitle: "编辑最终译文",
          editLabel: "要导出的最终译文",
          fromProposal: "从提案开始",
          fromOriginal: "从原始译文开始",
          saveEdit: "保存编辑",
          cancel: "取消",
          clarificationNeeded: "需要澄清",
          noSource: "（无源文本）",
          emptyTarget: "（目标译文为空）",
          noProposal: "此键没有导入提案。",
          showScreenshot: "查看截图",
          screenshots: "条目截图",
          noStrings: "此视图没有匹配的字符串",
          noReviewKeys: "没有需要审核的条目。",
          tryFilter: "请尝试其他筛选条件或搜索词。",
          noSourceLoaded: "请先导入 Tolgee JSON。",
          reviewIntro:
            "对照源文本、现有译文和提案。逐条接受、拒绝或编辑建议，然后导出单个最终交接文件；“生成最终包”会创建最终 JSON 和匹配的审核报告。",
          exportTarget: "导出目标语言更新 JSON",
          setupFootnote:
            "登录后的工作区会在线同步。“下载备份”仍可用于手动交接和恢复。本工具不会直接连接 Tolgee，也不会调用 AI 服务。",
          setupEyebrow: "首次工作区设置",
          languageHint:
            "导入的工作区会提供审核、云同步和导出所需的准确源语言及目标语言标签。",
          restoreHint:
            "同一按钮可打开新的提案工作区、进度备份，或重新打开最终交接文件进行检查。",
          liveLanguage: "界面语言",
          theme: "主题",
          signIn: "登录",
          account: "账户",
          backToDashboard: "返回项目主页",
          cloudAuthIntro: "登录后可在不同设备之间同步翻译审核工作。",
          email: "电子邮箱",
          password: "密码",
          signedInAs: "当前登录账户：",
          role: "角色：",
          reviewerRole: "审核员",
          adminRole: "管理员",
          signOut: "退出登录",
          teamProjects: "团队项目",
          adminDashboard: "管理员主页",
          addNewProject: "添加新项目",
          legacyTwoFileImport: "旧版双文件导入",
          refresh: "刷新",
          backToReview: "返回审核",
          teamProjectsHelp:
            "在分配给你的项目中使用“项目工具”，可更新项目，或同时刷新标签、截图链接和上下文。",
          adminProjectsHelp:
            "在项目中使用“项目工具”，可更新项目，或同时刷新标签、截图链接和上下文。",
          teamProjectsIntro: "查看团队进度，并继续处理分配给你的项目。",
          targetLanguage: "目标语言",
          reviewer: "审核员",
          allTargetLanguages: "全部目标语言",
          allReviewers: "全部审核员",
          continueProject: "继续",
          manageReviewers: "管理审核员",
          reupload: "重新上传",
          projectTools: "项目工具",
          updateProjectShort: "更新项目",
          uploadedBy: "上传者",
          reviewersLabel: "审核员",
          noneAssigned: "未分配",
          projectLabel: "项目",
          doubleCheckLabel: "双重复核",
          reviewLabel: "审核",
          completeLabel: "已完成",
          completedLabel: "已处理",
          pendingLabel: "待审核",
          unableLabel: "无法翻译",
          uncheckedUnchangedLabel: "未检查的未更改提案",
          updatedLabel: "更新时间",
          readyForExport: "可导出",
          notReadyForExport: "尚不可导出",
          pushedToTolgee: "已推送至 Tolgee",
          showPushed: "显示已推送至 Tolgee 的项目",
          allMatchingPushed: "符合筛选条件的项目均已推送至 Tolgee。勾选“显示已推送至 Tolgee 的项目”即可查看。",
          markPushedToTolgee: "标记为已推送至 Tolgee",
          clearPushedToTolgee: "清除已推送至 Tolgee 标记",
          loadingCloudProjects: "正在加载云端项目…",
          noMatchingProjects: "没有符合筛选条件的同步项目。",
          projectSummary: "个项目",
          projectsLabel: "个项目",
          reviewerSummary: "名审核员",
          reviewersSummary: "名审核员",
          readySummary: "个可导出",
          pushedSummary: "个已推送至 Tolgee",
          overallProgress: "总体审核进度",
          you: "你",
          anotherReviewer: "其他审核员",
          signInFirst: "请先登录。",
          couldNotLoadCloudProjects: "无法加载云端项目。",
        },
      };
      function tr(key) {
        return (
          (UI[languageConfig.toolLanguage] || UI.en)[key] || UI.en[key] || key
        );
      }
      function languageName(code) {
        return LANGUAGES[code]?.name || code;
      }
      function languageLabel(code) {
        return (
          {
            zh: "Chinese",
            en: "English",
            es: "Spanish",
            pt: "Portuguese",
            ar: "Arabic",
          }[code] || code
        );
      }
      function applyToolLanguage() {
        const zh = languageConfig.toolLanguage === "zh";
        document.documentElement.lang = zh ? "zh-CN" : "en";
        const text = (id, key) => {
          const el = $(id);
          if (el) el.textContent = tr(key);
        };
        text("setupEyebrow", "setupEyebrow");
        text("setupLanguageHint", "languageHint");
        text("setupRestoreHint", "restoreHint");
        text("setupTitle", "setupTitle");
        text("setupIntro", "setupIntro");
        text("setupConfigTitle", "configTitle");
        text("setupBaseLabel", "baseLabel");
        text("setupTargetLabel", "targetLabel");
        text("setupUiLabel", "uiLabel");
        text("setupImportTitle", "importTitle");
        text("setupImportDesc", "importDesc");
        text("setupImportJsons", "importJson");
        text("setupRestoreBackup", "restore");
        text("setupLegacyImportSummary", "legacyImportSummary");
        text("setupLegacyImportHelp", "legacyImportHelp");
        text("setupDoubleCheck", "doubleCheck");
        text("setupGenerateFinalPackage", "generateFinalPackage");
        text("setupImportScreenshots", "screenshotsBtn");
        text("setupSkipScreenshots", "skipShots");
        text("setupFolderTitle", "folderTitle");
        text("setupFolderDesc", "folderDesc");
        text("setupChooseFolder", "chooseFolder");
        text("setupContinueBrowser", "continueBrowser");
        text("setupFootnote", "setupFootnote");
        text("importFilesTop", "importTop");
        text("importScreenshotsTop", "screenshotsBtn");
        text("replaceTermsTop", "replaceTerms");
        text("autosaveFileTop", "chooseToolFolder");
        text("backupTop", "backup");
        text("restoreTop", "restoreTop");
        text("refreshProjectMetadataTop", "refreshProjectMetadata");
        text("updateProjectTop", "updateProject");
        text("setupUpdateProject", "updateProject");
        text("liveLanguageLabelText", "liveLanguage");
        text("cloudAuthThemeLabel", "theme");
        text("cloudAuthInterfaceLabel", "liveLanguage");
        text("cloudAuthIntro", "cloudAuthIntro");
        text("cloudEmailLabel", "email");
        text("cloudPasswordLabel", "password");
        text("cloudSignedInLabel", "signedInAs");
        text("cloudRoleLabel", "role");
        text("cloudLogout", "signOut");
        text("cloudLogin", "signIn");
        text("closeCloudAuth", "backToDashboard");
        text("cloudProjectsTitle", "teamProjects");
        text("cloudProjectsAddWorkspace", "addNewProject");
        text("cloudProjectsLegacyImport", "legacyTwoFileImport");
        text("refreshCloudProjects", "refresh");
        text("cloudProjectsAccount", "account");
        text("closeCloudProjects", "backToReview");
        text("cloudProjectsThemeLabel", "theme");
        text("cloudProjectsInterfaceLabel", "liveLanguage");
        text("cloudProjectsHelp", "teamProjectsHelp");
        text("cloudProjectsIntro", "teamProjectsIntro");
        text("cloudProjectsTargetLabel", "targetLanguage");
        text("cloudProjectsReviewerLabel", "reviewer");
        text("cloudShowPushedLabel", "showPushed");
        text("cloudAdminTitle", "adminDashboard");
        text("adminUploadProject", "addNewProject");
        text("cloudAdminLegacyImport", "legacyTwoFileImport");
        text("refreshCloudAdmin", "refresh");
        text("cloudAdminAccount", "account");
        text("closeCloudAdmin", "backToReview");
        text("cloudAdminThemeLabel", "theme");
        text("cloudAdminInterfaceLabel", "liveLanguage");
        text("cloudAdminHelp", "adminProjectsHelp");
        text("cloudAdminTargetLabel", "targetLanguage");
        text("cloudAdminReviewerLabel", "reviewer");
        text("cloudAdminShowPushedLabel", "showPushed");
        if ($("cloudAccountRole"))
          $("cloudAccountRole").textContent =
            cloudRole === "admin" ? tr("adminRole") : tr("reviewerRole");
        const projectMenuLabel = $("projectMenuLabel");
        if (projectMenuLabel)
          projectMenuLabel.textContent = zh ? "项目" : "Project";
        const mobileNavToggle = $("mobileNavToggle");
        if (mobileNavToggle)
          mobileNavToggle.textContent = zh ? "审核视图" : "Review views";
        if ($("mobileFiltersButton"))
          $("mobileFiltersButton").textContent = zh ? "搜索和筛选" : "Search & filters";
        if ($("mobileFiltersTitle"))
          $("mobileFiltersTitle").textContent = zh ? "搜索和筛选" : "Search & filters";
        if ($("applyMobileFilters"))
          $("applyMobileFilters").textContent = zh ? "显示结果" : "Show results";
        document
          .querySelectorAll("[data-tool-language-selector]")
          .forEach(
            (selector) => (selector.value = languageConfig.toolLanguage),
          );
        document.querySelectorAll("[data-theme-selector]").forEach((selector) => {
          const labels = zh
            ? {
                original: "原始主题",
                "palette-1": "铜绿",
                "palette-2": "淡紫",
                "palette-3": "橙色 / 蓝色",
                "palette-4": "树莓红 / 森林绿",
                "palette-5": "暮色 / 青绿色",
                "palette-6": "海洋蓝 / 莓红",
                "palette-7": "Qwen 紫色",
              }
            : {
                original: "Original",
                "palette-1": "Verdigris",
                "palette-2": "Lavender",
                "palette-3": "Orange / Blue",
                "palette-4": "Raspberry / Forest",
                "palette-5": "Twilight / Teal",
                "palette-6": "Ocean / Berry",
                "palette-7": "Qwen Violet",
              };
          [...selector.options].forEach((option) => {
            if (labels[option.value]) option.textContent = labels[option.value];
          });
        });
        ["cloudTargetFilter", "cloudAdminTargetFilter"].forEach((id) => {
          if ($(id)?.options[0])
            $(id).options[0].textContent = tr("allTargetLanguages");
        });
        ["cloudReviewerFilter", "cloudAdminReviewerFilter"].forEach((id) => {
          if ($(id)?.options[0])
            $(id).options[0].textContent = tr("allReviewers");
        });
        const navMap = {
          chinaOnly: "chinaOnly",
          needs: "needs",
          pending: "pending",
          accepted: "accepted",
          rejected: "rejected",
          unchanged: "unchanged",
          checkedUnchanged: "checkedUnchanged",
          reviewed: "reviewed",
          clarification: "clarification",
          untranslatable: "untranslatable",
          deleted: "deletedAfterUpdate",
          all: "all",
          doubleToCheck: "doubleToCheck",
          doubleChecked: "doubleChecked",
          doubleAll: "all",
        };
        document.querySelectorAll(".nav[data-view]").forEach((b) => {
          const key = navMap[b.dataset.view];
          if (!key) return;
          const count = b.querySelector(".count");
          b.childNodes[0].textContent = tr(key) + " ";
        });
        text("navTitle", "navTitle");
        text("chinaOnlyTitle", "chinaOnly");
        text("ignoreChinaOnly", "ignoreChinaOnly");
        text("applyChinaOnly", "applyChinaOnly");
        text("unchangedGroupLabel", "unchangedGroup");
        text("changedGroupLabel", "changedGroup");
        text("attentionGroupLabel", "attentionGroup");
        const head = document.querySelector(".head .eyebrow");
        if (head)
          head.textContent = `${languageLabel(languageConfig.baseCode)} → ${languageLabel(languageConfig.targetCode)} · ${zh ? "人工审核" : "Human-in-the-loop"}`;
        const mainTitle = $("projectTitle");
        if (mainTitle && !tolgee)
          mainTitle.textContent = zh
            ? "翻译审核工作区"
            : "Translation review workspace";
        const mainDesc = document.querySelector(".head p");
        if (mainDesc) mainDesc.textContent = tr("reviewIntro");
        const statLabels = document.querySelectorAll(".stat label");
        [
          "loaded",
          "pendingStat",
          "approvedStat",
          "rejectedStat",
          "progress",
        ].forEach((k, i) => {
          if (statLabels[i]) statLabels[i].textContent = tr(k);
        });
        const statSmalls = document.querySelectorAll(".stat small");
        if (statSmalls.length >= 5) {
          statSmalls[0].textContent = zh
            ? "来自 Tolgee 导出"
            : "From Tolgee export";
          statSmalls[2].textContent = zh
            ? "将使用选定的目标译文"
            : "Will use selected target translation";
          statSmalls[3].textContent = zh
            ? "保留原有目标译文"
            : "Original target retained";
          statSmalls[4].textContent = zh
            ? "已决定提案数 / 总提案数"
            : "Decided proposals / total proposals";
        }
        const q = $("q");
        if (q) q.placeholder = tr("search");
        const tagFilter = $("tagFilter");
        if (tagFilter) {
          refreshTagFilterOptions();
          tagFilter.setAttribute("aria-label", tr("tagFilter"));
        }
        const optionMap = {
          confidence: [
            ["any", "anyConfidence"],
            ["low", "low"],
            ["medium", "medium"],
            ["high", "high"],
            ["none", "none"],
          ],
          sort: [
            ["source", "sourceOrder"],
            ["key", "keySort"],
            ["confidenceAsc", "lowest"],
            ["confidenceDesc", "highest"],
          ],
          pageSize: [
            ["10", "page10"],
            ["20", "page20"],
            ["50", "page50"],
            ["100", "page100"],
          ],
        };
        for (const [id, opts] of Object.entries(optionMap)) {
          const el = $(id);
          if (el)
            for (const [value, key] of opts) {
              const o = [...el.options].find((x) => x.value === value);
              if (o) o.textContent = tr(key);
            }
        }
        document.querySelectorAll("[data-search-label]").forEach((el) => {
          const key = el.dataset.searchLabel;
          const label = el.parentElement?.querySelector("span");
          if (label) label.textContent = tr(key);
        });
        text("selectAllSearchScopes", "selectAllSearch");
        updateSearchScopeCaption();
        for (const id of [
          "firstPage",
          "prevPage",
          "prevBottom",
          "nextPage",
          "nextBottom",
          "lastPage",
        ]) {
          const el = $(id);
          if (el) {
            const map = {
              firstPage: "first",
              prevPage: "previous",
              prevBottom: "previous",
              nextPage: "next",
              nextBottom: "next",
              lastPage: "last",
            };
            el.textContent = tr(map[id]);
          }
        }
        text("modalTitle", zh ? "导入文件" : "Import files");
        text(
          "modalIntro",
          zh
            ? "导入原始 Tolgee 导出文件和 ChatGPT 提案文件。两者可以分别导入。"
            : "Load the original Tolgee export and the ChatGPT proposal file. They can be imported separately.",
        );
        text("loadFiles", zh ? "导入所选文件" : "Import selected file(s)");
        text("cancelModal", "cancel");
        text("saveEdit", "saveEdit");
        text("cancelEdit", "cancel");
        text("closeEdit", zh ? "✕" : "✕");
        text(
          "editKeyboardHint",
          zh
            ? "按 Enter 保存；按 Shift+Enter 插入换行。"
            : "Press Enter to save. Use Shift+Enter to insert a new line.",
        );
        updateIcuToolsVisibility();
        text("icuToolsTitle", zh ? "ICU 规则工具" : "ICU rule tools");
        text(
          "icuToolsHelp",
          zh
            ? "根据正在编辑的译文，为每个适用变量添加基数或序数规则，然后在保存前分别测试每个变量并验证组合消息。源文本中的占位符不会限制 ICU 编辑。"
            : "Add cardinal or ordinal rules using the translation being edited, then test every variable independently before saving. Source-text placeholders do not restrict ICU editing.",
        );
        text("icuVariableLabel", zh ? "数量变量" : "Quantity variable");
        text("icuRuleTypeLabel", zh ? "规则类型" : "Rule type");
        text("createIcuRule", zh ? "添加 ICU 规则" : "Add ICU rule");
        text(
          "icuTestValuesLabel",
          zh ? "分别设置每个 ICU 变量的预览值" : "Preview ICU variables independently",
        );
        text("icuLivePreviewLabel", zh ? "实时结果" : "Live result");
        text("restoreBackupTitle", "restoreTitle");
        text("restoreBackupIntro", "restoreIntro");
        text("restoreBackupFileLabel", "restoreFile");
        text("restoreScreenshotsLabel", "restoreScreenshots");
        text("restoreScreenshotsHelp", "restoreScreenshotsHelp");
        text("continueRestoreBackup", "continueRestore");
        text("cancelRestoreBackup", "cancel");
        const icuRuleType = $("icuRuleType");
        if (icuRuleType) {
          icuRuleType.options[0].textContent = zh
            ? "基数复数"
            : "Cardinal plural";
          icuRuleType.options[1].textContent = zh
            ? "序数复数"
            : "Ordinal plural";
        }
        text(
          "replaceTermsTitle",
          zh ? "替换目标语言术语" : "Replace target-language terms",
        );
        text(
          "replaceFindLabel",
          zh
            ? `查找精确的${languageLabel(languageConfig.targetCode)}术语`
            : `Find exact ${languageLabel(languageConfig.targetCode)} term`,
        );
        text("replaceWithLabel", zh ? "替换为" : "Replace with");
        text("replaceScopeLabel", zh ? "应用范围" : "Apply to");
        const replaceScope = $("replaceScope");
        if (replaceScope) {
          const pendingOption = [...replaceScope.options].find(
            (option) => option.value === "pending",
          );
          const allOption = [...replaceScope.options].find(
            (option) => option.value === "all",
          );
          if (pendingOption)
            pendingOption.textContent = zh
              ? "仅待审核提案"
              : "Pending proposals only";
          if (allOption)
            allOption.textContent = zh
              ? "所有条目，包括已决定的最终译文"
              : "All entries, including decided final translations";
        }
        text(
          "glossaryHeading",
          zh
            ? `已保存的${languageLabel(languageConfig.targetCode)}术语表`
            : `Saved ${languageLabel(languageConfig.targetCode)} glossary`,
        );
        text("cancelReplaceTerms", zh ? "关闭" : "Close");
        text(
          "downloadGlossaryJson",
          zh ? "下载术语表 JSON" : "Download glossary JSON",
        );
        text(
          "applyTermReplacement",
          zh ? "替换并保存规则" : "Replace and save rule",
        );
        const editTitle = $("editMeta");
        if (editTitle && activeEditKey) {
          const r = findRow(activeEditKey);
          if (r)
            editTitle.textContent = `${zh ? "键名" : "Key"}: ${r.key} · ${languageLabel(languageConfig.baseCode)}: ${r.chinese}`;
        }
        const editHeading = document.querySelector("#editModal .modalhead h2");
        if (editHeading) editHeading.textContent = tr("editTitle");
        const editLabel = document.querySelector('label[for="editText"]');
        if (editLabel) editLabel.textContent = tr("editLabel");
        const brandText = document.querySelector(".brand .brand-text");
        if (brandText)
          brandText.textContent = doubleCheckMode
            ? zh
              ? "双重复核"
              : "Double Check"
            : zh
              ? "翻译审核工作台"
              : "Review Desk";
        const exportButton = $("exportTop");
        if (exportButton)
          exportButton.textContent = tr("export");
        const setupBrandText = document.querySelector(
          ".setup-brand .brand-text",
        );
        if (setupBrandText)
          setupBrandText.textContent = zh ? "翻译审核" : "Translation Review";
        const dropLabels = document.querySelectorAll(".drop label");
        if (dropLabels.length >= 3) {
          dropLabels[0].textContent = zh
            ? "1. 原始 Tolgee JSON（最终导出必需）"
            : "1. Original Tolgee JSON (required for final export)";
          dropLabels[1].textContent = zh
            ? "2. ChatGPT 提案 JSON（可选）"
            : "2. ChatGPT proposals JSON (optional)";
          dropLabels[2].textContent = zh
            ? "3. 截图文件夹（可选）"
            : "3. Screenshots folder (optional fallback)";
        }
        const dropSmalls = document.querySelectorAll(".drop small");
        if (dropSmalls.length >= 3 && zh) {
          dropSmalls[0].textContent =
            "预期结构：schema_version、project、export_metadata、translations[]。截图元数据用于审核并保存在备份中；最终 Tolgee 更新导出不包含截图数据。";
          dropSmalls[1].textContent =
            "预期结构为包含 translations[] 或 proposals[] 的 JSON。按 object_id、key_id、精确 namespace + key 的顺序匹配；仅在 key 唯一时才使用裸 key。";
          dropSmalls[2].textContent =
            "选择导出截图所在文件夹。工具会根据 screenshots[].local_file、filename 或 screenshot_id 将图片匹配到 Tolgee 条目。";
        }
        const screenshotTitle = $("screenshotModalTitle");
        if (screenshotTitle && !$("screenshotModal").classList.contains("open"))
          screenshotTitle.textContent = zh ? "条目截图" : "Entry screenshot";
        const previousScreenshot = $("previousScreenshot");
        const nextScreenshot = $("nextScreenshot");
        if (previousScreenshot) {
          const label = zh ? "上一张截图" : "Previous screenshot";
          previousScreenshot.title = label;
          previousScreenshot.setAttribute("aria-label", label);
        }
        if (nextScreenshot) {
          const label = zh ? "下一张截图" : "Next screenshot";
          nextScreenshot.title = label;
          nextScreenshot.setAttribute("aria-label", label);
        }
        updateDashboardHomeControls();
        if (teamCloudRecords.length) {
          populateCloudFilter(
            "cloudTargetFilter",
            "cloudReviewerFilter",
            teamCloudRecords,
            { preserveEmptyReviewer: true },
          );
          renderTeamCloudProjects();
        }
        if (adminCloudRecords.length) {
          populateCloudFilter(
            "cloudAdminTargetFilter",
            "cloudAdminReviewerFilter",
            adminCloudRecords,
            { preserveEmptyReviewer: true },
          );
          renderAdminCloudProjects();
        }
      }
      function setTrailingText(el, value) {
        for (let i = el.childNodes.length - 1; i >= 0; i--) {
          const n = el.childNodes[i];
          if (n.nodeType === 3 && n.textContent.trim()) {
            n.textContent = " " + value;
            return;
          }
        }
        el.append(document.createTextNode(" " + value));
      }
      function languageFieldCandidates(code, role) {
        const aliases = {
          zh: [
            "chinese",
            "zh",
            "zh-CN",
            "zh_CN",
            "source_zh",
            "text_zh",
            "zh_text",
          ],
          en: ["english", "en", "en-US", "source_en", "text_en", "en_text"],
          es: [
            "spanish",
            "es",
            "es-ES",
            "target_es",
            "translation_es",
            "text_es",
            "es_text",
            "translated_es",
            "es_translation",
          ],
          pt: [
            "portuguese",
            "português",
            "pt",
            "pt-PT",
            "pt-BR",
            "target_pt",
            "translation_pt",
            "text_pt",
            "pt_text",
            "translated_pt",
            "pt_translation",
          ],
          ar: [
            "arabic",
            "العربية",
            "ar",
            "ar-SA",
            "target_ar",
            "translation_ar",
            "text_ar",
            "ar_text",
            "translated_ar",
            "ar_translation",
          ],
        };
        const own = aliases[code] || [code];
        if (role === "base")
          return [
            ...own,
            "source_text",
            "source",
            "base_text",
            "base",
            "original_text",
            "original",
          ];
        return [
          ...own,
          "target_text",
          "target",
          "translation",
          "translated_text",
          "value",
        ];
      }
      function readLanguageValue(entry, code, role) {
        if (!entry || typeof entry !== "object") return "";
        for (const k of languageFieldCandidates(code, role)) {
          if (
            Object.prototype.hasOwnProperty.call(entry, k) &&
            entry[k] !== null &&
            entry[k] !== undefined
          )
            return String(entry[k]);
        }
        return "";
      }
      function syncExactLanguageTagsFromProject(data) {
        const project = data?.project || {};
        const importedBaseTag = project.base_language_tag;
        const importedTargetTag = project.target_language_tag;
        languageConfig.baseTag =
          typeof importedBaseTag === "string" && importedBaseTag.trim()
            ? importedBaseTag
            : languageConfig.baseTag || languageConfig.baseCode;
        languageConfig.targetTag =
          typeof importedTargetTag === "string" && importedTargetTag.trim()
            ? importedTargetTag
            : languageConfig.targetTag || languageConfig.targetCode;
        const languageCodeFromTag = (tag, fallback) => {
          const code = String(tag || "")
            .trim()
            .toLowerCase()
            .split(/[-_]/)[0];
          return Object.prototype.hasOwnProperty.call(LANGUAGES, code)
            ? code
            : fallback;
        };
        languageConfig.baseCode = languageCodeFromTag(
          languageConfig.baseTag,
          languageConfig.baseCode,
        );
        languageConfig.targetCode = languageCodeFromTag(
          languageConfig.targetTag,
          languageConfig.targetCode,
        );
      }
      function exactLanguageTag(role) {
        return role === "base"
          ? languageConfig.baseTag || languageConfig.baseCode
          : languageConfig.targetTag || languageConfig.targetCode;
      }
      function namespaceKeyIdentity(namespace, key) {
        return `${String(namespace ?? "")}\u0000${String(key ?? "")}`;
      }
      function escapeObjectIdComponent(value) {
        return String(value ?? "")
          .replace(/\\/g, "\\\\")
          .replace(/\./g, "\\.")
          .replace(/#/g, "\\#");
      }
      function buildObjectId(namespace, key, keyId, duplicateNamespaceKey) {
        const escapedKey = escapeObjectIdComponent(key);
        const base =
          namespace == null
            ? escapedKey
            : `${escapeObjectIdComponent(namespace)}.${escapedKey}`;
        if (!duplicateNamespaceKey) return base;
        if (keyId == null || String(keyId).trim() === "")
          throw Error(
            `Duplicate namespace/key pair ${base} requires key_id for safe identity.`,
          );
        return `${base}#${String(keyId)}`;
      }
      const STORE_KEY = "ulearning-translation-review-fallback-v1";
      let lastAutosaveStatusMessage = "";
      let lastAutosaveErrorNotified = "";
      function notify(msg, duration = 2600, undoAction = null) {
        const toast = $("toast");
        toast.innerHTML = "";
        const content = document.createElement("span");
        content.className = "toast-content";
        const message = document.createElement("span");
        message.textContent = String(msg ?? "");
        content.appendChild(message);
        pendingToastUndo = typeof undoAction === "function" ? undoAction : null;
        if (pendingToastUndo) {
          const undo = document.createElement("button");
          undo.type = "button";
          undo.className = "toast-undo";
          undo.textContent = languageConfig.toolLanguage === "zh" ? "点击撤销" : "Click to undo";
          undo.addEventListener("click", async () => {
            const action = pendingToastUndo;
            pendingToastUndo = null;
            toast.classList.remove("show");
            if (action) await action();
          });
          content.appendChild(undo);
        }
        toast.appendChild(content);
        toast.classList.add("show");
        clearTimeout(notify.t);
        notify.t = setTimeout(() => {
          pendingToastUndo = null;
          toast.classList.remove("show");
        }, duration);
      }
      function openDB() {
        return new Promise((resolve) => {
          if (!("indexedDB" in window)) {
            resolve(null);
            return;
          }
          let req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            let d = req.result;
            if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        });
      }
      /* --------------------------------------------------------------------------
   Persistence
   - Browser storage remains the automatic fallback.
   - For file autosave, the user selects the folder containing the standalone HTML file. The app creates/uses a child folder named save/.
   - A separate JSON backup is written for each project, using its name and ID.
   - Browsers cannot silently discover or write beside the HTML file: the user
     must grant folder access once. The remembered permission may need renewal.
   -------------------------------------------------------------------------- */
      function safeFolderPart(value) {
        return (
          String(value || "project")
            .normalize("NFC")
            .replace(/[^\p{L}\p{N}_.-]+/gu, "_")
            .replace(/^[_ .-]+|[_ .-]+$/g, "")
            .slice(0, 70) || "project"
        );
      }
      function autosaveFilename() {
        const project = tolgee?.project || {};
        const name = safeFolderPart(project.name || "project");
        const id =
          project.id !== undefined &&
          project.id !== null &&
          String(project.id) !== ""
            ? safeFolderPart(String(project.id))
            : "no_id";
        return `${name}_${id}.json`;
      }
      async function storeDirectoryHandle(handle) {
        if (db)
          await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, "readwrite");
            tx.objectStore(STORE).put(handle, "autosaveDirectoryHandle");
            tx.oncomplete = resolve;
            tx.onerror = () =>
              reject(tx.error || Error("Could not remember the tool folder"));
          });
      }
      async function clearStoredHandle(key) {
        if (db)
          await new Promise((resolve) => {
            const tx = db.transaction(STORE, "readwrite");
            tx.objectStore(STORE).delete(key);
            tx.oncomplete = resolve;
            tx.onerror = resolve;
          });
      }
      async function hasFileInDirectory(handle, name) {
        try {
          await handle.getFileHandle(name);
          return true;
        } catch (_) {
          return false;
        }
      }
      async function getAutosaveTargetDirectory() {
        if (!autosaveDirectoryHandle)
          throw Error("Choose a saving folder first.");
        let looksLikeToolFolder =
          (await hasFileInDirectory(autosaveDirectoryHandle, "index.html")) &&
          (await hasFileInDirectory(autosaveDirectoryHandle, "styles.css")) &&
          (await hasFileInDirectory(autosaveDirectoryHandle, "app.js"));
        // Standalone distribution: the folder containing the single HTML file is also a tool folder.
        if (!looksLikeToolFolder) {
          try {
            for await (const [
              entryName,
              entryHandle,
            ] of autosaveDirectoryHandle.entries()) {
              if (
                entryHandle.kind === "file" &&
                entryName.toLowerCase().endsWith(".html")
              ) {
                looksLikeToolFolder = true;
                break;
              }
            }
          } catch (_) {}
        }
        // Keep project saves in save/ when the selected folder contains the tool HTML.
        // If the user selects any other folder, write the project JSON directly there.
        if (looksLikeToolFolder)
          return await autosaveDirectoryHandle.getDirectoryHandle("save", {
            create: true,
          });
        return autosaveDirectoryHandle;
      }
      function rowsWithoutScreenshotImages(sourceRows = rows) {
        return (Array.isArray(sourceRows) ? sourceRows : []).map((row) => {
          if (!row || typeof row !== "object") return row;
          return {
            ...row,
            screenshots: Array.isArray(row.screenshots)
              ? row.screenshots.map((screenshot) => {
                  if (!screenshot || typeof screenshot !== "object")
                    return screenshot;
                  const { _previewDataUrl, ...metadata } = screenshot;
                  return metadata;
                })
              : [],
          };
        });
      }
      function workspaceSnapshot({
        backup = false,
        persistedRows = rowsWithoutScreenshotImages(),
      } = {}) {
        const snapshot = {
          tolgee,
          originalTolgeeJson,
          rows: persistedRows,
          currentView,
          page,
          pageByView: { ...pageByView, [currentView]: page },
          pageSize: $("pageSize").value,
          languageConfig,
          workflowMode: doubleCheckMode ? "double_check" : "review",
          cloud_sync: cloudWorkspaceId
            ? {
                workspace_id: cloudWorkspaceId,
                workspace_key: cloudWorkspaceKey,
                owner_user_id: cloudWorkspaceOwnerId,
                sync_version: cloudWorkspaceVersion,
              }
            : null,
          screenshot_images_included: false,
          screenshot_restore_note:
            "Tolgee screenshot URLs are preserved and load automatically when available.",
        };
        if (backup) {
          snapshot.backup_schema_version = 1;
          snapshot.backed_up_at = new Date().toISOString();
        } else snapshot.savedAt = new Date().toISOString();
        return snapshot;
      }
      function currentCloudWorkspaceKey() {
        if (!tolgee?.project?.id) return null;
        const base = languageConfig.baseTag || languageConfig.baseCode || "base";
        const target = languageConfig.targetTag || languageConfig.targetCode || "target";
        const mode = doubleCheckMode ? "double_check" : "review";
        return `${tolgee.project.id}:${base}:${target}:${mode}`;
      }
      function resetCloudSession() {
        cloudSession++;
        cloudManifest = null;
        clearTimeout(cloudSyncTimer);
        cloudSyncTimer = null;
        pendingCloudSnapshot = null;
        cloudChangeRevision = 0;
        cloudSyncedRevision = 0;
        $("projectPart").value = "";
        $("tagFilter").value = "";
        $("confidence").value = "any";
        $("q").value = "";
      }
      function cloudTransferProgress(uploading, element = null) {
        const zh = languageConfig.toolLanguage === "zh";
        const verb = uploading ? (zh ? "正在上传" : "Uploading") : (zh ? "正在加载" : "Loading");
        return (done, total) => {
          const message = `${verb} ${Math.floor(done * 100 / total)}%`;
          if (element) element.textContent = message;
          else setCloudStatus(message, "syncing");
        };
      }
      async function readCloudWorkspace(id, { skipVersion, requireReady, progress } = {}) {
        // A concurrent save can retire pieces between two reads. Restart once
        // from a new manifest, never combine two versions of a project.
        for (let attempt = 0; ; attempt++) {
          const result = await cloudClient.from("review_workspaces")
            .select("id,user_id,workspace_key,project_name,workflow_mode,workspace_data,sync_version,updated_at,ready_for_export,total_entries")
            .eq("id", id).single();
          if (result.error) throw result.error;
          const record = result.data;
          if (requireReady && record.ready_for_export !== true && record.total_entries !== 0)
            throw Error("This project is not ready for final package generation.");
          const manifest = workspaceParts.isManifest(record.workspace_data) ? record.workspace_data : null;
          if (skipVersion != null && String(skipVersion) === String(record.sync_version))
            return { record, manifest };
          try {
            const snapshot = await workspaceParts.read(cloudClient, record, progress);
            if (!snapshot?.tolgee || !Array.isArray(snapshot.rows))
              throw Error("This cloud project does not contain a valid review backup.");
            // A zero denominator may not set ready_for_export. Verify that
            // there really are imported entries and every one is excluded.
            if (requireReady && record.total_entries === 0) {
              const imported = workspaceRowsWithTags(snapshot).filter((row) => !isDeletedAfterUpdate(row));
              if (!imported.length || !imported.every(isPendingDeletion))
                throw Error("Reopen this project to check its review totals before exporting.");
            }
            return { record, manifest, snapshot };
          } catch (error) {
            if (!manifest || attempt > 0) throw error;
          }
        }
      }
      function rememberCurrentCloudLink() {
        if (!cloudWorkspaceId) return;
        restoredCloudLink = {
          workspace_id: cloudWorkspaceId,
          workspace_key: cloudWorkspaceKey,
          owner_user_id: cloudWorkspaceOwnerId,
          sync_version: cloudWorkspaceVersion,
        };
      }
      function workspaceProgressSummaryForRows(sourceRows, isDoubleCheck = false) {
        // Dashboard progress belongs to the project, independent of which
        // reviewer saved last and what part or role filter they were using.
        const normalizedRows = (Array.isArray(sourceRows) ? sourceRows : [])
          .map(normalizePersistedRow)
          .filter(isReviewableRow);
        const total = normalizedRows.length;
        const unable = normalizedRows.filter(
          (row) => row?.unable_to_translate === true,
        ).length;
        if (isDoubleCheck) {
          const completed = normalizedRows.filter(
            (row) => row.doubleChecked && !hasAttentionState(row),
          ).length;
          const pending = Math.max(0, total - completed - unable);
          return {
            total_entries: total,
            completed_entries: completed,
            pending_entries: pending,
            unable_to_translate_entries: unable,
            unchecked_unchanged_entries: 0,
          };
        }
        const unchecked = normalizedRows.filter(isUncheckedUnchangedProposal).length;
        const completed = normalizedRows.filter(
          (row) => !hasAttentionState(row) && hasReviewDecision(row),
        ).length;
        const pending = Math.max(0, total - completed - unchecked - unable);
        return {
          total_entries: total,
          completed_entries: completed,
          pending_entries: pending,
          unable_to_translate_entries: unable,
          unchecked_unchanged_entries: unchecked,
        };
      }
      async function refreshExcludedKeyProgress(record, snapshot) {
        // Pre-update projects can be complete without any further decisions.
        // Repair only their saved counters once, without staging or replacing
        // the workspace. Use the returned version for subsequent edits.
        if (record.total_entries == null || record.sync_version == null) return;
        const source = workspaceRowsWithTags(snapshot);
        if (!source.some(isPendingDeletion) ||
            Number(record.total_entries) === source.filter(isReviewableRow).length) return;
        const progress = workspaceProgressSummaryForRows(source, record.workflow_mode === "double_check");
        const { data, error } = await cloudClient.from("review_workspaces")
          .update(progress)
          .eq("id", record.id)
          .eq("sync_version", record.sync_version)
          .select("sync_version,updated_at")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw Error("This project changed while opening. Reopen it to load the latest progress.");
        Object.assign(record, progress, data);
      }
      function setCloudStatus(message, kind = "") {
        $("retryCloudSave").hidden = kind !== "error" || !cloudWorkspaceNeedsSync();
        $("retryCloudSave").textContent = languageConfig.toolLanguage === "zh" ? "重试保存" : "Retry save";
        [$("cloudSyncStatus"), $("setupCloudStatus")].forEach((element) => {
          if (!element) return;
          element.textContent = message;
          element.title = message;
          element.className =
            "cloud-status" +
            (element.id === "cloudSyncStatus" ? " top-cloud-status" : "") +
            (kind ? ` ${kind}` : "");
        });
      }
      function updateCloudControls() {
        const signedIn = !!cloudUser;
        const admin = signedIn && cloudRole === "admin";
        [$("setupCloudAccount"), $("cloudAccountTop")].forEach((button) => {
          if (!button) return;
          button.textContent = signedIn
            ? cloudProfile?.display_name || cloudUser.email || "Account"
            : "Sign in";
        });
        [$("setupCloudProjects"), $("cloudProjectsTop")].forEach((button) => {
          if (button) button.hidden = !signedIn || admin;
        });
        [$("setupAdminDashboard"), $("cloudAdminTop")].forEach((button) => {
          if (button) button.hidden = !admin;
        });
        $("cloudSignedOutView").hidden = signedIn;
        $("cloudSignedInView").hidden = !signedIn;
        $("cloudLogin").hidden = signedIn;
        $("cloudLogout").hidden = !signedIn;
        if (signedIn) {
          $("cloudAccountEmail").textContent = cloudUser.email || "—";
          $("cloudAccountRole").textContent =
            cloudRole === "admin" ? tr("adminRole") : tr("reviewerRole");
        }
        if (!cloudClient) setCloudStatus("Cloud unavailable", "error");
        else if (!signedIn) setCloudStatus("Cloud offline");
        else if (!tolgee) setCloudStatus("Signed in", "ok");
        updateDashboardHomeControls();
      }
      async function loadCloudIdentity(user) {
        const previousUserId = cloudUser?.id || null;
        cloudUser = user || null;
        if (previousUserId !== (cloudUser?.id || null)) {
          resetCloudSession();
          teamReviewerFilterInitialized = false;
          $("cloudShowPushed").checked = false;
          $("cloudAdminShowPushed").checked = false;
        }
        cloudProfile = null;
        cloudRole = "reviewer";
        if (!cloudUser || !cloudClient) {
          cloudWorkspaceId = null;
          cloudWorkspaceKey = null;
          cloudWorkspaceVersion = null;
          cloudWorkspaceOwnerId = null;
          cloudBlockedWorkspaceKey = null;
          cloudChangeRevision = 0;
          cloudSyncedRevision = 0;
          updateCloudControls();
          return;
        }
        const [profileResult, roleResult] = await Promise.all([
          cloudClient
            .from("profiles")
            .select("id,email,display_name")
            .eq("id", cloudUser.id)
            .maybeSingle(),
          cloudClient
            .from("user_roles")
            .select("role")
            .eq("user_id", cloudUser.id)
            .maybeSingle(),
        ]);
        if (profileResult.error) logClientError("Cloud profile lookup failed", profileResult.error);
        if (roleResult.error) logClientError("Cloud role lookup failed", roleResult.error);
        cloudProfile = profileResult.data || null;
        cloudRole = roleResult.data?.role === "admin" ? "admin" : "reviewer";
        applyToolLanguage();
        if (tolgee) render();
        let restoredMembership = false;
        if (
          restoredCloudLink?.workspace_id &&
          restoredCloudLink.owner_user_id !== cloudUser.id &&
          cloudRole !== "admin"
        ) {
          const membership = await cloudClient
            .from("review_workspace_members")
            .select("workspace_id")
            .eq("workspace_id", restoredCloudLink.workspace_id)
            .eq("user_id", cloudUser.id)
            .maybeSingle();
          restoredMembership = !!membership.data;
        }
        if (
          restoredCloudLink?.workspace_id &&
          (restoredCloudLink.owner_user_id === cloudUser.id ||
            cloudRole === "admin" ||
            restoredMembership)
        ) {
          cloudWorkspaceId = restoredCloudLink.workspace_id;
          cloudWorkspaceKey = restoredCloudLink.workspace_key || currentCloudWorkspaceKey();
          cloudWorkspaceVersion = restoredCloudLink.sync_version ?? null;
          cloudWorkspaceOwnerId = restoredCloudLink.owner_user_id || cloudUser.id;
          try {
            const { record: current, manifest, snapshot } = await readCloudWorkspace(
              restoredCloudLink.workspace_id,
              { skipVersion: cloudWorkspaceVersion, progress: cloudTransferProgress(false) },
            );
            if (snapshot) {
              cloudHydrating = true;
              try {
                configureDoubleCheckMode(false);
                importBackup(snapshot);
                if (current.workflow_mode === "double_check")
                  configureDoubleCheckMode(true);
                cloudWorkspaceId = current.id;
                cloudWorkspaceKey =
                  current.workspace_key || currentCloudWorkspaceKey();
                cloudWorkspaceVersion = current.sync_version;
                cloudWorkspaceOwnerId = current.user_id;
                cloudBlockedWorkspaceKey = null;
                finishSetup(true);
                render();
                await persist();
                notify(
                  "The newest cloud copy was restored before editing could continue.",
                  6000,
                );
              } finally {
                cloudHydrating = false;
              }
            } else {
              cloudWorkspaceId = current.id;
              cloudWorkspaceKey = current.workspace_key || cloudWorkspaceKey;
              cloudWorkspaceVersion = current.sync_version;
              cloudWorkspaceOwnerId = current.user_id;
            }
            cloudManifest = manifest;
            rememberCurrentCloudLink();
          } catch (error) {
            logClientError("Cloud workspace version refresh failed", error);
            cloudBlockedWorkspaceKey = currentCloudWorkspaceKey();
            updateCloudControls();
            setCloudStatus("Reopen project to sync", "conflict");
            return;
          }
        }
        updateCloudControls();
        if (tolgee && !cloudWorkspaceId && !cloudDashboardIsHome)
          queueCloudSync(workspaceSnapshot({ backup: true }));
        else if (tolgee && cloudWorkspaceId)
          setCloudStatus("Cloud synchronized", "ok");
      }
      async function initializeCloud() {
        if (!cloudClient) {
          updateCloudControls();
          return;
        }
        try {
          const { data, error } = await cloudClient.auth.getSession();
          if (error) throw error;
          await loadCloudIdentity(data.session?.user || null);
          cloudClient.auth.onAuthStateChange((event, session) => {
            setTimeout(() => {
              if (
                session?.user?.id &&
                session.user.id === cloudUser?.id &&
                (event === "TOKEN_REFRESHED" ||
                  event === "INITIAL_SESSION" ||
                  event === "SIGNED_IN")
              ) {
                cloudUser = session.user;
                updateCloudControls();
                return;
              }
              loadCloudIdentity(session?.user || null).catch((error) => {
                logClientError("Cloud account refresh failed", error);
                setCloudStatus("Cloud account error", "error");
              });
            }, 0);
          });
        } catch (error) {
          logClientError("Cloud initialization failed", error);
          setCloudStatus("Cloud connection failed", "error");
        }
      }
      function queueCloudSync(snapshot = null) {
        if (!cloudClient || !cloudUser || !tolgee || cloudHydrating) return;
        if (cloudBlockedWorkspaceKey === currentCloudWorkspaceKey()) {
          setCloudStatus("Cloud conflict · reopen from the dashboard", "conflict");
          return;
        }
        const revision = ++cloudChangeRevision;
        pendingCloudSnapshot = {
          snapshot: snapshot || workspaceSnapshot({ backup: true }),
          revision,
          session: cloudSession,
        };
        clearTimeout(cloudSyncTimer);
        setCloudStatus("Cloud sync pending", "syncing");
        cloudSyncTimer = setTimeout(() => {
          cloudSyncTimer = null;
          const next = pendingCloudSnapshot;
          pendingCloudSnapshot = null;
          if (next) enqueueCloudSave(next);
        }, 700);
      }
      function enqueueCloudSave({ snapshot, revision, session }) {
        const save = cloudSyncQueue.then(() => {
          if (session !== cloudSession || revision <= cloudSyncedRevision) return;
          return syncWorkspaceToCloud(snapshot, revision, session);
        });
        cloudSyncQueue = save.catch((error) => {
          if (session !== cloudSession) return;
          logClientError("Cloud autosave failed", error);
          setCloudStatus("Cloud sync failed", "error");
          notify(languageConfig.toolLanguage === "zh"
            ? `云端保存失败。请重试或下载备份。 ${error.message || ""}`
            : `Cloud save failed. Retry save or download a backup. ${error.message || ""}`, 10000);
        });
        return save;
      }
      function cloudWorkspaceNeedsSync() {
        return Boolean(
          tolgee &&
            cloudUser &&
            (!cloudWorkspaceId ||
              pendingCloudSnapshot ||
              cloudChangeRevision > cloudSyncedRevision),
        );
      }
      function markCloudRevisionSynced(revision) {
        if (Number.isFinite(revision))
          cloudSyncedRevision = Math.max(cloudSyncedRevision, revision);
        if (cloudWorkspaceNeedsSync())
          setCloudStatus("Cloud sync pending", "syncing");
        else setCloudStatus(`Synced ${new Date().toLocaleTimeString()}`, "ok");
      }
      async function syncWorkspaceToCloud(snapshot, revision, session) {
        if (!cloudClient || !cloudUser || !snapshot?.tolgee) return;
        const nextKey = currentCloudWorkspaceKey();
        if (!nextKey || cloudBlockedWorkspaceKey === nextKey) return;
        if (cloudWorkspaceKey && cloudWorkspaceKey !== nextKey) {
          cloudWorkspaceId = null;
          cloudManifest = null;
          cloudWorkspaceVersion = null;
          cloudWorkspaceOwnerId = null;
          cloudBlockedWorkspaceKey = null;
        }
        cloudWorkspaceKey = nextKey;
        setCloudStatus("Syncing…", "syncing");
        const progress = workspaceProgressSummaryForRows(
          snapshot.rows, snapshot.workflowMode === "double_check",
        );
        const project = snapshot.tolgee.project || {};
        const record = {
          workspace_key: nextKey,
          project_id: String(project.id ?? ""),
          project_name: project.name || `Project ${project.id ?? ""}`,
          base_language_tag: snapshot.languageConfig.baseTag || snapshot.languageConfig.baseCode,
          target_language_tag: snapshot.languageConfig.targetTag || snapshot.languageConfig.targetCode,
          workflow_mode: snapshot.workflowMode,
          ...progress,
          last_device_id: cloudDeviceId,
          client_updated_at: new Date().toISOString(),
        };
        if (!cloudWorkspaceId) {
          const summaries = await cloudClient.rpc("list_team_workspace_summaries");
          if (session !== cloudSession) return;
          if (summaries.error) throw summaries.error;
          const identityMatches = (summaries.data || []).filter(
            (item) =>
              String(item.project_id) === String(record.project_id) &&
              String(item.project_name || "").toLocaleLowerCase() ===
                String(record.project_name || "").toLocaleLowerCase() &&
              String(item.target_language_tag || "") ===
                String(record.target_language_tag || ""),
          );
          if (identityMatches.length > 1)
            throw Error(
              "Multiple cloud projects have the same project ID, name, and target language. Ask the admin to resolve the duplicates before replacing anything.",
            );
          const existing = identityMatches[0] || null;
          if (existing) {
            if (!existing.can_edit && cloudRole !== "admin") {
              cloudBlockedWorkspaceKey = nextKey;
              setCloudStatus("Project assigned to another reviewer", "conflict");
              notify(
                "This project already exists in the team workspace, but you are not an assigned reviewer. Contact the admin to be assigned before continuing it.",
                11000,
              );
              return;
            }
            const replace = confirm(
              `A cloud project already exists with the same project ID (${record.project_id}), name (${record.project_name}), and target language (${record.target_language_tag}).\n\nReplace its cloud workspace with the JSON you just opened? This cannot be undone from the app.\n\nChoose Cancel to keep the existing cloud project unchanged.`,
            );
            if (!replace) {
              cloudBlockedWorkspaceKey = nextKey;
              setCloudStatus("Cloud replacement cancelled", "conflict");
              return;
            }
            cloudWorkspaceId = existing.id;
            cloudWorkspaceVersion = existing.sync_version;
            cloudWorkspaceOwnerId = existing.user_id;
            cloudWorkspaceKey = existing.workspace_key || nextKey;
          }
        }
        const progressLabel = cloudTransferProgress(true);
        record.workspace_data = await workspaceParts.stage(
          cloudClient, snapshot, cloudManifest,
          (done, total) => { if (session === cloudSession) progressLabel(done, total); },
        );
        if (session !== cloudSession || nextKey !== currentCloudWorkspaceKey()) return;
        const table = cloudClient.from("review_workspaces");
        let request;
        if (cloudWorkspaceId) {
          if (cloudWorkspaceVersion == null)
            throw Error("Reopen this project to retrieve its current cloud version.");
          request = table.update(record)
            .eq("id", cloudWorkspaceId)
            .eq("sync_version", cloudWorkspaceVersion);
        } else {
          request = table.insert({ ...record, user_id: cloudUser.id });
        }
        const result = await request.select("id,user_id,sync_version,updated_at").maybeSingle();
        if (session !== cloudSession) return;
        if (result.error) throw result.error;
        if (!result.data) {
          // A device ID is shared by browser tabs. It cannot prove that the
          // newer save belongs to this tab or that its parts can be reused.
          cloudBlockedWorkspaceKey = nextKey;
          setCloudStatus("Cloud conflict", "conflict");
          notify(
            "Cloud sync stopped because the saved cloud version is newer than this page. Download a backup of your changes and reopen the project from the dashboard.",
            10000,
          );
          return;
        }
        cloudManifest = workspaceParts.isManifest(record.workspace_data) ? record.workspace_data : null;
        cloudWorkspaceId = result.data.id;
        cloudWorkspaceVersion = result.data.sync_version;
        cloudWorkspaceOwnerId = result.data.user_id;
        cloudWorkspaceKey = nextKey;
        cloudBlockedWorkspaceKey = null;
        rememberCurrentCloudLink();
        markCloudRevisionSynced(revision);
      }
      async function persist() {
        const session = cloudSession;
        const syncToCloud = !cloudHydrating;
        const persistedRows = rowsWithoutScreenshotImages();
        const payload = workspaceSnapshot({ persistedRows });
        const backupPayload = tolgee
          ? workspaceSnapshot({ backup: true, persistedRows })
          : null;
        const saveResult = {
          browserSaved: false,
          fileSaved: false,
          fileError: "",
        };
        persistQueue = persistQueue.then(async () => {
          let browserSaved = false;
          try {
            if (db) {
              await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE, "readwrite");
                tx.objectStore(STORE).put(payload, "active");
                tx.oncomplete = resolve;
                tx.onerror = () =>
                  reject(tx.error || Error("IndexedDB save failed"));
              });
              browserSaved = true;
            } else {
              localStorage.setItem(STORE_KEY, JSON.stringify(payload));
              browserSaved = true;
            }
          } catch (e) {
            try {
              localStorage.setItem(STORE_KEY, JSON.stringify(payload));
              browserSaved = true;
            } catch (_) {}
          }
          saveResult.browserSaved = browserSaved;
          if (
            window.UTranslateNative?.isNative === true &&
            typeof window.UTranslateNative.autosaveJson === "function" &&
            tolgee
          ) {
            try {
              await window.UTranslateNative.autosaveJson(
                autosaveFilename(),
                JSON.stringify(backupPayload, null, 2),
              );
              saveResult.fileSaved = true;
              lastSavedAt = new Date();
              setAutosaveStatus(
                `Saved automatically on this device at ${lastSavedAt.toLocaleTimeString()}`,
                "ok",
              );
            } catch (e) {
              logClientError("Native autosave failed", e);
              saveResult.fileError = e.message || "device storage error";
              setAutosaveStatus(
                `Device autosave failed: ${saveResult.fileError}. App-local recovery may still be available; download a backup.`,
                "error",
              );
            }
          } else if (autosaveFileHandle && tolgee) {
            try {
              let permission = await autosaveFileHandle.queryPermission({
                mode: "readwrite",
              });
              if (permission !== "granted")
                permission = await autosaveFileHandle.requestPermission({
                  mode: "readwrite",
                });
              if (permission !== "granted")
                throw Error(
                  "Write permission for the selected backup file is not available",
                );
              const writable = await autosaveFileHandle.createWritable();
              await writable.write(
                JSON.stringify(backupPayload, null, 2),
              );
              await writable.close();
              const savedFile = await autosaveFileHandle.getFile();
              if (!savedFile.size)
                throw Error("The selected backup file is empty after writing");
              saveResult.fileSaved = true;
              lastSavedAt = new Date();
              setAutosaveStatus(
                `Saved directly to ${autosaveFileHandle.name} at ${lastSavedAt.toLocaleTimeString()}`,
                "ok",
              );
            } catch (e) {
              logClientError("Backup-file autosave failed", e);
              saveResult.fileError =
                e.message || "permission or disk error";
              setAutosaveStatus(
                "Backup-file autosave failed: " +
                  saveResult.fileError +
                  ". Browser autosave may still be available; download a backup.",
                "error",
              );
            }
          } else if (autosaveDirectoryHandle && tolgee) {
            try {
              let permission = await autosaveDirectoryHandle.queryPermission({
                mode: "readwrite",
              });
              if (permission !== "granted")
                permission = await autosaveDirectoryHandle.requestPermission({
                  mode: "readwrite",
                });
              if (permission !== "granted")
                throw Error("Folder write permission is not available");
              const saveDirectory = await getAutosaveTargetDirectory();
              const filename = autosaveFilename();
              const fileHandle = await saveDirectory.getFileHandle(filename, {
                create: true,
              });
              const writable = await fileHandle.createWritable();
              await writable.write(
                JSON.stringify(backupPayload, null, 2),
              );
              await writable.close();
              const savedFile = await fileHandle.getFile();
              if (!savedFile.size)
                throw Error("The selected folder produced an empty backup file");
              saveResult.fileSaved = true;
              lastSavedAt = new Date();
              setAutosaveStatus(
                `Saved to save/${filename} at ${lastSavedAt.toLocaleTimeString()}`,
                "ok",
              );
            } catch (e) {
              logClientError("Folder autosave failed", e);
              saveResult.fileError =
                e.message || "permission or disk error";
              setAutosaveStatus(
                "File autosave failed: " +
                  saveResult.fileError +
                  ". Browser autosave may still be available; download a backup.",
                "error",
              );
            }
          }
          if (backupPayload && syncToCloud && session === cloudSession)
            queueCloudSync(backupPayload);
          if (!browserSaved && !autosaveDirectoryHandle && !autosaveFileHandle)
            notify("Auto-save failed. Download a progress backup now.");
        });
        await persistQueue;
        return saveResult;
      }
      function setAutosaveStatus(message, kind = "") {
        const el = $("autosaveFileStatus");
        lastAutosaveStatusMessage = message;
        if (el) {
          el.title = message;
          el.setAttribute("aria-label", message);
          el.textContent =
            kind === "error"
              ? "Saving issue"
              : kind === "ok"
                ? "Saved locally"
                : "Local saving";
          el.className =
            "autosave-status top-autosave" + (kind ? " " + kind : "");
        }
        if (kind === "error" && message !== lastAutosaveErrorNotified) {
          lastAutosaveErrorNotified = message;
          notify(
            `Saving issue: ${message} Click “Saving issue” to show this reason again.`,
            8000,
          );
        } else if (kind !== "error") {
          lastAutosaveErrorNotified = "";
        }
      }
      function showAutosaveStatusDetails() {
        const el = $("autosaveFileStatus");
        const message =
          lastAutosaveStatusMessage ||
          el?.title ||
          "Local saving status is not available yet.";
        notify(
          `${el?.classList.contains("error") ? "Saving issue: " : "Saving status: "}${message}`,
          8000,
        );
      }
      $("autosaveFileStatus").addEventListener(
        "click",
        showAutosaveStatusDetails,
      );
      $("autosaveFileStatus").addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          showAutosaveStatusDetails();
        }
      });
      async function chooseAutosaveFile(fromSetup = false) {
        if (!window.showDirectoryPicker) {
          if (fromSetup) {
            $("setupContinueBrowser").hidden = true;
            $("setupFolderStatus").textContent =
              languageConfig.toolLanguage === "zh"
                ? "此浏览器不支持选择保存文件夹。请使用支持文件夹访问的 Chrome 或 Edge；新项目无法在未选择保存位置时继续。"
                : "This browser cannot select a saving folder. Use Chrome or Edge with folder-access support; a new project cannot continue until a saving location is selected.";
            $("setupFolderStatus").className = "setup-status error";
          } else
            notify(
              "File autosave requires Chrome or Edge with folder access support. Browser autosave and manual backups remain available.",
            );
          return false;
        }
        try {
          const handle = await window.showDirectoryPicker({
            mode: "readwrite",
          });
          // Let any already-queued save finish before changing the destination.
          // This prevents an older queued operation from racing the location switch.
          await persistQueue;
          autosaveDirectoryHandle = handle;
          autosaveFileHandle = null;
          await storeDirectoryHandle(autosaveDirectoryHandle);
          await clearStoredHandle("autosaveFileHandle");
          let looksLikeToolFolder =
            (await hasFileInDirectory(handle, "index.html")) &&
            (await hasFileInDirectory(handle, "styles.css")) &&
            (await hasFileInDirectory(handle, "app.js"));
          if (!looksLikeToolFolder) {
            try {
              for await (const [entryName, entryHandle] of handle.entries()) {
                if (
                  entryHandle.kind === "file" &&
                  entryName.toLowerCase().endsWith(".html")
                ) {
                  looksLikeToolFolder = true;
                  break;
                }
              }
            } catch (_) {}
          }
          const destination = looksLikeToolFolder
            ? "save/ subfolder"
            : "selected folder";
          let saveResult = null;
          if (tolgee) saveResult = await persist();
          else
            setAutosaveStatus(
              "Saving location selected: " +
                (handle.name || "folder") +
                " — project JSON will be written to the " +
                destination,
              "ok",
            );
          if (tolgee && !saveResult?.fileSaved) {
            const reason =
              saveResult?.fileError ||
              "The backup file could not be verified after writing";
            $("setupFolderStatus").textContent =
              "Saving folder selected, but the first backup could not be verified: " +
              reason;
            $("setupFolderStatus").className = "setup-status error";
            notify(
              "Saving location was not confirmed: " +
                reason +
                ". Grant folder access again or choose another folder.",
              9000,
            );
            return false;
          }
          $("setupFolderStatus").textContent =
            "Saving folder selected: " +
            (handle.name || "folder") +
            ". Project JSON will be written to the " +
            destination +
            ".";
          $("setupFolderStatus").className = "setup-status ok";
          if (fromSetup) finishSetup();
          notify(
            languageConfig.toolLanguage === "zh"
              ? "已更改保存位置，后续项目进度将保存到所选位置。"
              : "Saving location changed. Future project progress will be saved to the selected location.",
          );
          return true;
        } catch (e) {
          if (e.name !== "AbortError") {
            logClientError("Saving-location selection failed", e);
            notify(
              (languageConfig.toolLanguage === "zh"
                ? "无法选择保存位置："
                : "Could not choose saving location: ") + e.message,
            );
          }
          return false;
        }
      }
      async function restoreAutosave() {
        try {
          if (db) {
            let value = await new Promise((resolve) => {
              let req = db
                .transaction(STORE, "readonly")
                .objectStore(STORE)
                .get("active");
              req.onsuccess = () => resolve(req.result || null);
              req.onerror = () => resolve(null);
            });
            if (value) return value;
          }
          let s = localStorage.getItem(STORE_KEY);
          return s ? JSON.parse(s) : null;
        } catch (e) {
          return null;
        }
      }
      /* Review decisions and final-value resolution. */
      function statusOf(r) {
        if (["accepted", "rejected", "edited"].includes(r.decision)) return r.decision;
        // Missing proposals also need a decision before the project can be exported.
        return isUnchangedProposal(r) ? "unchanged" : "pending";
      }
      function finalEnglish(r) {
        const s = statusOf(r);
        if (s === "accepted")
          return r.finalEnglish ?? r.proposal ?? r.english;
        if (s === "edited") return r.finalEnglish ?? r.proposal ?? r.english;
        if (s === "rejected") return r.finalEnglish ?? r.english;
        return r.english;
      }
      function hasProposal(r) {
        return typeof r.proposal === "string" && r.proposal.trim() !== "";
      }
      function differs(r) {
        return hasProposal(r) && r.proposal !== r.english;
      }
      function hasAttentionState(r) {
        return (
          r?.unable_to_translate === true ||
          r?.clarification_needed === true
        );
      }
      function isDeletedAfterUpdate(r) {
        return r?._deletedAfterUpdate === true;
      }
      function isPendingReview(r) {
        return !hasAttentionState(r) && statusOf(r) === "pending";
      }
      function scoreBand(r) {
        if (!Number.isFinite(r.confidence)) return "none";
        return r.confidence < 70
          ? "low"
          : r.confidence < 90
            ? "medium"
            : "high";
      }
      function parseTolgee(data) {
        if (
          !data ||
          typeof data !== "object" ||
          !Array.isArray(data.translations)
        )
          throw Error(
            "This file does not match the Tolgee import structure: expected a top-level translations array.",
          );
        if (!data.project || !Array.isArray(data.translations))
          throw Error("Missing project metadata or translations array.");
        if (
          data.project.id === undefined ||
          data.project.id === null ||
          String(data.project.id).trim() === ""
        )
          throw Error("The imported Tolgee JSON is missing project.id.");
        if (
          typeof data.project.branch !== "string" ||
          !data.project.branch.trim()
        )
          throw Error(
            "The imported Tolgee JSON is missing the exact review branch. The tool will not guess or default to main.",
          );
        // A bare key is not globally unique in Tolgee when namespaces are used.
        // Some legacy datasets also contain multiple key IDs for the same
        // namespace+key pair, so key_id remains the final authority.
        const seenObjectIds = new Set();
        const seenKeyIds = new Set();
        const namespaceKeyCounts = new Map();
        for (const x of data.translations) {
          if (!x || typeof x !== "object" || typeof x.key !== "string" || !x.key)
            continue;
          const pair = namespaceKeyIdentity(x.namespace, x.key);
          namespaceKeyCounts.set(pair, (namespaceKeyCounts.get(pair) || 0) + 1);
        }
        if (!Array.isArray(data.namespaces))
          data.namespaces = [
            ...new Set(
              data.translations
                .map((x) => x?.namespace)
                .filter((namespace) => namespace != null && namespace !== ""),
            ),
          ];
        const parsed = data.translations.map((x, i) => {
          if (!x || typeof x !== "object")
            throw Error("Invalid translation entry at index " + i);
          if (typeof x.key !== "string" || !x.key)
            throw Error("Translation entry " + i + " has no key.");
          const namespaceValue = x.namespace ?? null;
          const keyId = x.key_id == null ? "" : String(x.key_id).trim();
          const namespaceKey = namespaceKeyIdentity(namespaceValue, x.key);
          const suppliedObjectId =
            x.object_id == null ? "" : String(x.object_id).trim();
          const objectId =
            suppliedObjectId ||
            buildObjectId(
              namespaceValue,
              x.key,
              x.key_id,
              (namespaceKeyCounts.get(namespaceKey) || 0) > 1,
            );
          if (objectId && seenObjectIds.has(objectId))
            throw Error("Duplicate Tolgee object_id: " + objectId);
          if (keyId && seenKeyIds.has(keyId))
            throw Error("Duplicate Tolgee key_id: " + keyId);
          if (objectId) seenObjectIds.add(objectId);
          if (keyId) seenKeyIds.add(keyId);
          const base = readLanguageValue(x, languageConfig.baseCode, "base");
          const target = readLanguageValue(
            x,
            languageConfig.targetCode,
            "target",
          );
          return {
            key: x.key,
            object_id: objectId,
            key_id: x.key_id ?? null,
            namespace: namespaceValue,
            tags: normalizeKeyTags(x.tags ?? x.keyTags),
            chinese: base,
            english: target,
            _originalEnglish: target,
            translation_state: x.translation_state ?? "",
            translation_state_raw: x.translation_state_raw ?? "",
            _originalTranslationState: x.translation_state ?? "",
            _originalTranslationStateRaw: x.translation_state_raw ?? "",
            _originalIsPlural:
              typeof x.is_plural === "boolean"
                ? x.is_plural
                : typeof x.isPlural === "boolean"
                  ? x.isPlural
                  : null,
            _originalPluralArgName:
              typeof x.plural_arg_name === "string"
                ? x.plural_arg_name
                : typeof x.pluralArgName === "string"
                  ? x.pluralArgName
                  : null,
            pluralModeRequest: null,
            context_description: x.context_description ?? "",
            screenshots: Array.isArray(x.screenshots)
              ? x.screenshots.map((sc) => ({ ...sc, _previewDataUrl: null }))
              : [],
            proposal: "",
            reason: "",
            issue_category: "",
            clarification_needed: false,
            unable_to_translate: false,
            confidence: null,
            decision: "unchanged",
            decisionAt: null,
            finalEnglish: undefined,
            doubleChecked: false,
            originalIndex: i,
            placeholderMismatch: false,
            _sourceField:
              languageFieldCandidates(languageConfig.baseCode, "base").find(
                (k) => Object.prototype.hasOwnProperty.call(x, k),
              ) || null,
            _targetField:
              languageFieldCandidates(languageConfig.targetCode, "target").find(
                (k) => Object.prototype.hasOwnProperty.call(x, k),
              ) || null,
          };
        });
        if (
          parsed.length &&
          languageConfig.targetCode !== "en" &&
          parsed.every((r) => !r._targetField) &&
          data.translations.some((x) =>
            Object.prototype.hasOwnProperty.call(x, "english"),
          )
        )
          throw Error(
            `The selected target language is ${languageName(languageConfig.targetCode)}, but the JSON only contains an "english" field and no matching target-language field. Import a JSON with "${LANGUAGES[languageConfig.targetCode]?.field || languageConfig.targetCode}" or "target_text" values, or select English as the target language.`,
          );
        return { data, parsed };
      }
      function normalizeProposalEntry(x) {
        if (!x || typeof x !== "object") return null;
        const targetField =
          LANGUAGES[languageConfig.targetCode]?.field ||
          languageConfig.targetCode;
        const baseField =
          LANGUAGES[languageConfig.baseCode]?.field || languageConfig.baseCode;
        const proposal =
          x.proposal ??
          x[`proposed_${targetField}`] ??
          x[`suggested_${targetField}`] ??
          x[`proposed_${languageConfig.targetCode}`] ??
          x[`suggested_${languageConfig.targetCode}`] ??
          x.proposed_english ??
          x.suggested_english ??
          x.suggestion ??
          x.proposed_translation ??
          null;
        const existingTarget =
          x.existing_target ??
          x[`existing_${targetField}`] ??
          x[`existing_${languageConfig.targetCode}`] ??
          x.target_text ??
          x[targetField] ??
          x[languageConfig.targetCode] ??
          x.existing_english ??
          (languageConfig.targetCode === "en" ? x.english : null) ??
          null;
        return {
          key: x.key ?? x.tolgee_key ?? x.name ?? null,
          object_id: x.object_id ?? null,
          key_id: x.key_id ?? null,
          namespace: x.namespace ?? null,
          _namespaceProvided: Object.prototype.hasOwnProperty.call(
            x,
            "namespace",
          ),
          proposal,
          reason: x.reason ?? x.explanation ?? x.rationale ?? "",
          issue_category: x.issue_category ?? x.category ?? "",
          clarification_needed: !!(
            x.clarification_needed ??
            x.needs_clarification ??
            false
          ),
          unable_to_translate:
            !!(
              x.unable_to_translate ??
              x.cannot_translate ??
              x.untranslatable ??
              x.translation_impossible ??
              x.needs_human_translation ??
              false
            ) ||
            /unable to translate|cannot translate|could not translate|untranslatable|not understood|cannot understand|could not understand/i.test(
              String(x.issue_category ?? x.category ?? ""),
            ),
          confidence:
            Number.isFinite(Number(x.confidence)) && x.confidence !== ""
              ? Math.max(0, Math.min(100, Number(x.confidence)))
              : null,
          source_chinese:
            x.source_text ??
            x.base_text ??
            x[`source_${languageConfig.baseCode}`] ??
            x[baseField] ??
            x.chinese ??
            x.source_chinese ??
            null,
          existing_english: existingTarget,
        };
      }
      function parseProposals(data) {
        let arr = Array.isArray(data)
          ? data
          : Array.isArray(data?.translations)
            ? data.translations
            : Array.isArray(data?.proposals)
              ? data.proposals
              : null;
        if (!arr)
          throw Error(
            "Proposal JSON must be an array or contain a translations[] / proposals[] array.",
          );
        return arr
          .map(normalizeProposalEntry)
          .filter(
            (x) =>
              x &&
              (x.object_id !== null || x.key_id !== null || x.key !== null) &&
              typeof x.proposal === "string",
          );
      }
      function matchProposals(proposals) {
        const byObjectId = new Map(
          rows.filter((r) => r.object_id != null && String(r.object_id).trim() !== "")
            .map((r) => [String(r.object_id), r]),
        );
        const byId = new Map(
          rows.filter((r) => r.key_id != null)
            .map((r) => [String(r.key_id), r]),
        );
        const namespaceKeyGroups = new Map();
        for (const r of rows) {
          const pair = namespaceKeyIdentity(r.namespace, r.key);
          if (!namespaceKeyGroups.has(pair)) namespaceKeyGroups.set(pair, []);
          namespaceKeyGroups.get(pair).push(r);
        }
        const keyGroups = new Map();
        for (const r of rows) {
          const k = String(r.key);
          if (!keyGroups.has(k)) keyGroups.set(k, []);
          keyGroups.get(k).push(r);
        }
        let matched = 0, unmatched = [], dupes = [];
        for (const p of proposals) {
          let r = p.object_id != null ? byObjectId.get(String(p.object_id)) : null;
          if (!r && p.key_id != null) r = byId.get(String(p.key_id));
          if (!r && p.key != null && p._namespaceProvided) {
            const candidates =
              namespaceKeyGroups.get(
                namespaceKeyIdentity(p.namespace, p.key),
              ) || [];
            if (candidates.length === 1) r = candidates[0];
            else if (candidates.length > 1) {
              unmatched.push(
                `${p.namespace ? `${p.namespace}.` : ""}${p.key} (ambiguous duplicate namespace/key pair: provide object_id or key_id)`,
              );
              continue;
            }
          }
          if (!r && p.key != null) {
            const candidates = keyGroups.get(String(p.key)) || [];
            if (candidates.length === 1) r = candidates[0];
            else if (candidates.length > 1) {
              unmatched.push(`${p.namespace ? `${p.namespace}.` : ""}${p.key} (ambiguous: provide object_id, key_id, or namespace)`);
              continue;
            }
          }
          if (!r) {
            unmatched.push(p.object_id ?? p.key_id ?? `${p.namespace ? `${p.namespace}.` : ""}${p.key}`);
            continue;
          }
          const conflictingIdentity =
            (p.object_id != null &&
              String(p.object_id) !== String(r.object_id)) ||
            (p.key_id != null && String(p.key_id) !== String(r.key_id)) ||
            (p.key != null && String(p.key) !== String(r.key)) ||
            (p._namespaceProvided &&
              String(p.namespace ?? "") !== String(r.namespace ?? ""));
          if (conflictingIdentity) {
            unmatched.push(
              `${p.object_id ?? p.key_id ?? p.key} (conflicting object_id, key_id, key, or namespace)`,
            );
            continue;
          }
          if (!isReviewableRow(r)) continue;
          if (r._proposalImported) {
            dupes.push(`${r.namespace ? `${r.namespace}.` : ""}${r.key}`);
            continue;
          }
          if (
            p.source_chinese !== null &&
            String(p.source_chinese) !== String(r.chinese)
          ) {
            r.proposalSourceMismatch = true;
          }
          if (
            p.existing_english !== null &&
            String(p.existing_english) !== String(r.english)
          ) {
            r.proposalExistingMismatch = true;
          }
          r.proposal = p.proposal;
          r.reason = String(p.reason ?? "");
          r.issue_category = String(p.issue_category ?? "");
          r.unable_to_translate = !!p.unable_to_translate;
          r.clarification_needed =
            !r.unable_to_translate && p.clarification_needed === true;
          r.confidence = p.confidence;
          r._proposalImported = true;
          r.decision = r.proposal === r.english ? "unchanged" : "pending";
          r.decisionAt = null;
          r.finalEnglish = undefined;
          checkPlaceholders(r);
          matched++;
        }
        proposalCount = matched;
        return { matched, unmatched, dupes };
      }
      function escapeRegex(s) {
        return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }
      function placeholders(s) {
        const a = String(s ?? "");
        let found = [];
        const re = /\{[^{}]+\}|%(\d+\$)?[sdif]|<\/?[A-Za-z][^>]*>|\\[nrt\\]/g;
        let m;
        while ((m = re.exec(a))) found.push(m[0]);
        return found.sort();
      }
      function sameArray(a, b) {
        return JSON.stringify(a) === JSON.stringify(b);
      }
      function checkPlaceholders(r, proposalIcu = validateIcuTranslation(r, r.proposal)) {
        const existingHasIcu = looksLikeIcuRule(r.english);
        if (existingHasIcu && !proposalIcu.isIcu) {
          r.icuProposal = true;
          r.icuProposalError = "The proposal removes the existing ICU rule.";
          r.placeholderMismatch = true;
          return true;
        }
        if (proposalIcu.isIcu) {
          r.icuProposal = true;
          r.icuProposalError = proposalIcu.valid ? "" : proposalIcu.error;
          r.placeholderMismatch = !proposalIcu.valid;
          return r.placeholderMismatch;
        }
        r.icuProposal = false;
        r.icuProposalError = "";
        let original = placeholders(r.english),
          candidate = placeholders(r.proposal);
        r.placeholderMismatch =
          hasProposal(r) && !sameArray(original, candidate);
        return r.placeholderMismatch;
      }
      function setView(v) {
        pageByView[currentView] = page;
        if (v === "chinaOnly" && currentView !== v) {
          $("q").value = "";
          $("confidence").value = "any";
        }
        currentView = v;
        page = Math.max(1, Number(pageByView[currentView]) || 1);
        render();
      }
      // Split only reviewable keys. Their original indices stay intact for export.
      function projectPartRows(reviewRows = rows.filter(isReviewableRow)) {
        const part = Number($("projectPart").value);
        if (!part || currentView === "deleted" || currentView === "chinaOnly") return reviewRows;
        return reviewRows.slice((part - 1) * REVIEW_PART_SIZE, part * REVIEW_PART_SIZE);
      }
      function refreshProjectParts(reviewRows) {
        const select = $("projectPart");
        const zh = languageConfig.toolLanguage === "zh";
        const previous = select.value;
        const size = REVIEW_PART_SIZE;
        const options = [];
        let total = 0, completed = 0;
        for (let i = 0; i < reviewRows.length; i += size) {
          const partRows = reviewRows.slice(i, i + size);
          const done = partRows.filter((r) => doubleCheckMode
            ? r.doubleChecked && !hasAttentionState(r) : hasReviewDecision(r)).length;
          completed += done;
          total += partRows.length;
          const number = i / size + 1;
          const label = zh ? `第 ${number} 部分` : `Part ${number}`;
          options.push(new Option(`${label} · ${done}/${partRows.length}${done === partRows.length ? " ✓" : ""}`, String(number)));
        }
        select.hidden = options.length < 2 || currentView === "deleted" || currentView === "chinaOnly";
        select.setAttribute("aria-label", zh ? "项目分段" : "Project part");
        select.title = zh
          ? "按原始顺序分段审核，导出时包含所有部分。"
          : "Review in source order. Final export includes all parts.";
        const label = zh ? "全部分段" : "All parts";
        select.replaceChildren(new Option(`${label} · ${completed}/${total}`, ""), ...options);
        if (options.length > 1 && options.some((option) => option.value === previous))
          select.value = previous;
      }
      function mobileDeckEnabled() {
        if (!mobileDeckMedia.matches) return false;
        return doubleCheckMode
          ? currentView === "doubleToCheck"
          : currentView === "pending" || currentView === "unchanged";
      }
      function mobileDeckFilterSignature() {
        const scopes = selectedSearchScopes().slice().sort();
        return JSON.stringify({
          mode: doubleCheckMode ? "double" : "review",
          view: currentView,
          part: $("projectPart").value,
          query: $("q")?.value || "",
          scopes,
          confidence: $("confidence")?.value || "any",
          sort: $("sort")?.value || "source",
          size: Number($("mobileDeckSize")?.value) || 10,
        });
      }
      function clearMobileDeckPresentation() {
        $("mobileDeckBar").hidden = true;
        $("list").classList.remove("mobile-deck-list");
        $("list").querySelector(".mobile-deck-stack")?.remove();
        $("list").style.removeProperty("--deck-depth");
        document.body.classList.remove("mobile-deck-mode");
      }
      function resetMobileDeck() {
        mobileDeckState = {
          signature: "",
          deckNumber: 1,
          size: Number($("mobileDeckSize")?.value) || 10,
          identities: [],
          initialSize: 0,
          complete: false,
        };
      }
      function updateMobileDeckBar(allEligibleRows) {
        const bar = $("mobileDeckBar");
        if (!mobileDeckEnabled()) {
          clearMobileDeckPresentation();
          return;
        }
        bar.hidden = false;
        $("list").classList.add("mobile-deck-list");
        document.body.classList.add("mobile-deck-mode");
        const zh = languageConfig.toolLanguage === "zh";
        const remaining = mobileDeckState.identities.length;
        const finished = Math.max(0, mobileDeckState.initialSize - remaining);
        $("mobileDeckStatus").textContent = zh
          ? `第 ${mobileDeckState.deckNumber} 组`
          : `Deck ${mobileDeckState.deckNumber}`;
        $("mobileDeckRemaining").textContent = mobileDeckState.complete
          ? zh
            ? "本组已完成"
            : "Deck complete"
          : mobileDeckState.initialSize
            ? zh
              ? `第 ${Math.min(finished + 1, mobileDeckState.initialSize)} 张，共 ${mobileDeckState.initialSize} 张 · 剩余 ${remaining} 张`
              : `Card ${Math.min(finished + 1, mobileDeckState.initialSize)} of ${mobileDeckState.initialSize} · ${remaining} remaining`
            : zh
              ? "没有待处理卡片"
              : "No cards waiting";
        const rejectLegend = bar.querySelector(".mobile-deck-legend .reject");
        const rejectAvailable = !doubleCheckMode && currentView === "pending";
        if (rejectLegend) {
          rejectLegend.classList.toggle("disabled", !rejectAvailable);
          rejectLegend.textContent = rejectAvailable
            ? zh
              ? "← 拒绝"
              : "← Reject"
            : zh
              ? "← 此处不适用"
              : "← Not used here";
        }
        $("mobileSkipButton").textContent = zh ? "暂时跳过" : "Skip for now";
        $("mobileUnableButton").textContent = zh ? "无法翻译" : "Unable";
        const next = $("mobileNextDeck");
        next.hidden =
          !mobileDeckState.complete || allEligibleRows.length === 0;
        next.textContent = zh ? "开始下一组" : "Start next deck";
      }
      function mobileDeckChunk(allEligibleRows) {
        if (!mobileDeckEnabled()) {
          clearMobileDeckPresentation();
          return null;
        }
        const signature = mobileDeckFilterSignature();
        const size = Number($("mobileDeckSize").value) || 10;
        if (
          mobileDeckState.signature !== signature ||
          mobileDeckState.size !== size
        ) {
          mobileDeckState = {
            signature,
            deckNumber: 1,
            size,
            identities: allEligibleRows.slice(0, size).map(rowIdentity),
            initialSize: Math.min(size, allEligibleRows.length),
            complete: false,
          };
        } else {
          const eligible = new Set(allEligibleRows.map(rowIdentity));
          mobileDeckState.identities = mobileDeckState.identities.filter(
            (identity) => eligible.has(identity),
          );
          if (
            mobileDeckState.initialSize > 0 &&
            mobileDeckState.identities.length === 0
          )
            mobileDeckState.complete = true;
        }
        updateMobileDeckBar(allEligibleRows);
        if (mobileDeckState.complete) return [];
        return mobileDeckState.identities
          .map((identity) => findRow(identity))
          .filter(Boolean);
      }
      function startNextMobileDeck() {
        const eligibleRows = doubleCheckMode
          ? doubleCheckVisibleRows()
          : visibleRows();
        const size = Number($("mobileDeckSize").value) || 10;
        mobileDeckState = {
          signature: mobileDeckFilterSignature(),
          deckNumber: mobileDeckState.deckNumber + 1,
          size,
          identities: eligibleRows.slice(0, size).map(rowIdentity),
          initialSize: Math.min(size, eligibleRows.length),
          complete: false,
        };
        render();
      }
      function rotateMobileDeck() {
        if (mobileDeckState.identities.length <= 1) {
          notify(
            languageConfig.toolLanguage === "zh"
              ? "这是本组最后一张卡片。"
              : "This is the only card left in this deck.",
          );
          return;
        }
        mobileDeckState.identities.push(mobileDeckState.identities.shift());
        render();
        notify(
          languageConfig.toolLanguage === "zh"
            ? "已暂时跳过；此卡片已移到本组末尾。"
            : "Skipped for now; the card moved to the end of this deck.",
        );
      }
      function restoreRowToMobileDeck(row) {
        if (!mobileDeckEnabled() || !row) return;
        const identity = rowIdentity(row);
        if (!mobileDeckState.identities.includes(identity))
          mobileDeckState.identities.unshift(identity);
        mobileDeckState.initialSize = Math.max(
          mobileDeckState.initialSize,
          mobileDeckState.identities.length,
        );
        mobileDeckState.complete = false;
      }
      function markReviewed(r) {
        r.translation_state = "REVIEWED";
        r.translation_state_raw = "REVIEWED";
      }
      function restoreOriginalTranslationState(r) {
        r.translation_state =
          r._originalTranslationState ?? r.translation_state ?? "";
        r.translation_state_raw =
          r._originalTranslationStateRaw ?? r.translation_state_raw ?? "";
      }
      function isTolgeeReviewed(r) {
        return /reviewed/i.test(
          String(r.translation_state || "") +
            " " +
            String(r.translation_state_raw || ""),
        );
      }
      function isUnchangedProposal(r) {
        return hasProposal(r) && r.proposal === r.english;
      }
      function isCheckedUnchangedProposal(r) {
        return (
          !hasAttentionState(r) &&
          isUnchangedProposal(r) &&
          ["accepted", "edited"].includes(statusOf(r))
        );
      }
      function isUncheckedUnchangedProposal(r) {
        return !hasAttentionState(r) && statusOf(r) === "unchanged";
      }
      function doubleCheckFinalValue(r) {
        return finalEnglish(r);
      }
      function doubleCheckVisibleRows(activeRows = projectPartRows()) {
        const q = $("q").value.trim().toLowerCase();
        const scopes = selectedSearchScopes();
        return activeRows.filter((r) => {
          const selectedTag = selectedReviewTag();
          if (selectedTag && !rowHasReviewTag(r, selectedTag)) return false;
          if (currentView === "untranslatable" && !r.unable_to_translate) return false;
          if (currentView === "doubleToCheck" && (r.doubleChecked || hasAttentionState(r))) return false;
          if (currentView === "doubleChecked" && (!r.doubleChecked || hasAttentionState(r))) return false;
          const searchable = {
            source: r.chinese,
            original: r.english,
            proposal: r.proposal,
            final: doubleCheckFinalValue(r),
            keyName: r.key,
            keyId: String(r.key_id ?? ""),
          };
          return !q || scopes.map((scope) => searchable[scope]).join(" ").toLowerCase().includes(q);
        });
      }
      function doubleCheckCardHTML(r) {
        const checked = !!r.doubleChecked;
        const reviewerEdited = !!r.doubleCheckEdited;
        const finalValue = doubleCheckFinalValue(r);
        const proposalDiffers = hasProposal(r) && finalValue !== r.proposal;
        const unable = !!r.unable_to_translate;
        const previewValues = rowIcuPreviewValues(r);
        const sourceView = cardIcuView(
          r.chinese,
          false,
          previewValues,
          "base",
        );
        const sourceDirection =
          hasRtlScript(sourceView.text) ||
          (isRtlLanguage(languageConfig.baseCode) && sourceView.preview)
            ? "rtl"
            : "ltr";
        return `<article class="item double-check-card${checked ? " double-checked" : ""}${reviewerEdited && checked ? " review-edited" : ""}"><div class="itemhead"><div style="min-width:0"><div class="source-line"><div class="zh" dir="${sourceDirection}">${esc(sourceView.text || tr("noSource"))}</div></div><div class="key">${esc(r.key)}${r.namespace ? ` · namespace: ${esc(r.namespace)}` : ""} · ID: ${esc(r.key_id ?? "—")}</div></div><div class="chips"><span class="chip ${unable ? "bad" : reviewerEdited && checked ? "edited" : checked ? "accepted" : "pending"}">${esc(unable ? (languageConfig.toolLanguage === "zh" ? "无法翻译" : "Unable to translate") : reviewerEdited && checked ? (languageConfig.toolLanguage === "zh" ? "复核者已编辑" : "Reviewer edited") : checked ? (languageConfig.toolLanguage === "zh" ? "已复核" : "Checked") : (languageConfig.toolLanguage === "zh" ? "待复核" : "To be checked"))}</span></div></div><div class="cols"><div class="panelwrap"><div class="label">${esc(languageConfig.toolLanguage === "zh" ? "原始译文" : "ORIGINAL TRANSLATION")}</div><div class="panel" dir="auto">${esc(r.english || "") || `<span class="missing">${esc(tr("emptyTarget"))}</span>`}</div></div><div class="panelwrap"><div class="label">${esc(languageConfig.toolLanguage === "zh" ? "最终译文" : "FINAL TRANSLATION")}</div><div class="panel" dir="auto">${esc(finalValue || "") || `<span class="missing">${esc(tr("emptyTarget"))}</span>`}</div></div></div>${proposalDiffers ? `<div class="proposal-reference"><b>${esc(languageConfig.toolLanguage === "zh" ? "ChatGPT 提案参考" : "ChatGPT proposal reference")}</b><div dir="auto">${esc(r.proposal)}</div></div>` : ""}${r.reason ? `<div class="reason">${esc(r.reason)}</div>` : ""}${screenshotHTML(r)}<div class="cardfoot"><span class="finalnote">${esc(unable ? (languageConfig.toolLanguage === "zh" ? "此条目在备份中已标记为无法翻译。" : "This entry was flagged unable to translate in the backup.") : reviewerEdited && checked ? (languageConfig.toolLanguage === "zh" ? "复核者已编辑最终译文。" : "Reviewer edited the final translation.") : checked ? (languageConfig.toolLanguage === "zh" ? "已完成复核。" : "Double check completed.") : (languageConfig.toolLanguage === "zh" ? "请核对原始译文与最终译文。" : "Compare the original and final translations."))}</span><div class="actions">${unable ? `<button class="small bad" data-act="toggleUntranslatable" data-key="${esc(rowIdentity(r))}">${tr("flagged")}</button>` : `<button class="small ${checked ? "" : "good"}" data-act="doubleCheckToggle" data-key="${esc(rowIdentity(r))}">${checked ? (languageConfig.toolLanguage === "zh" ? "撤销复核" : "Undo check") : (languageConfig.toolLanguage === "zh" ? "标记已复核" : "Mark checked")}</button>`}</div></div></article>`;
      }
      function doubleCheckCardWithIdentity(r) {
        let html = doubleCheckCardHTML(r);
        const marker = "</div></div></article>";
        const markerIndex = html.lastIndexOf(marker);
        const editButton = `<button class="small" data-act="doubleCheckEdit" data-key="${esc(rowIdentity(r))}">${esc(languageConfig.toolLanguage === "zh" ? "编辑最终译文" : "Edit final")}</button>`;
        if (markerIndex >= 0) html = html.slice(0, markerIndex) + editButton + html.slice(markerIndex);
        return html.replace(
          "<article ",
          `<article data-double-check-key="${esc(rowIdentity(r))}" `,
        );
      }
      function configureDoubleCheckMode(active) {
        doubleCheckMode = !!active;
        document.body.classList.toggle("double-check-mode", doubleCheckMode);
        const brandText = document.querySelector(".brand .brand-text");
        if (brandText)
          brandText.textContent = doubleCheckMode
            ? languageConfig.toolLanguage === "zh"
              ? "双重复核"
              : "Double Check"
            : languageConfig.toolLanguage === "zh"
              ? "翻译审核工作台"
              : "Review Desk";
        const exportButton = $("exportTop");
        if (exportButton)
          exportButton.textContent = tr("export");
        const confidenceControl = $("confidence");
        if (confidenceControl) confidenceControl.hidden = doubleCheckMode;
        const importScreenshotsTop = $("importScreenshotsTop");
        if (importScreenshotsTop)
          importScreenshotsTop.hidden = true;
        const labels = {
          all: ["All strings", "全部字符串", "all"],
          pending: ["To be checked", "待复核", "doubleToCheck"],
          accepted: ["Checked", "已复核", "doubleChecked"],
          rejected: ["Rejected", "已拒绝", "rejected"],
          clarification: ["Needs human clarification", "需要人工澄清", "clarification"],
          untranslatable: ["Unable to translate", "无法翻译", "untranslatable"],
        };
        document.querySelectorAll(".nav[data-view]").forEach((button) => {
          if (!button.dataset.normalView) button.dataset.normalView = button.dataset.view;
          const normalView = button.classList.contains("nav-all") ? "all" : button.dataset.normalView;
          if (!doubleCheckMode) {
            button.dataset.view = normalView;
            button.classList.remove("hidden");
            button.childNodes[0].textContent = tr(normalView === "deleted" ? "deletedAfterUpdate" : normalView) + " ";
            return;
          }
          const key = normalView === "untranslatable"
            ? "untranslatable"
            : normalView === "unchanged" || normalView === "checkedUnchanged"
              ? "accepted"
              : normalView;
          const item = labels[key];
          if (!item) {
            button.classList.add("hidden");
            return;
          }
          button.dataset.doubleKey = key;
          button.dataset.view = doubleCheckMode ? item[2] : normalView;
          const doubleVisible = ["all", "pending", "accepted", "untranslatable"].includes(normalView);
          button.classList.toggle("hidden", doubleCheckMode && !doubleVisible);
          if (doubleCheckMode && !doubleVisible) button.dataset.view = normalView;
          if (!doubleCheckMode) button.classList.remove("hidden");
          const count = button.querySelector(".count");
          button.childNodes[0].textContent = `${languageConfig.toolLanguage === "zh" ? item[1] : item[0]} `;
          if (count) count.textContent = "0";
        });
        if (doubleCheckMode) {
          pageByView[currentView] = page;
          currentView = "doubleToCheck";
          page = Math.max(1, Number(pageByView[currentView]) || 1);
          $("notice").textContent = languageConfig.toolLanguage === "zh" ? "双重复核模式：只核对备份中的原始译文和最终译文。" : "Double-check mode: compare only the backup's original and final translations.";
        }
      }
      function renderDoubleCheck(activeRows = projectPartRows()) {
        const all = activeRows.length;
        const toCheck = activeRows.filter((r) => !r.doubleChecked && !hasAttentionState(r)).length;
        const checked = activeRows.filter((r) => r.doubleChecked && !hasAttentionState(r)).length;
        const unable = activeRows.filter((r) => r.unable_to_translate).length;
        const reviewable = activeRows.length;
        const mobilePercent = reviewable
          ? Math.round((checked / reviewable) * 100)
          : 0;
        updateMobileProgress(
          mobilePercent,
          languageConfig.toolLanguage === "zh"
            ? `${checked} / ${reviewable} 条已复核`
            : `${checked} of ${reviewable} checked`,
        );
        const counts = { all, doubleAll: all, doubleToCheck: toCheck, doubleChecked: checked, untranslatable: unable };
        document.querySelectorAll(".nav[data-view]").forEach((button) => {
          const count = button.querySelector(".count");
          if (count) count.textContent = String(counts[button.dataset.view] ?? 0);
          button.classList.toggle("active", button.dataset.view === currentView);
        });
        const arr = doubleCheckVisibleRows(activeRows);
        const size = Number($("pageSize").value) || 20;
        const pages = Math.max(1, Math.ceil(arr.length / size));
        page = Math.max(1, Math.min(page, pages));
        pageByView[currentView] = page;
        const start = (page - 1) * size;
        const deckChunk = mobileDeckChunk(arr);
        const deckMode = deckChunk !== null;
        const chunk = deckMode ? deckChunk : arr.slice(start, start + size);
        $("shown").textContent = deckMode
          ? mobileDeckState.complete
            ? `Deck ${mobileDeckState.deckNumber} complete · ${arr.length} entries remain`
            : `${mobileDeckState.identities.length} cards remain in deck ${mobileDeckState.deckNumber} · ${arr.length} entries remain in this section`
          : arr.length ? `Showing ${start + 1}–${Math.min(start + size, arr.length)} of ${arr.length} matching strings (${all} total)` : `0 matching strings (${all} total)`;
        $("shownBottom").textContent = $("shown").textContent;
        $("pageInfo").textContent = `Page ${arr.length ? page : 0} of ${arr.length ? pages : 0}`;
        ["firstPage", "prevPage", "prevBottom"].forEach((id) => ($(id).disabled = page <= 1 || !arr.length));
        ["nextPage", "nextBottom", "lastPage"].forEach((id) => ($(id).disabled = page >= pages || !arr.length));
        $("list").innerHTML = chunk.length
          ? chunk.map(doubleCheckCardWithIdentity).join("")
          : deckMode && mobileDeckState.complete
            ? mobileDeckCompleteHTML(arr.length)
            : `<div class="empty"><b>${esc(languageConfig.toolLanguage === "zh" ? "没有待复核条目" : "No entries in this view")}</b></div>`;
        preloadScreenshotsForRows(chunk);
        if (deckMode && chunk.length) decorateMobileDeckCard();
      }
      function hasReviewDecision(r) {
        return (
          !hasAttentionState(r) &&
          ["accepted", "rejected", "edited"].includes(statusOf(r))
        );
      }
      function updateMobileProgress(percent, text) {
        const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
        if ($("mobileProgressPercent"))
          $("mobileProgressPercent").textContent = `${safePercent}%`;
        if ($("mobileProgressText"))
          $("mobileProgressText").textContent = text || "";
        if ($("mobileProgressLine"))
          $("mobileProgressLine").style.width = `${safePercent}%`;
      }
      function awaitingChinaOnlyDecision(row) {
        return !hasAttentionState(row) && !hasReviewDecision(row);
      }
      // The China Only inbox spans the whole project. Once reviewed, its keys
      // join Accepted or Rejected in their original project part.
      function reviewDeskRows(reviewRows = rows.filter(isReviewableRow)) {
        const activeRows = projectPartRows(reviewRows);
        const deletedRows = rows.filter(isReviewArchiveRow);
        const chinaOnlyRows = reviewRows.filter((row) => rowHasReviewTag(row, CHINA_ONLY_TAG));
        const chinaOnly = new Set(chinaOnlyRows);
        const proposalRows = activeRows.filter((row) => !chinaOnly.has(row));
        const decisionRows = activeRows.filter((row) =>
          !hasAttentionState(row) &&
          (chinaOnly.has(row) || !isUnchangedProposal(row) || statusOf(row) === "rejected"),
        );
        const queues = {
          chinaOnly: chinaOnlyRows.filter(awaitingChinaOnlyDecision),
          pending: proposalRows.filter(isPendingReview),
          unchanged: proposalRows.filter(isUncheckedUnchangedProposal),
          checkedUnchanged: proposalRows.filter(isCheckedUnchangedProposal),
          accepted: decisionRows.filter((row) => ["accepted", "edited"].includes(statusOf(row))),
          rejected: decisionRows.filter((row) => statusOf(row) === "rejected"),
          clarification: activeRows.filter((row) => row.clarification_needed && !row.unable_to_translate),
          untranslatable: activeRows.filter((row) => row.unable_to_translate),
        };
        return { activeRows, deletedRows, chinaOnlyRows, proposalRows, decisionRows, queues };
      }
      function visibleRows(scope = reviewDeskRows()) {
        if (currentView === "deleted") return scope.deletedRows;
        const source = Object.hasOwn(scope.queues, currentView)
          ? scope.queues[currentView]
          : currentView === "needs" ? scope.proposalRows : scope.activeRows;
        let q = $("q").value.trim().toLowerCase(),
          searchScopes = selectedSearchScopes(),
          c = $("confidence").value,
          selectedTag = selectedReviewTag();
        let arr = source.filter((r) => {
          if (selectedTag && !rowHasReviewTag(r, selectedTag)) return false;
          if (
            currentView === "needs" &&
            (hasAttentionState(r) ||
              hasReviewDecision(r) ||
              !(
                differs(r) ||
                r.placeholderMismatch ||
                r.proposalSourceMismatch ||
                r.proposalExistingMismatch
              ))
          )
            return false;
          if (currentView === "reviewed" && !hasReviewDecision(r)) return false;
          if (c !== "any" && scoreBand(r) !== c) return false;
          if (q) {
            const searchable = {
              source: r.chinese,
              original: r.english,
              proposal: r.proposal,
              final: finalEnglish(r),
              keyName: r.key,
              keyId: String(r.key_id ?? ""),
            };
            let hay = searchScopes
              .map((scope) => searchable[scope])
              .join(" ")
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        // Decision and attention queues are chronological so accidental actions are easy to find and undo.
        if (
          currentView === "accepted" ||
          currentView === "rejected" ||
          currentView === "checkedUnchanged" ||
          currentView === "untranslatable"
        )
          arr.sort((a, b) => {
            const timestamp = (row) =>
              currentView === "untranslatable"
                ? row.attentionAt || row.decisionAt
                : row.decisionAt;
            const ta = Date.parse(timestamp(a) || "") || 0,
              tb = Date.parse(timestamp(b) || "") || 0;
            return tb - ta || (b.originalIndex ?? 0) - (a.originalIndex ?? 0);
          });
        else {
          let sort = $("sort").value;
          if (sort === "key") arr.sort((a, b) => a.key.localeCompare(b.key));
          if (sort === "confidenceAsc")
            arr.sort((a, b) => (a.confidence ?? -1) - (b.confidence ?? -1));
          if (sort === "confidenceDesc")
            arr.sort((a, b) => (b.confidence ?? -1) - (a.confidence ?? -1));
        }
        return arr;
      }
      function render() {
        const reviewRows = rows.filter(isReviewableRow);
        refreshTagFilterOptions(reviewRows);
        refreshProjectParts(reviewRows);
        const zh = languageConfig.toolLanguage === "zh";
        $("chinaOnlyPanel").hidden = doubleCheckMode || currentView !== "chinaOnly";
        if (doubleCheckMode) {
          renderDoubleCheck(projectPartRows(reviewRows));
          return;
        }
        document.querySelectorAll(".nav[data-view]").forEach((button) =>
          button.classList.toggle("active", button.dataset.view === currentView),
        );
        const scope = reviewDeskRows(reviewRows);
        const { activeRows, deletedRows, chinaOnlyRows, proposalRows, decisionRows, queues } = scope;
        const chinaReviewed = chinaOnlyRows.filter(hasReviewDecision).length;
        $("nChinaOnly").textContent = queues.chinaOnly.length;
        $("nChinaOnly").classList.toggle("is-reviewed", chinaReviewed > 0 && chinaReviewed === chinaOnlyRows.length);
        $("nChinaOnly").title = zh
          ? `全部分段中已审核 ${chinaReviewed} / ${chinaOnlyRows.length} 条`
          : `${chinaReviewed} of ${chinaOnlyRows.length} reviewed across all parts`;
        if (currentView === "chinaOnly") renderChinaOnlyPanel(chinaOnlyRows, queues.chinaOnly);
        const pending = queues.pending;
        const reviewed = activeRows.filter(hasReviewDecision).length;
        $("total").textContent = activeRows.length;
        $("pending").textContent = pending.length;
        const missing = pending.filter((r) => !hasProposal(r)).length;
        $("pendingDetail").textContent = missing
          ? zh ? `其中 ${missing} 条没有提案` : `${missing} without a proposal`
          : zh ? "仅统计未决定的提案" : "Unresolved proposals only";
        $("progressLabel").textContent = currentView === "chinaOnly"
          ? zh ? "仅限中国审核进度" : "China Only progress"
          : tr("progress");
        $("approved").textContent = queues.accepted.length + queues.checkedUnchanged.length;
        $("rejected").textContent = queues.rejected.length;
        let pool = [],
          done = 0,
          progressVerb =
            languageConfig.toolLanguage === "zh" ? "已审核" : "reviewed";
        if (currentView === "chinaOnly") {
          pool = chinaOnlyRows;
          done = chinaReviewed;
        } else if (currentView === "pending") {
          pool = proposalRows.filter((r) => !isUnchangedProposal(r) && !hasAttentionState(r));
          done = pool.filter(hasReviewDecision).length;
          progressVerb =
            languageConfig.toolLanguage === "zh" ? "已决定" : "decided";
        } else if (currentView === "unchanged") {
          pool = proposalRows.filter(
            (r) => isUnchangedProposal(r) && !hasAttentionState(r),
          );
          done = pool.filter((r) =>
            ["accepted", "edited"].includes(statusOf(r)),
          ).length;
          progressVerb =
            languageConfig.toolLanguage === "zh"
              ? "已接受或编辑"
              : "accepted or edited";
        } else if (currentView === "checkedUnchanged") {
          pool = proposalRows.filter(
            (r) => isUnchangedProposal(r) && !hasAttentionState(r),
          );
          done = pool.filter(isCheckedUnchangedProposal).length;
          progressVerb =
            languageConfig.toolLanguage === "zh"
              ? "已检查"
              : "checked";
        } else if (currentView === "accepted") {
          pool = decisionRows;
          done = queues.accepted.length;
          progressVerb =
            languageConfig.toolLanguage === "zh"
              ? "已接受或编辑"
              : "accepted or edited";
        } else if (currentView === "rejected") {
          pool = decisionRows;
          done = queues.rejected.length;
          progressVerb =
            languageConfig.toolLanguage === "zh" ? "已拒绝" : "rejected";
        } else if (currentView === "needs") {
          pool = proposalRows.filter(
            (r) =>
              !hasAttentionState(r) &&
              (differs(r) ||
                r.clarification_needed ||
                r.placeholderMismatch ||
                r.proposalSourceMismatch ||
                r.proposalExistingMismatch),
          );
          done = pool.filter(hasReviewDecision).length;
        } else if (currentView === "clarification") {
          pool = queues.clarification;
          done = 0;
        } else if (currentView === "untranslatable") {
          pool = queues.untranslatable;
          done = 0;
        } else if (currentView === "deleted") {
          pool = deletedRows;
          done = deletedRows.length;
          progressVerb =
            languageConfig.toolLanguage === "zh" ? "已归档" : "archived";
        } else {
          pool = activeRows;
          done = reviewed;
        }
        const percent = pool.length
          ? Math.min(done === pool.length ? 100 : 99, Math.round((done / pool.length) * 100))
          : 0;
        $("progress").textContent = percent + "%";
        const progressStat = document.querySelector(".progress-stat");
        if (progressStat)
          progressStat.style.setProperty("--progress", percent + "%");
        $("progressText").textContent =
          languageConfig.toolLanguage === "zh"
            ? `${done} / ${pool.length} 条${progressVerb}`
            : `${done} of ${pool.length} ${progressVerb}`;
        updateMobileProgress(
          percent,
          languageConfig.toolLanguage === "zh"
            ? `${done} / ${pool.length} 条${progressVerb}`
            : `${done} of ${pool.length} ${progressVerb}`,
        );
        $("nPending").textContent = pending.length;
        $("nApproved").textContent = queues.accepted.length;
        $("nRejected").textContent = queues.rejected.length;
        $("nUnchanged").textContent = queues.unchanged.length;
        $("nCheckedUnchanged").textContent = queues.checkedUnchanged.length;
        if ($("nReviewed")) $("nReviewed").textContent = reviewed;
        $("nClarification").textContent = queues.clarification.length;
        $("nUntranslatable").textContent = queues.untranslatable.length;
        $("nAll").textContent = activeRows.length;
        if ($("nDeleted")) $("nDeleted").textContent = deletedRows.length;
        const arr = visibleRows(scope),
          size = Number($("pageSize").value) || 20,
          pages = Math.max(1, Math.ceil(arr.length / size));
        page = Math.max(1, Math.min(page, pages));
        pageByView[currentView] = page;
        const start = (page - 1) * size;
        const deckChunk = mobileDeckChunk(arr);
        const deckMode = deckChunk !== null;
        const chunk = deckMode ? deckChunk : arr.slice(start, start + size);
        $("shown").textContent =
          deckMode
            ? mobileDeckState.complete
              ? languageConfig.toolLanguage === "zh"
                ? `第 ${mobileDeckState.deckNumber} 组已完成 · 此部分剩余 ${arr.length} 条`
                : `Deck ${mobileDeckState.deckNumber} complete · ${arr.length} entries remain`
              : languageConfig.toolLanguage === "zh"
                ? `第 ${mobileDeckState.deckNumber} 组剩余 ${mobileDeckState.identities.length} 张卡片 · 此部分剩余 ${arr.length} 条`
                : `${mobileDeckState.identities.length} cards remain in deck ${mobileDeckState.deckNumber} · ${arr.length} entries remain in this section`
            : languageConfig.toolLanguage === "zh"
            ? arr.length
              ? `显示第 ${start + 1}–${Math.min(start + size, arr.length)} 条，共 ${arr.length} 条匹配字符串（总计 ${activeRows.length} 条）`
              : `0 条匹配字符串（总计 ${activeRows.length} 条）`
            : arr.length
              ? `Showing ${start + 1}–${Math.min(start + size, arr.length)} of ${arr.length} matching strings (${activeRows.length} total)`
              : `0 matching strings (${activeRows.length} total)`;
        $("shownBottom").textContent = $("shown").textContent;
        $("pageInfo").textContent =
          languageConfig.toolLanguage === "zh"
            ? `第 ${arr.length ? page : 0} 页，共 ${arr.length ? pages : 0} 页`
            : `Page ${arr.length ? page : 0} of ${arr.length ? pages : 0}`;
        ["firstPage", "prevPage", "prevBottom"].forEach(
          (id) => ($(id).disabled = page <= 1 || !arr.length),
        );
        ["nextPage", "nextBottom", "lastPage"].forEach(
          (id) => ($(id).disabled = page >= pages || !arr.length),
        );
        const chinaOnlyEmpty = currentView === "chinaOnly" && !queues.chinaOnly.length;
        const numberedRows = currentView === "deleted" ? deletedRows : reviewRows;
        if (chunk.length)
          $("list").innerHTML = chunk.map((row) => cardHTML(row, numberedRows)).join("");
        else if (chinaOnlyEmpty) $("list").innerHTML = "";
        else if (tolgee && !numberedRows.length && currentView !== "deleted")
          $("list").innerHTML = `<div class="empty"><b>${esc(tr("noReviewKeys"))}</b></div>`;
        else if (deckMode && mobileDeckState.complete)
          $("list").innerHTML = mobileDeckCompleteHTML(arr.length);
        else
          $("list").innerHTML = `<div class="empty"><b>${esc(tr("noStrings"))}</b>${rows.length ? esc(tr("tryFilter")) : esc(tr("noSourceLoaded"))}</div>`;
        preloadScreenshotsForRows(chunk);
        if (deckMode && chunk.length) decorateMobileDeckCard();
        document.title =
          (tolgee?.project?.name || "ULearning") + " — Translation Review Desk";
      }
      function normalizePath(p) {
        let value = String(p || "").replace(/\\/g, "/").trim();
        try {
          value = decodeURIComponent(value);
        } catch {}
        return value.replace(/^\.?\//, "").replace(/^\/+/, "").toLowerCase();
      }
      function baseName(p) {
        return normalizePath(p).split("/").pop() || "";
      }
      async function attachScreenshotFiles(fileList) {
        const files = [...(fileList || [])];
        if (!files.length) return { matched: 0, missing: 0 };
        const pathMap = new Map(),
          baseMap = new Map(),
          nameMap = new Map();
        for (const f of files) {
          const rel = normalizePath(f.webkitRelativePath || f.name);
          if (!pathMap.has(rel)) pathMap.set(rel, f);
          const base = baseName(rel);
          if (!baseMap.has(base)) baseMap.set(base, []);
          baseMap.get(base).push(f);
          const name = normalizePath(f.name);
          if (!nameMap.has(name)) nameMap.set(name, f);
        }
        let matched = 0,
          missing = 0;
        for (const r of rows) {
          for (const sc of r.screenshots || []) {
            const local = normalizePath(sc.local_file || ""),
              filename = normalizePath(sc.filename || "");
            const localBase = baseName(local),
              filenameBase = baseName(filename),
              screenshotPrefix = sc.screenshot_id
                ? `${String(sc.screenshot_id).toLowerCase()}-`
                : "";
            let f =
              (local && pathMap.get(local)) ||
              (localBase && nameMap.get(localBase)) ||
              [...files].find((x) => {
                const rp = normalizePath(x.webkitRelativePath || x.name);
                return (
                  (local && rp.endsWith("/" + local)) ||
                  (localBase && baseName(rp) === localBase)
                );
              }) ||
              (filename && pathMap.get(filename)) ||
              (filenameBase && nameMap.get(filenameBase));
            if (!f && filename) {
              const candidates = baseMap.get(filenameBase) || [];
              f =
                candidates.find((x) =>
                  normalizePath(x.name).startsWith(screenshotPrefix),
                ) ||
                candidates.find((x) =>
                  normalizePath(x.name).endsWith("-" + filenameBase),
                ) ||
                candidates[0];
            }
            if (!f && sc.screenshot_id) {
              f = files.find((x) =>
                normalizePath(x.name).startsWith(screenshotPrefix),
              );
            }
            const imageFile =
              f &&
              (/^image\//i.test(f.type || "") ||
                /\.(?:png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(f.name || ""));
            if (imageFile) {
              try {
                sc._previewDataUrl = await readFileAsDataURL(f);
                sc._loadedFilename = f.name;
                matched++;
              } catch (e) {
                sc._previewDataUrl = null;
                missing++;
              }
            } else missing++;
          }
        }
        return { matched, missing, selected: files.length };
      }
      function readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () =>
            reject(Error("Could not read screenshot " + file.name));
          reader.readAsDataURL(file);
        });
      }
      function screenshotHTML(r) {
        const shots = Array.isArray(r.screenshots) ? r.screenshots : [];
        if (!shots.length)
          return `<div class="screenshot-missing screenshot-none">${esc(noScreenshotMessage())}</div>`;
        const ready = shots
          .map((sc, index) => ({ sc, index }))
          .filter((x) => screenshotImageUrl(x.sc));
        let html = `<div class="screenshots"><div class="screenshots-title">${esc(tr("screenshots"))} · ${shots.length}</div>`;
        if (ready.length) {
          html += `<div class="screenshot-actions"><button type="button" class="small" data-act="showScreenshot" data-key="${esc(rowIdentity(r))}" data-shot-index="${ready[0].index}">${esc(tr("showScreenshot"))}${ready.length > 1 ? ` · ${ready.length}` : ""}</button></div>`;
        }
        if (!ready.length)
          html += `<div class="screenshot-missing">${esc(noScreenshotMessage())}</div>`;
        return html + "</div>";
      }
      function renderActiveScreenshot() {
        const r = findRow(activeScreenshotKey);
        const index = activeScreenshotIndexes[activeScreenshotPosition];
        const sc = r?.screenshots?.[index];
        const imageUrl = screenshotImageUrl(sc);
        const stage = $("screenshotStage");
        const loading = $("screenshotModalLoading");
        const unavailable = $("screenshotModalUnavailable");
        const counter = $("screenshotModalCounter");
        if (!imageUrl) {
          if (stage) stage.hidden = true;
          if (loading) loading.hidden = true;
          if (counter) counter.hidden = true;
          if (unavailable) {
            unavailable.textContent = noScreenshotMessage();
            unavailable.hidden = false;
          }
          return;
        }
        $("screenshotModalTitle").textContent = `${languageConfig.toolLanguage === "zh" ? "截图" : "Screenshot"} · ${r.key}`;
        const image = $("screenshotModalImage");
        if (stage) stage.hidden = false;
        if (counter) counter.hidden = false;
        if (unavailable) unavailable.hidden = true;
        if (loading) loading.hidden = false;
        image.classList.add("is-loading");
        image.onload = () => {
          image.classList.remove("is-loading");
          if (loading) loading.hidden = true;
          if (stage) stage.hidden = false;
          if (counter) counter.hidden = false;
          if (unavailable) unavailable.hidden = true;
        };
        image.onerror = () => {
          image.onerror = null;
          image.classList.remove("is-loading");
          if (loading) loading.hidden = true;
          image.removeAttribute("src");
          if (stage) stage.hidden = true;
          if (counter) counter.hidden = true;
          if (unavailable) {
            unavailable.textContent = noScreenshotMessage();
            unavailable.hidden = false;
          }
        };
        image.src = imageUrl;
        image.alt =
          sc.original_text || sc.filename || "Tolgee entry screenshot";
        counter.textContent =
          `${activeScreenshotPosition + 1} / ${activeScreenshotIndexes.length}`;
        $("previousScreenshot").disabled = activeScreenshotPosition === 0;
        $("nextScreenshot").disabled =
          activeScreenshotPosition === activeScreenshotIndexes.length - 1;
      }
      function showScreenshot(key, index) {
        const r = findRow(key);
        const readyIndexes = (r?.screenshots || [])
          .map((sc, shotIndex) => (screenshotImageUrl(sc) ? shotIndex : null))
          .filter((shotIndex) => shotIndex != null);
        if (!readyIndexes.length) {
          notify(noScreenshotMessage());
          return;
        }
        activeScreenshotKey = key;
        activeScreenshotIndexes = readyIndexes;
        const requestedPosition = readyIndexes.indexOf(Number(index));
        activeScreenshotPosition = requestedPosition >= 0 ? requestedPosition : 0;
        renderActiveScreenshot();
        $("screenshotModal").classList.add("open");
      }
      function navigateScreenshot(offset) {
        const nextPosition = activeScreenshotPosition + offset;
        if (
          nextPosition < 0 ||
          nextPosition >= activeScreenshotIndexes.length
        )
          return;
        activeScreenshotPosition = nextPosition;
        renderActiveScreenshot();
      }
      function closeScreenshot() {
        $("screenshotModal").classList.remove("open");
        $("screenshotModalImage").removeAttribute("src");
        $("screenshotModalImage").classList.remove("is-loading");
        $("screenshotModalLoading").hidden = true;
        activeScreenshotKey = null;
        activeScreenshotIndexes = [];
        activeScreenshotPosition = 0;
      }

      function icuPreviewNoteHTML(
        view,
        rowKey = "",
      ) {
        if (!view?.note || !view.preview) return view?.note ? `<div class="icu-card-preview-note">${esc(view.note)}</div>` : "";
        const label = languageConfig.toolLanguage === "zh" ? "预览值" : "Preview value";
        const controls = Object.entries(view.previewValues || {})
          .map(([variable, value]) => {
            const argumentType = view.previewTypes?.[variable] || "argument";
            const numeric = ["number", "plural", "selectordinal"].includes(argumentType);
            return `<label><span>${esc(variable)}</span><input class="icu-preview-number" type="${numeric ? "number" : "text"}"${numeric ? ' step="1"' : ""} value="${esc(value)}" data-icu-preview-input data-icu-preview-key="${esc(rowKey)}" data-icu-preview-variable="${esc(variable)}" data-icu-preview-type="${esc(argumentType)}" aria-label="${esc(`${label}: ${variable}`)}"></label>`;
          })
          .join("");
        return `<div class="icu-card-preview-note"><span>${esc(view.note)}</span><div class="icu-card-preview-values">${controls}</div></div>`;
      }

      function cardHTML(r, numberedRows) {
        const s = statusOf(r),
          baseName = languageLabel(languageConfig.baseCode),
          targetName = languageLabel(languageConfig.targetCode),
          zhUI = languageConfig.toolLanguage === "zh",
          unchangedProposal = isUnchangedProposal(r),
          deletedAfterUpdate = isDeletedAfterUpdate(r);
        const previewValues = rowIcuPreviewValues(r);
        const targetDirAttr = isRtlLanguage() ? ' dir="rtl"' : "";
        const hasIcu = [r.chinese, r.english, r.proposal, finalEnglish(r)].some(
          looksLikeIcuRule,
        );
        const showRawIcu = icuRawVisible.has(rowIdentity(r));
        const icuChip = hasIcu
          ? `<span class="chip conf" title="This entry contains an ICU MessageFormat rule.">ICU</span>`
          : "";
        const pluralModeRequest = normalizedPluralModeRequest(
          r.pluralModeRequest,
        );
        const tolgeePluralChip =
          r._originalIsPlural === true
            ? `<span class="chip conf" title="Tolgee Use plural forms is already enabled for this key.">${esc(zhUI ? "Tolgee 复数已启用" : "Tolgee plural enabled")}</span>`
            : pluralModeRequest
              ? `<span class="chip conf" title="The push report will request this key-level Tolgee setting.">${esc(zhUI ? `推送时启用复数：${pluralModeRequest.plural_arg_name}` : `Enable plural on push: ${pluralModeRequest.plural_arg_name}`)}</span>`
              : "";
        const icuViewButton = hasIcu
          ? `<button type="button" class="small icu-view-toggle" data-act="toggleIcuView" data-key="${esc(rowIdentity(r))}">${esc(showRawIcu ? (zhUI ? "显示预览" : "Show preview") : zhUI ? "显示 ICU" : "Show ICU")}</button>`
          : "";
        const visibleTagNames = cardTagNamesForCurrentUI();
        const keyTagChips = normalizeKeyTags(r.tags)
          .filter((tag) => visibleTagNames.some((allowed) => normalizedTagName(allowed) === normalizedTagName(tag.name)))
          .map(
            (tag) =>
              `<span class="chip key-tag-chip" title="${esc(zhUI ? "Tolgee 键标签" : "Tolgee key tag")}">${esc(tag.name)}</span>`,
          )
          .join("");
        const addTagButton = isAdminUser() && !deletedAfterUpdate
          ? `<button type="button" class="small key-tag-add" data-act="addReviewTag" data-key="${esc(rowIdentity(r))}" title="${esc(zhUI ? "为此键添加 Tolgee 管理标签" : "Add a managed Tolgee tag to this key")}">${esc(zhUI ? "+ 标签" : "+ Tag")}</button>`
          : "";
        const deletedChip = deletedAfterUpdate
          ? `<span class="chip deleted-after-update">${esc(zhUI ? "更新后已删除" : "Deleted after update")}</span>`
          : "";
        const externalTargetChip = r._externalTargetChangedAfterUpdate
          ? `<span class="chip pending" title="${esc(zhUI ? "Tolgee 中的目标译文在本次项目更新前已被外部修改；现有审核决定已保留。" : "The target translation changed externally in Tolgee before this project update. The existing review decision was preserved.")}">${esc(zhUI ? "外部目标译文已更改" : "External target changed")}</span>`
          : "";
        const conf = Number.isFinite(r.confidence)
          ? `<span class="chip conf">${zhUI ? "置信度估计" : "Confidence estimate"}: ${r.confidence}/100</span>`
          : `<span class="chip conf">${zhUI ? "无置信度估计" : "No confidence estimate"}</span>`;
        const statusLabel = r.unable_to_translate
          ? zhUI
            ? "无法翻译"
            : "Unable to translate"
          : r.clarification_needed
            ? zhUI
              ? "需要人工澄清"
              : "Needs human clarification"
            : ({
            pending: zhUI ? "待决定" : "Pending decision",
            accepted: zhUI ? "已接受" : "Accepted",
            rejected: zhUI ? "已拒绝" : "Rejected",
            edited: zhUI ? "人工编辑" : "Human-edited",
            unchanged: zhUI ? "无更改提案" : "No change proposed",
          }[s] || s);
        const statusClass = r.unable_to_translate
          ? "bad"
          : r.clarification_needed
            ? "pending"
            : s;
        let warning =
          (r.placeholderMismatch
            ? `<div class="placeholder-warning">⚠ ${esc(r.icuProposalError || (zhUI ? "占位符/标签检查：提案与现有目标译文中的占位符或标签不同，请在接受前核对。" : "Placeholder/tag check: the proposal contains a different set of placeholders or tags than the existing target translation. Verify before accepting."))}</div>`
            : "") +
          (r.proposalSourceMismatch
            ? `<div class="placeholder-warning">⚠ ${zhUI ? "提案源文本与导入的 Tolgee 源文本不同，请检查键匹配。" : "Proposal source text differs from the imported Tolgee source. Verify key matching."}</div>`
            : "") +
          (r.proposalExistingMismatch
            ? `<div class="placeholder-warning">⚠ ${zhUI ? "提案中的现有目标译文与 Tolgee 不同，请确认提案基于当前导出生成。" : "Existing target translation in the proposal differs from Tolgee. Verify it was generated from this export."}</div>`
            : "");
        const proposalText = hasProposal(r) ? r.proposal : tr("noProposal");
        const selected = finalEnglish(r);
        const sourceView = cardIcuView(
          r.chinese,
          showRawIcu,
          previewValues,
          "base",
        );
        // Pending cards must show the imported source/proposal exactly. A
        // persisted editedText can survive in older backups, but it is only a
        // current card value after the row has an edited decision.
        const currentHumanEdit = statusOf(r) === "edited";
        const existingValue =
          currentHumanEdit &&
          r.editedFrom === "editOriginal" &&
          typeof r.editedText === "string"
            ? r.editedText
            : r.english;
        const proposalValue =
          currentHumanEdit &&
          r.editedFrom === "editProposal" &&
          typeof r.editedText === "string"
            ? r.editedText
            : proposalText;
        const existingView = cardIcuView(existingValue, showRawIcu, previewValues);
        const proposalView = cardIcuView(proposalValue, showRawIcu, previewValues);
        const finalView = cardIcuView(selected, showRawIcu, previewValues);
        const panelDirectionAttr = (sourceValue, view) => {
          if (showRawIcu && looksLikeIcuRule(sourceValue))
            return ' dir="ltr"';
          return hasRtlScript(view.text) ||
            (isRtlLanguage() && view.preview)
            ? ' dir="rtl"'
            : ' dir="ltr"';
        };
        const existingPanelDirAttr = panelDirectionAttr(
          existingValue,
          existingView,
        );
        const proposalPanelDirAttr = panelDirectionAttr(
          proposalValue,
          proposalView,
        );
        const finalPanelDirAttr = panelDirectionAttr(selected, finalView);
        const sourcePanelDirAttr =
          showRawIcu && looksLikeIcuRule(r.chinese)
            ? ' dir="ltr"'
            : hasRtlScript(sourceView.text) ||
                (isRtlLanguage(languageConfig.baseCode) && sourceView.preview)
              ? ' dir="rtl"'
              : ' dir="ltr"';
        const decisionText = deletedAfterUpdate
          ? zhUI
            ? "此键已从最新项目中删除；保留审核历史，但不会导出。"
            : "This key was deleted from the latest project. Its review history is preserved, but it will not be exported."
          : s === "accepted"
            ? zhUI
              ? "已接受；将此条目标记为已审核。"
              : "Accepted; this key will be marked as reviewed."
            : s === "edited"
              ? zhUI
                ? "将导出人工编辑的译文。"
                : "Your edited translation will be exported."
              : !hasProposal(r)
                ? s === "rejected"
                  ? zhUI ? "已审核，保留现有译文。" : "Reviewed. The existing translation will be kept."
                  : zhUI ? "没有提案。请保留现有译文或手动编辑。" : "No proposal. Keep the existing translation or edit it."
              : s === "rejected"
                ? typeof r.finalEnglish === "string" &&
                  r.finalEnglish !== r.english
                  ? zhUI
                    ? "提案已拒绝；将导出经过术语表统一的原目标译文。"
                    : "Rejected proposal; the adjusted existing translation will be exported."
                  : zhUI
                    ? "提案已拒绝；保留原目标译文。"
                    : "Rejected proposal; original target translation will be retained."
                : s === "pending" && differs(r)
                  ? zhUI
                    ? "请选择接受、拒绝或编辑。"
                    : "Choose accept, reject, or edit."
                  : zhUI
                    ? "无更改提案；可接受并标记为已审核，或编辑译文。"
                    : "No translation change was proposed. Accept it as reviewed or edit the translation.";
        let actions = "";
        if (s === "unchanged")
          actions = `<button class="small good" data-act="acceptUnchanged" data-key="${esc(rowIdentity(r))}">${tr("acceptUnchanged")}</button>`;
        else if (differs(r) && s === "pending")
          actions = `<button class="small good" data-act="accept" data-key="${esc(rowIdentity(r))}">${tr("accept")}</button><button class="small" data-act="reject" data-key="${esc(rowIdentity(r))}">${tr("rejectBtn")}</button>`;
        else if (!hasProposal(r) && s === "pending")
          actions = `<button class="small good" data-act="reject" data-key="${esc(rowIdentity(r))}">${tr("keepExisting")}</button>`;
        else if (["accepted", "rejected", "edited"].includes(s))
          actions = `<button class="small" data-act="undo" data-key="${esc(rowIdentity(r))}">${tr("undo")}</button>`;
         actions += `<button class="small ${r.unable_to_translate ? "bad" : ""}" data-act="toggleUntranslatable" data-key="${esc(rowIdentity(r))}">${r.unable_to_translate ? tr("flagged") : tr("unableFlag")}</button>`;
        if (deletedAfterUpdate) actions = "";
        const reviewedClass =
          s === "accepted"
            ? " review-accepted"
            : s === "rejected"
              ? " review-rejected"
              : s === "edited"
                ? " review-edited"
                : "";
        const existingPanel = `<div class="panelwrap"${targetDirAttr}><div class="label">${esc((zhUI ? "现有 " : "EXISTING ") + targetName.toUpperCase() + " · " + (zhUI ? "原译文" : "ORIGINAL"))}</div><div class="panel edit-source"${existingPanelDirAttr} role="button" tabindex="0" title="${esc(zhUI ? "点击后从原有目标译文开始编辑" : "Click to edit starting from the original target translation")}" data-act="editOriginal" data-key="${esc(rowIdentity(r))}">${esc(existingView.text || "") || `<span class="missing">${esc(tr("emptyTarget"))}</span>`}${icuPreviewNoteHTML(existingView, rowIdentity(r))}</div><div class="edit-hint">${esc(tr("clickOriginal"))}</div></div>`;
        const proposalPanel = unchangedProposal
           ? ""
           : `<div class="panelwrap"${targetDirAttr}><div class="label">${esc(zhUI ? "CHATGPT 翻译提案" : "CHATGPT " + tr("proposal"))}</div><div class="panel proposal edit-source"${proposalPanelDirAttr} role="button" tabindex="0" title="${esc(zhUI ? "点击后从 ChatGPT 提案开始编辑" : "Click to edit starting from the ChatGPT proposal")}" data-act="editProposal" data-key="${esc(rowIdentity(r))}">${esc(proposalView.text)}${icuPreviewNoteHTML(proposalView, rowIdentity(r))}</div><div class="edit-hint">${esc(tr("clickProposal"))}</div>${warning}</div>`;
        const finalPanel = `<div class="panelwrap"${targetDirAttr}><div class="label">${esc((zhUI ? "最终" : "FINAL") + " " + targetName.toUpperCase() + " · " + tr("exportResult"))}</div><div class="panel edit-source"${finalPanelDirAttr} role="button" tabindex="0" title="${esc(zhUI ? "编辑当前最终译文" : "Edit the current final translation")}" data-act="editFinal" data-key="${esc(rowIdentity(r))}">${esc(finalView.text || "") || `<span class="missing">${esc(tr("emptyTarget"))}</span>`}${icuPreviewNoteHTML(finalView, rowIdentity(r))}</div><div class="finalnote" style="margin-top:6px">${esc(decisionText)}</div></div>`;
        const reasonLabel = r.issue_category || (zhUI ? "审核备注" : "Suggestion reason");
        return `<article class="item${reviewedClass}${unchangedProposal ? " item-unchanged-proposal" : ""}${deletedAfterUpdate ? " deleted-after-update-card" : ""}" data-row-key="${esc(rowIdentity(r))}"><div class="itemhead"><div style="min-width:0"><div class="source-line"><div class="zh"${sourcePanelDirAttr}>${esc(sourceView.text || tr("noSource"))}</div><button type="button" class="copy-source" data-act="copySource" data-key="${esc(rowIdentity(r))}" title="${esc(zhUI ? "复制显示的源文本" : `Copy displayed ${baseName} source text`)}">${esc(zhUI ? "复制源文" : `Copy ${baseName}`)}</button><button type="button" class="mobile-profile-button" data-act="showContext" data-key="${esc(rowIdentity(r))}" aria-label="${esc(zhUI ? "查看条目详情" : "View entry details")}">ⓘ</button></div><div class="key" title="Tolgee key: ${esc(r.key)} · Object ID: ${esc(r.object_id ?? "—")} · ID: ${esc(r.key_id ?? "—")}">${esc(r.key)}${r.namespace ? ` · namespace: ${esc(r.namespace)}` : ""}${r.object_id ? ` <span class="object-id-meta">· object: ${esc(r.object_id)}</span>` : ""} · ID: ${esc(r.key_id ?? "—")}</div></div><div class="chips"><span class="chip ${esc(statusClass)}">${esc(statusLabel)}</span>${deletedChip}${externalTargetChip}${keyTagChips}${addTagButton}${conf}${icuChip}${tolgeePluralChip}${icuViewButton}<span class="chip">Tolgee: ${esc(r.translation_state || "unknown")}</span></div></div>
 <div class="cols ${unchangedProposal ? "cols-unchanged" : ""}">${existingPanel}${proposalPanel}${finalPanel}</div>
 ${r.reason ? `<div class="reason reason-desktop"><b>${esc(reasonLabel)}:</b> ${esc(r.reason)}</div><details class="reason reason-mobile"><summary>${esc(reasonLabel)}</summary><div>${esc(r.reason)}</div></details>` : ""}${screenshotHTML(r)}<button type="button" class="context-mobile-button" data-act="showContext" data-key="${esc(rowIdentity(r))}">${esc(zhUI ? "查看截图和上下文" : "View screenshots & context")}</button><details class="context context-desktop"><summary>${esc(tr("context"))}</summary><div>${esc(r.context_description || "(No context description)")}

key_id: ${esc(r.key_id ?? "null")}
namespace: ${esc(r.namespace ?? "null")}
translation_state_raw: ${esc(r.translation_state_raw || "")}</div></details><div class="cardfoot"><span class="finalnote">${r.placeholderMismatch ? "Placeholder/tag mismatch flagged. " : ""}${r.clarification_needed ? "Human clarification requested. " : ""}${r.unable_to_translate ? "ChatGPT could not reliably translate this entry. " : ""}Key ${numberedRows.indexOf(r) + 1} of ${numberedRows.length}</span><div class="actions">${actions}</div></div></article>`;
      }
      function rowIdentity(r) {
        if (r.object_id != null && String(r.object_id).trim() !== "")
          return "oid:" + String(r.object_id);
        if (r.key_id != null && String(r.key_id).trim() !== "")
          return "kid:" + String(r.key_id);
        return "nk:" + String(r.namespace ?? "") + "::" + String(r.key);
      }
      function findRow(identity) {
        const exact = rows.find((r) => rowIdentity(r) === identity);
        if (exact) return exact;
        // Backward compatibility for older saved UI state that stored bare keys.
        const matches = rows.filter((r) => r.key === identity);
        return matches.length === 1 ? matches[0] : null;
      }
      function mobileDeckCompleteHTML(remaining) {
        const zh = languageConfig.toolLanguage === "zh";
        return `<div class="empty mobile-deck-complete"><b>${esc(zh ? "本组已完成" : "Deck complete")}</b>${esc(
          remaining
            ? zh
              ? `还有 ${remaining} 个条目。点击“开始下一组”继续。`
              : `${remaining} entries remain. Tap Start next deck to continue.`
            : zh
              ? "此部分的所有卡片都已处理。"
              : "Every card in this section has been handled.",
        )}</div>`;
      }
      function activeMobileDeckCard() {
        return $("list").querySelector(".item.mobile-deck-active");
      }
      function mobileDeckCardIdentity(card) {
        return card?.dataset.rowKey || card?.dataset.doubleCheckKey || "";
      }
      function decorateMobileDeckCard() {
        const list = $("list");
        const cards = [...list.querySelectorAll(":scope > .item")];
        const card = cards[0];
        if (!card) return;
        list.querySelector(".mobile-deck-stack")?.remove();
        const layerCount = Math.max(0, cards.length - 1);
        list.style.setProperty("--deck-depth", `${Math.min(layerCount, 19) * 5}px`);
        const activeHeight = Math.ceil(card.getBoundingClientRect().height);
        cards.forEach((deckCard, index) => {
          deckCard.classList.add("mobile-deck-card");
          if (index === 0) {
            deckCard.classList.add("mobile-deck-active");
            deckCard.classList.remove("mobile-deck-preloaded");
            deckCard.removeAttribute("aria-hidden");
            deckCard.removeAttribute("inert");
            deckCard.style.removeProperty("height");
            deckCard.style.removeProperty("--deck-offset");
            deckCard.style.removeProperty("--deck-scale");
            deckCard.style.removeProperty("--deck-rotation");
            deckCard.style.setProperty("--deck-z", String(cards.length + 2));
            return;
          }
          const depth = Math.min(index, 19);
          const rotation = (index % 2 ? 1 : -1) * Math.min(1.4, depth * 0.08);
          deckCard.classList.remove("mobile-deck-active");
          deckCard.classList.add("mobile-deck-preloaded");
          deckCard.setAttribute("aria-hidden", "true");
          deckCard.setAttribute("inert", "");
          deckCard.style.height = `${activeHeight}px`;
          deckCard.style.setProperty("--deck-offset", `${depth * 5}px`);
          deckCard.style.setProperty("--deck-scale", String(Math.max(0.9, 1 - depth * 0.005)));
          deckCard.style.setProperty("--deck-rotation", `${rotation}deg`);
          deckCard.style.setProperty("--deck-z", String(cards.length - index));
        });
        const zh = languageConfig.toolLanguage === "zh";
        const rejectAvailable = !doubleCheckMode && currentView === "pending";
        card.insertAdjacentHTML(
          "afterbegin",
          `<div class="mobile-swipe-overlay accept">${esc(doubleCheckMode ? (zh ? "标记已检查" : "CHECKED") : zh ? "接受" : "ACCEPT")}</div><div class="mobile-swipe-overlay reject${rejectAvailable ? "" : " disabled"}">${esc(rejectAvailable ? (zh ? "拒绝" : "REJECT") : zh ? "不可用" : "NOT USED")}</div>`,
        );
      }
      function mobileSwipeDirection(dx, dy, threshold = 0) {
        const ax = Math.abs(dx),
          ay = Math.abs(dy);
        if (ax < threshold || ax <= ay * 1.15) return "";
        return dx > 0 ? "right" : "left";
      }
      function resetMobileDeckCardVisual(card) {
        if (!card) return;
        card.style.removeProperty("transform");
        card.style.removeProperty("transition");
        card.classList.remove("is-dragging");
        card
          .querySelectorAll(".mobile-swipe-overlay")
          .forEach((overlay) => overlay.classList.remove("visible"));
      }
      function throwMobileDeckCard(card, direction) {
        if (!card) return Promise.resolve();
        const horizontal = Math.max(window.innerWidth * 1.35, 520);
        const vertical = Math.max(window.innerHeight * 0.9, 640);
        const transforms = {
          right: `translate3d(${horizontal}px, -28px, 0) rotate(24deg)`,
          left: `translate3d(${-horizontal}px, -28px, 0) rotate(-24deg)`,
          down: `translate3d(0, ${vertical}px, 0) rotate(8deg) scale(.94)`,
          up: `translate3d(0, ${-vertical}px, 0) rotate(-7deg) scale(.94)`,
        };
        card.classList.remove("is-dragging");
        card.classList.add("is-throwing");
        card.style.transition =
          "transform 320ms cubic-bezier(.22,.82,.32,1), opacity 260ms ease";
        card.style.transform = transforms[direction] || transforms.right;
        card.style.opacity = "0";
        return new Promise((resolve) => window.setTimeout(resolve, 330));
      }
      function beginMobileDeckGesture(event) {
        if (!mobileDeckEnabled() || mobileDeckGesture) return;
        const card = event.target.closest(".mobile-deck-active");
        if (!card) return;
        const interactive = event.target.closest(
          "button,input,select,textarea,a,summary,details,label,[contenteditable='true']",
        );
        if (interactive) return;
        mobileDeckGesture = {
          pointerId: event.pointerId,
          card,
          startX: event.clientX,
          startY: event.clientY,
          dx: 0,
          dy: 0,
        };
        card.classList.add("is-dragging");
        try {
          card.setPointerCapture(event.pointerId);
        } catch (_) {}
      }
      function moveMobileDeckGesture(event) {
        const gesture = mobileDeckGesture;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        gesture.dx = event.clientX - gesture.startX;
        gesture.dy = event.clientY - gesture.startY;
        if (Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) < 4) return;
        if (Math.abs(gesture.dx) <= Math.abs(gesture.dy) * 1.15) return;
        event.preventDefault();
        const angle = Math.max(-8, Math.min(8, gesture.dx / 24));
        gesture.card.style.transform = `translate3d(${gesture.dx}px, ${Math.min(18, Math.abs(gesture.dx) * 0.04)}px, 0) rotate(${angle}deg)`;
        const direction = mobileSwipeDirection(gesture.dx, gesture.dy, 24);
        const className = {
          right: "accept",
          left: "reject",
        }[direction];
        gesture.card
          .querySelectorAll(".mobile-swipe-overlay")
          .forEach((overlay) =>
            overlay.classList.toggle(
              "visible",
              Boolean(className && overlay.classList.contains(className)),
            ),
          );
      }
      async function finishMobileDeckGesture(event) {
        const gesture = mobileDeckGesture;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        mobileDeckGesture = null;
        const direction = mobileSwipeDirection(gesture.dx, gesture.dy, 80);
        const identity = mobileDeckCardIdentity(gesture.card);
        const previousTop = gesture.card.getBoundingClientRect().top;
        if (!direction || !identity) {
          resetMobileDeckCardVisual(gesture.card);
          return;
        }
        suppressMobileDeckClickUntil = Date.now() + 450;
        if (direction === "left") {
          if (doubleCheckMode || currentView === "unchanged") {
            resetMobileDeckCardVisual(gesture.card);
            notify(
              languageConfig.toolLanguage === "zh"
                ? "此列表没有拒绝操作。向右确认，或使用卡组按钮暂时跳过/标记为无法翻译。"
                : "Reject is not used in this list. Swipe right to confirm, or use the deck buttons to skip or mark Unable.",
              5000,
            );
            return;
          }
          await throwMobileDeckCard(gesture.card, direction);
          await act(identity, "reject");
          restoreMobileCardViewport(previousTop);
          return;
        }
        await throwMobileDeckCard(gesture.card, direction);
        await act(
          identity,
          doubleCheckMode
            ? "doubleCheckToggle"
            : currentView === "unchanged"
              ? "acceptUnchanged"
              : "accept",
        );
        if (gesture.card.isConnected) {
          resetMobileDeckCardVisual(gesture.card);
          render();
        }
        restoreMobileCardViewport(previousTop);
      }
      function restoreMobileCardViewport(previousTop) {
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(() => {
            const nextCard = activeMobileDeckCard();
            if (!nextCard) return;
            const delta = nextCard.getBoundingClientRect().top - previousTop;
            if (Math.abs(delta) > 1)
              window.scrollBy({ top: delta, left: 0, behavior: "auto" });
          }),
        );
      }
      async function copyText(value) {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(value);
          return;
        }
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw Error("Copy failed");
      }
      function proposalReplacementPreview() {
        const find = $("replaceFind").value;
        const replacement = $("replaceWith").value;
        const scope = $("replaceScope").value;
        const reviewRows = rows.filter(isReviewableRow);
        const icuSkippedRows = find
          ? reviewRows.filter((row) => {
              const proposalMatch =
                hasProposal(row) && row.proposal.includes(find);
              const finalMatch =
                scope === "all" &&
                ["accepted", "edited", "rejected"].includes(statusOf(row)) &&
                finalEnglish(row).includes(find);
              return (
                (proposalMatch || finalMatch) &&
                [row.proposal, finalEnglish(row)].some(looksLikeIcuRule)
              );
            })
          : [];
        const proposalMatchingRows = find
          ? reviewRows.filter(
              (row) =>
                hasProposal(row) &&
                row.proposal.includes(find) &&
                !looksLikeIcuRule(row.proposal),
            )
          : [];
        const finalMatchingRows =
          find && scope === "all"
            ? reviewRows.filter(
                (row) =>
                  ["accepted", "edited", "rejected"].includes(
                    statusOf(row),
                  ) &&
                  finalEnglish(row).includes(find) &&
                  !looksLikeIcuRule(finalEnglish(row)),
              )
            : [];
        const matchingRows = [
          ...new Set([...proposalMatchingRows, ...finalMatchingRows]),
        ];
        const affectedRows =
          scope === "all"
            ? matchingRows
            : proposalMatchingRows.filter(
                (row) => statusOf(row) === "pending",
              );
        const skippedRows = proposalMatchingRows.filter(
          (row) => !affectedRows.includes(row),
        );
        const decidedRows = affectedRows.filter((row) =>
          ["accepted", "rejected", "edited"].includes(statusOf(row)),
        );
        const decidedFinalRows = affectedRows.filter((row) =>
          ["accepted", "edited", "rejected"].includes(statusOf(row)),
        );
        const affectedProposalRows = affectedRows.filter(
          (row) => hasProposal(row) && row.proposal.includes(find),
        );
        const finalAffectedRows =
          scope === "all"
            ? decidedFinalRows.filter((row) =>
                finalEnglish(row).includes(find),
              )
            : [];
        const proposalOccurrences = affectedProposalRows.reduce(
          (total, row) => total + row.proposal.split(find).length - 1,
          0,
        );
        const finalOccurrences = finalAffectedRows.reduce(
          (total, row) => total + finalEnglish(row).split(find).length - 1,
          0,
        );
        const occurrences = proposalOccurrences + finalOccurrences;
        const preview = $("replacePreview");
        const applyButton = $("applyTermReplacement");
        const zh = languageConfig.toolLanguage === "zh";
        if (!rows.length) {
          preview.className = "replace-preview warning";
          preview.textContent = zh
            ? "请先导入项目和提案。"
            : "Import a project and proposal file first.";
          applyButton.disabled = true;
        } else if (!find) {
          preview.className = "replace-preview";
          preview.textContent = zh
            ? "输入术语以预览受影响的条目。"
            : "Enter a term to preview affected entries.";
          applyButton.disabled = true;
        } else if (!matchingRows.length && icuSkippedRows.length) {
          preview.className = "replace-preview warning";
          preview.textContent = zh
            ? `有 ${icuSkippedRows.length} 个匹配的 ICU 条目受到保护。请在 ICU 编辑器中手动更改分支文本。`
            : `${icuSkippedRows.length} matching ICU entr${icuSkippedRows.length === 1 ? "y is" : "ies are"} protected. Edit branch text manually in the ICU editor.`;
          applyButton.disabled = true;
        } else if (!matchingRows.length) {
          preview.className = "replace-preview warning";
          preview.textContent = zh
            ? "当前范围内没有此精确术语。"
            : "No current proposal or eligible final translation contains this exact term.";
          applyButton.disabled = true;
        } else if (find === replacement) {
          preview.className = "replace-preview warning";
          preview.textContent = zh
            ? "查找术语与替换术语相同。"
            : "The find and replacement terms are identical.";
          applyButton.disabled = true;
        } else if (!affectedRows.length) {
          preview.className = "replace-preview warning";
          preview.textContent = zh
            ? `${matchingRows.length} 条匹配提案不在“仅待审核”范围内。请选择包含已决定条目的范围以更改它们。`
            : `${matchingRows.length} matching proposal${matchingRows.length === 1 ? " is" : "s are"} outside the pending-only scope. Select the scope that includes decided entries to change them.`;
          applyButton.disabled = true;
        } else {
          preview.className = "replace-preview ok";
          preview.textContent = zh
            ? `${affectedRows.length} 个条目将被更改：提案中 ${proposalOccurrences} 处精确匹配${finalOccurrences ? `，以及 ${finalAffectedRows.length} 条已决定的最终译文中 ${finalOccurrences} 处精确匹配` : ""}。${skippedRows.length ? ` ${skippedRows.length} 条非待审核提案因当前范围而跳过。` : ""}审核决定不会更改。`
            : `${affectedRows.length} entr${affectedRows.length === 1 ? "y" : "ies"} will change: ${proposalOccurrences} exact proposal occurrence${proposalOccurrences === 1 ? "" : "s"}${finalOccurrences ? ` and ${finalOccurrences} occurrence${finalOccurrences === 1 ? "" : "s"} in ${finalAffectedRows.length} decided final translation${finalAffectedRows.length === 1 ? "" : "s"}` : ""}.${skippedRows.length ? ` ${skippedRows.length} non-pending proposal${skippedRows.length === 1 ? " is" : "s are"} skipped by the current scope.` : ""}${icuSkippedRows.length ? ` ${icuSkippedRows.length} ICU entr${icuSkippedRows.length === 1 ? "y is" : "ies are"} protected and must be edited manually.` : ""} Review decisions will not change.`;
          applyButton.disabled = false;
        }
        return {
          find,
          replacement,
          scope,
          matchingRows,
          affectedRows,
          skippedRows,
          decidedRows,
          decidedFinalRows,
          affectedProposalRows,
          finalAffectedRows,
          proposalOccurrences,
          finalOccurrences,
          occurrences,
          icuSkippedRows,
        };
      }
      function renderReplacementGlossary() {
        const targetLanguage = currentGlossaryLanguage();
        const entries = replacementGlossary.filter(
          (entry) => entry.target_language === targetLanguage,
        );
        const list = $("glossaryList");
        if (!list) return;
        list.innerHTML = entries.length
          ? entries
              .map(
                (entry) =>
                  `<div class="glossary-entry"><span class="glossary-term" dir="auto">${esc(entry.source_term)}</span><span aria-hidden="true">→</span><span class="glossary-term" dir="auto">${esc(entry.replacement_term)}</span><span class="glossary-meta">${languageConfig.toolLanguage === "zh" ? `已应用 ${entry.application_count} 次 · 共更改 ${entry.total_occurrences_changed} 处` : `Applied ${entry.application_count} time${entry.application_count === 1 ? "" : "s"} · ${entry.total_occurrences_changed} recorded occurrence${entry.total_occurrences_changed === 1 ? "" : "s"} changed`}</span></div>`,
              )
              .join("")
          : `<div class="glossary-empty">${languageConfig.toolLanguage === "zh" ? "当前目标语言尚无已保存规则。" : "No saved rules for the current target language."}</div>`;
        const downloadButton = $("downloadGlossaryJson");
        if (downloadButton)
          downloadButton.disabled = replacementGlossary.length === 0;
      }
      function exportReplacementGlossary() {
        const rules = normalizeReplacementGlossary(replacementGlossary);
        if (!rules.length) {
          notify(
            languageConfig.toolLanguage === "zh"
              ? "还没有可下载的术语规则。"
              : "There are no saved glossary rules to download.",
          );
          return;
        }
        const languages = [...
          new Set(rules.map((entry) => entry.target_language)),
        ].sort();
        const payload = {
          schema_version: 1,
          glossary_type: "target_term_replacement_rules",
          exported_at: new Date().toISOString(),
          current_target_language: currentGlossaryLanguage(),
          language_count: languages.length,
          rule_count: rules.length,
          languages,
          rules,
        };
        download(
          "ulearning_translation_replacement_glossary.json",
          JSON.stringify(payload, null, 2),
        );
        notify(
          languageConfig.toolLanguage === "zh"
            ? `已下载 ${rules.length} 条术语规则（${languages.length} 种目标语言）。`
            : `Glossary JSON downloaded with ${rules.length} rule${rules.length === 1 ? "" : "s"} across ${languages.length} target language${languages.length === 1 ? "" : "s"}.`,
          6000,
        );
      }
      function openTermReplacement() {
        $("replaceFind").value = "";
        $("replaceWith").value = "";
        $("replaceScope").value = "pending";
        applyToolLanguage();
        proposalReplacementPreview();
        renderReplacementGlossary();
        $("replaceTermsModal").classList.add("open");
        requestAnimationFrame(() => $("replaceFind").focus());
      }
      function applyTermReplacement() {
        const preview = proposalReplacementPreview();
        if (
          !preview.find ||
          !preview.affectedRows.length ||
          preview.find === preview.replacement
        )
          return;
        const zh = languageConfig.toolLanguage === "zh";
        const message = zh
          ? `替换 ${preview.affectedRows.length} 个条目中的精确匹配？这将更改提案中的 ${preview.proposalOccurrences} 处${preview.finalOccurrences ? `，以及已决定的最终译文中的 ${preview.finalOccurrences} 处` : ""}。${preview.decidedRows.length ? `其中包含 ${preview.decidedRows.length} 个已决定条目。` : ""}所有审核决定不会更改。`
          : `Replace exact matches across ${preview.affectedRows.length} entr${preview.affectedRows.length === 1 ? "y" : "ies"}? This will change ${preview.proposalOccurrences} proposal occurrence${preview.proposalOccurrences === 1 ? "" : "s"}${preview.finalOccurrences ? ` and ${preview.finalOccurrences} decided final occurrence${preview.finalOccurrences === 1 ? "" : "s"}` : ""}.${preview.decidedRows.length ? ` This includes ${preview.decidedRows.length} decided entr${preview.decidedRows.length === 1 ? "y" : "ies"}.` : ""} All review decisions will remain unchanged.`;
        if (!confirm(message)) return;
        preview.affectedRows.forEach((row) => {
          if (
            preview.scope === "all" &&
            ["accepted", "edited", "rejected"].includes(statusOf(row))
          ) {
            row.finalEnglish = finalEnglish(row)
              .split(preview.find)
              .join(preview.replacement);
          }
          if (hasProposal(row))
            row.proposal = row.proposal
              .split(preview.find)
              .join(preview.replacement);
          checkPlaceholders(row);
        });
        recordReplacementRule(
          preview.find,
          preview.replacement,
          preview.occurrences,
          preview.affectedRows.length,
        );
        $("replaceTermsModal").classList.remove("open");
        render();
        persist();
        notify(
          zh
            ? `已更改 ${preview.affectedRows.length} 个条目中的 ${preview.occurrences} 处，并保存术语规则。`
            : `${preview.occurrences} occurrence${preview.occurrences === 1 ? "" : "s"} replaced across ${preview.affectedRows.length} entr${preview.affectedRows.length === 1 ? "y" : "ies"}; glossary rule saved.`,
        );
      }
      function clearAttentionState(r) {
        r.unable_to_translate = false;
        r.clarification_needed = false;
        r.attentionAt = null;
      }
      function recordReviewDecision(r, action, { timestamp = new Date().toISOString(), icuCheck } = {}) {
        clearAttentionState(r);
        r.decision = action === "reject" ? "rejected" : "accepted";
        r.decisionAt = timestamp;
        r.finalEnglish = action === "accept" ? r.proposal
          : action === "acceptExisting" ? r.english : undefined;
        r.pluralModeRequest = null;
        r.editedFrom = null;
        r.editedText = null;
        markReviewed(r);
        if (action === "accept") checkPlaceholders(r, icuCheck);
      }
      function decisionSnapshot(r) {
        return {
          decision: r.decision,
          decisionAt: r.decisionAt,
          finalEnglish: r.finalEnglish,
          pluralModeRequest: r.pluralModeRequest,
          translation_state: r.translation_state,
          translation_state_raw: r.translation_state_raw,
          unable_to_translate: r.unable_to_translate,
          clarification_needed: r.clarification_needed,
          attentionAt: r.attentionAt,
          proposal: r.proposal,
          placeholderMismatch: r.placeholderMismatch,
          icuProposal: r.icuProposal,
          icuProposalError: r.icuProposalError,
          editedFrom: r.editedFrom,
          editedText: r.editedText,
          doubleChecked: r.doubleChecked === true,
          doubleCheckEdited: r.doubleCheckEdited === true,
          doubleCheckEditedAt: r.doubleCheckEditedAt,
        };
      }
      function restoreDecisionSnapshot(r, snapshot) {
        Object.assign(r, snapshot);
        restoreRowToMobileDeck(r);
        render();
        persist();
      }
      function renderChinaOnlyPanel(tagged, undecided) {
        const zh = languageConfig.toolLanguage === "zh";
        const count = undecided.length;
        const flagged = tagged.filter(hasAttentionState).length;
        const missing = undecided.filter((r) => !hasProposal(r)).length;
        let summary = zh
          ? `所有分段共 ${count} 条待审核。全部忽略将保留现有译文并移至“已拒绝”。全部应用将采用可用的 ChatGPT 提案并移至“已接受 / 已编辑”。`
          : `${count} awaiting review across all parts. Ignore all keeps current translations and moves the keys to Rejected. Apply all uses available ChatGPT suggestions and moves the keys to Accepted / edited.`;
        if (!tagged.length) summary = zh
          ? "没有可审核的“仅限中国”键。"
          : "No China Only keys in this project are available to review.";
        else if (!count) summary = flagged ? "" : zh
          ? `已完成所有 ${tagged.length} 条“仅限中国”键的审核。`
          : "All China Only keys have been reviewed.";
        if (missing) summary += zh
          ? ` 其中 ${missing} 条没有提案，应用时保留现有译文。`
          : ` Keys without a suggestion (${missing}) keep their current translation either way.`;
        if (flagged) summary += zh
          ? ` 另有 ${flagged} 条已标记，请在“${tr("attentionGroup")}”中单独审核。`
          : ` Review flagged keys separately under Attention (${flagged}).`;
        $("chinaOnlyPanel").classList.toggle("is-empty", !count);
        $("chinaOnlySummary").textContent = summary.trim();
        $("ignoreChinaOnly").disabled = !count;
        $("applyChinaOnly").disabled = !count;
      }
      function reviewChinaOnly(apply) {
        if (doubleCheckMode || currentView !== "chinaOnly" || !tolgee) return;
        // Recheck the tag and access on the actual workspace. Search, paging and
        // the 500-key part selector only affect what is displayed.
        const candidates = rows.filter(isChinaOnlyRow).filter(awaitingChinaOnlyDecision);
        const zh = languageConfig.toolLanguage === "zh";
        const changes = [];
        let invalid = 0, warnings = 0, missing = 0;
        for (const row of candidates) {
          let action = "reject";
          if (apply) {
            if (!hasProposal(row)) {
              action = "acceptExisting";
              missing++;
            } else {
              action = isUnchangedProposal(row) ? "acceptUnchanged" : "accept";
            }
          }
          const icuCheck = action === "accept" ? validateIcuTranslation(row, row.proposal) : null;
          if (icuCheck) {
            if (icuCheck.isIcu && !icuCheck.valid) {
              invalid++;
              continue;
            }
            if (row.proposalSourceMismatch || row.proposalExistingMismatch || checkPlaceholders({ ...row }, icuCheck))
              warnings++;
          }
          changes.push({ row, action, icuCheck });
        }
        const count = changes.length;
        const skipped = invalid
          ? zh ? `\n${invalid} 条 ICU 提案无效，已跳过，请单独审核。`
               : `\nSkipped ${invalid} invalid ICU proposals. Review them individually.`
          : "";
        if (!count) {
          if (skipped) notify(skipped.trim(), 7000);
          return;
        }
        const destination = tr(apply ? "accepted" : "rejected");
        let message = apply
          ? zh ? `应用可用的 ChatGPT 提案并将 ${count} 条“仅限中国”键移至“${destination}”？`
               : `Apply available ChatGPT suggestions and move ${count} China Only keys to ${destination}?`
          : zh ? `保留现有译文并将 ${count} 条“仅限中国”键移至“${destination}”？`
               : `Keep current translations and move ${count} China Only keys to ${destination}?`;
        if (missing) message += zh ? `\n${missing} 条没有提案，将保留现有译文。`
                                   : `\nKeys without a suggestion (${missing}) will keep their current translation.`;
        message += zh ? "\n包括所有分页、分段及被筛选隐藏的条目。"
                      : "\nThis includes every page and part, even keys hidden by search or filters.";
        if (warnings) message += zh ? `\n${warnings} 条提案有源文、译文或占位符不匹配的警告。`
                                    : `\n${warnings} proposals have source, translation or placeholder warnings.`;
        if (!confirm(message + skipped)) return;
        const session = cloudSession;
        const workspaceRows = rows;
        const timestamp = new Date().toISOString();
        for (const change of changes) {
          change.before = decisionSnapshot(change.row);
          recordReviewDecision(change.row, change.action, { timestamp, icuCheck: change.icuCheck });
        }
        render();
        persist();
        notify(
          (zh ? `已将 ${count} 条“仅限中国”键移至“${destination}”。`
              : `Moved ${count} China Only keys to ${destination}.`) + skipped,
          10000,
          () => {
            if (session !== cloudSession || workspaceRows !== rows || doubleCheckMode) return;
            for (const { row, before } of changes) {
              if (row.decisionAt === timestamp && isChinaOnlyRow(row)) Object.assign(row, before);
            }
            render();
            persist();
            notify(zh ? "已撤销批量审核。" : "China Only review undone.");
          },
        );
      }
      $("ignoreChinaOnly").onclick = () => reviewChinaOnly(false);
      $("applyChinaOnly").onclick = () => reviewChinaOnly(true);
      function renderContextProfileImage() {
        const row = findRow(activeContextProfileKey);
        const screenshotIndex =
          activeContextProfileIndexes[activeContextProfilePosition];
        const screenshot = row?.screenshots?.[screenshotIndex];
        const gallery = $("contextProfileGallery");
        const loading = $("contextProfileLoading");
        const noScreenshot = $("contextProfileNoScreenshot");
        const imageUrl = screenshotImageUrl(screenshot);
        if (!gallery || !imageUrl) {
          if (gallery) gallery.hidden = true;
          if (loading) loading.hidden = true;
          if (noScreenshot) {
            noScreenshot.textContent = noScreenshotMessage();
            noScreenshot.hidden = false;
          }
          return;
        }
        gallery.hidden = false;
        if (noScreenshot) noScreenshot.hidden = true;
        const image = $("contextProfileImage");
        if (loading) loading.hidden = false;
        image.classList.add("is-loading");
        image.onload = () => {
          image.classList.remove("is-loading");
          if (loading) loading.hidden = true;
          gallery.hidden = false;
          if (noScreenshot) noScreenshot.hidden = true;
        };
        image.onerror = () => {
          image.onerror = null;
          image.classList.remove("is-loading");
          if (loading) loading.hidden = true;
          image.removeAttribute("src");
          gallery.hidden = true;
          if (noScreenshot) {
            noScreenshot.textContent = noScreenshotMessage();
            noScreenshot.hidden = false;
          }
        };
        image.src = imageUrl;
        image.alt =
          screenshot.original_text || screenshot.filename || "Entry screenshot";
        $("contextProfileCounter").textContent =
          `${activeContextProfilePosition + 1} / ${activeContextProfileIndexes.length}`;
        $("previousContextProfileImage").disabled =
          activeContextProfilePosition === 0;
        $("nextContextProfileImage").disabled =
          activeContextProfilePosition === activeContextProfileIndexes.length - 1;
      }
      function navigateContextProfileImage(offset) {
        const next = activeContextProfilePosition + offset;
        if (next < 0 || next >= activeContextProfileIndexes.length) return;
        activeContextProfilePosition = next;
        renderContextProfileImage();
      }
      function openContextModalForRow(row, requestedScreenshotIndex = null) {
        if (!row) return;
        const zh = languageConfig.toolLanguage === "zh";
        $("contextModalTitle").textContent = zh ? "条目详情" : "Entry details";
        $("contextProfileBioTitle").textContent = zh ? "上下文" : "Context";
        $("contextModalText").textContent =
          row.context_description || (zh ? "没有上下文说明。" : "No context description.");
        $("contextModalMeta").textContent = [
          row.key ? `${zh ? "键名" : "Key"}: ${row.key}` : "",
          row.namespace ? `${zh ? "命名空间" : "Namespace"}: ${row.namespace}` : "",
          row.key_id != null ? `${zh ? "键 ID" : "Key ID"}: ${row.key_id}` : "",
          row.translation_state_raw
            ? `${zh ? "Tolgee 状态" : "Tolgee state"}: ${row.translation_state_raw}`
            : "",
        ]
          .filter(Boolean)
          .join("\n");
        activeContextProfileKey = rowIdentity(row);
        activeContextProfileIndexes = (row.screenshots || [])
          .map((screenshot, index) =>
            screenshotImageUrl(screenshot) ? index : null,
          )
          .filter((index) => index != null);
        const requestedPosition = activeContextProfileIndexes.indexOf(
          Number(requestedScreenshotIndex),
        );
        activeContextProfilePosition = requestedPosition >= 0 ? requestedPosition : 0;
        renderContextProfileImage();
        $("closeContextModalBottom").textContent = zh ? "关闭" : "Close";
        $("contextModal").classList.add("open");
      }
      function closeContextModal() {
        $("contextModal").classList.remove("open");
        $("contextProfileGallery").hidden = true;
        $("contextProfileImage").removeAttribute("src");
        $("contextProfileImage").classList.remove("is-loading");
        $("contextProfileLoading").hidden = true;
        activeContextProfileKey = null;
        activeContextProfileIndexes = [];
        activeContextProfilePosition = 0;
      }

      async function act(key, action) {
        const r = findRow(key);
        if (!r || isPendingDeletion(r)) return;
        if (action === "addReviewTag") {
          if (!isAdminUser()) return;
          const selected = String(
            prompt(
              languageConfig.toolLanguage === "zh"
                ? "输入要添加的 Tolgee 标签名称："
                : "Enter the new Tolgee tag name:",
              "",
            ) ?? "",
          ).trim();
          if (!selected) return;
          if (normalizeKeyTags(r.tags).some(
            (tag) => normalizedTagName(tag.name) === normalizedTagName(selected),
          )) {
            notify(
              languageConfig.toolLanguage === "zh"
                ? "此键已经有这个标签。"
                : "This key already has that tag.",
            );
            return;
          }
          r.tags = normalizeKeyTags([...(r.tags || []), { id: null, name: selected }]);
          const keyId = String(r.key_id ?? "").trim();
          [originalTolgeeJson, tolgee].forEach((document) => {
            const entry = tagMetadataTranslations(document).find(
              (candidate) => String(candidate?.key_id ?? "").trim() === keyId,
            );
            if (entry) entry.tags = clone(r.tags);
          });
          if (isPendingDeletion(r)) syncProject();
          render();
          await persist();
          notify(
            `${selected} ${languageConfig.toolLanguage === "zh" ? "已添加；最终导出将包含此标签。" : "added. The final export will include this tag."}`,
            6000,
          );
          return;
        }
        if (action === "showContext") {
          openContextModalForRow(r);
          return;
        }
        if (action === "toggleIcuView") {
          if (icuRawVisible.has(key)) icuRawVisible.delete(key);
          else icuRawVisible.add(key);
          render();
          return;
        }
        if (
          isDeletedAfterUpdate(r) &&
          !["copySource", "showScreenshot"].includes(action)
        ) {
          notify(
            languageConfig.toolLanguage === "zh"
              ? "此键已在项目更新后归档；其审核历史为只读。"
              : "This key was archived after the project update. Its review history is read-only.",
          );
          return;
        }
        if (action === "doubleCheckToggle") {
          if (!r.doubleChecked) {
            clearAttentionState(r);
          }
          r.doubleChecked = !r.doubleChecked;
          notify(
            r.doubleChecked
              ? (languageConfig.toolLanguage === "zh" ? "已标记为复核完成。" : "Marked as checked.")
              : (languageConfig.toolLanguage === "zh" ? "已返回待复核。" : "Returned to the to-be-checked list."),
          );
          render();
          persist();
          return;
        }
        if (action === "copySource") {
          const previewValues = rowIcuPreviewValues(r);
          const displayedSource = cardIcuView(
            r.chinese,
            icuRawVisible.has(rowIdentity(r)),
            previewValues,
            "base",
          ).text;
          copyText(displayedSource || "").then(
            () =>
              notify(
                languageConfig.toolLanguage === "zh"
                  ? "已复制源文本。"
                  : `${languageLabel(languageConfig.baseCode)} source text copied.`,
              ),
            () =>
              notify(
                languageConfig.toolLanguage === "zh"
                  ? "无法复制源文本。"
                  : "Could not copy the source text.",
              ),
          );
          return;
        }
        if (action === "toggleUntranslatable") {
          const enabling = !r.unable_to_translate;
          r.unable_to_translate = enabling;
          if (enabling) {
            r.clarification_needed = false;
            r.decision = differs(r) ? "pending" : "unchanged";
            r.decisionAt = null;
            r.finalEnglish = undefined;
            r.pluralModeRequest = null;
            r.editedFrom = null;
            r.editedText = null;
            r.doubleChecked = false;
            r.doubleCheckEdited = false;
            r.doubleCheckEditedAt = null;
            restoreOriginalTranslationState(r);
          }
          r.attentionAt = r.unable_to_translate
            ? new Date().toISOString()
            : null;
          notify(
            r.unable_to_translate
              ? "Flagged as unable to translate."
              : "Unable-to-translate flag removed.",
          );
          render();
          persist();
          return;
        } else if (action === "acceptUnchanged") {
          if (!isUnchangedProposal(r)) return;
          const before = decisionSnapshot(r);
          recordReviewDecision(r, action);
          notify(
            isChinaOnlyRow(r)
              ? languageConfig.toolLanguage === "zh" ? "原译文已移至“已接受 / 已编辑”。" : "Existing translation moved to Accepted / edited."
              : languageConfig.toolLanguage === "zh"
                ? "已接受原有译文，并移至“已检查的未更改提案”。"
                : "Existing translation accepted and moved to Checked unchanged proposals.",
            3000,
            async () => {
              restoreDecisionSnapshot(r, before);
              notify(languageConfig.toolLanguage === "zh" ? "已撤销接受。" : "Acceptance undone.");
            },
          );
        } else if (action === "accept") {
          if (!hasProposal(r)) {
            notify(tr("noProposal"));
            return;
          }
          const icuCheck = validateIcuTranslation(r, r.proposal);
          if (icuCheck.isIcu && !icuCheck.valid) {
            notify(`Cannot accept this ICU proposal: ${icuCheck.error}`, 7000);
            return;
          }
          const before = decisionSnapshot(r);
          recordReviewDecision(r, action, { icuCheck });
          notify(
            languageConfig.toolLanguage === "zh"
              ? "已接受提案，并移至“已接受 / 已编辑”。"
              : "Proposal accepted and moved to Accepted / edited.",
            3000,
            async () => {
              restoreDecisionSnapshot(r, before);
              notify(languageConfig.toolLanguage === "zh" ? "已撤销接受。" : "Acceptance undone.");
            },
          );
        } else if (action === "reject") {
          const before = decisionSnapshot(r);
          recordReviewDecision(r, action);
          notify(
            !hasProposal(r)
              ? languageConfig.toolLanguage === "zh" ? "已保留现有译文。" : "Kept the existing translation."
              : languageConfig.toolLanguage === "zh"
              ? "已拒绝提案，并移至“已拒绝”。"
              : "Proposal rejected and moved to Rejected.",
            3000,
            async () => {
              restoreDecisionSnapshot(r, before);
              notify(languageConfig.toolLanguage === "zh" ? "已撤销拒绝。" : "Rejection undone.");
            },
          );
        } else if (action === "undo") {
          r.decision = differs(r) ? "pending" : "unchanged";
          r.decisionAt = null;
          r.finalEnglish = undefined;
          r.pluralModeRequest = null;
          r.editedFrom = null;
          r.editedText = null;
          restoreOriginalTranslationState(r);
          notify(
            isChinaOnlyRow(r)
              ? languageConfig.toolLanguage === "zh" ? "已撤销决定，请在“仅限中国”中继续审核。" : "Decision undone. Review this key in China Only."
              : languageConfig.toolLanguage === "zh" ? "已撤销审核决定。" : "Review decision undone.",
          );
        } else if (
          ["edit", "editFinal", "editProposal", "editOriginal", "doubleCheckEdit"].includes(
            action,
          )
        ) {
          activeEditKey = key;
          activeEditSource = action;
          activePluralModeDraft =
            r._originalIsPlural === true ||
            normalizedPluralModeRequest(r.pluralModeRequest) != null;
          $("editMeta").textContent =
            `${languageConfig.toolLanguage === "zh" ? "键名" : "Key"}: ${r.key} · ${languageLabel(languageConfig.baseCode)}: ${r.chinese}`;
          let seed =
            action === "editFinal" || action === "doubleCheckEdit"
              ? finalEnglish(r)
              : action === "editProposal"
              ? hasProposal(r)
                ? r.proposal
                : r.english
              : action === "editOriginal"
                ? r.english
                : r.decision === "edited"
                  ? (r.finalEnglish ?? r.proposal ?? r.english)
                  : r.decision === "accepted"
                    ? r.proposal
                    : r.english;
          $("editText").value = seed;
          activeIcuToolsExpanded = looksLikeIcuRule(seed);
          updateIcuToolsVisibility();
          let targetAnalysis = { arguments: {}, rules: [] };
          try {
            targetAnalysis = ICU.analyze(String(seed ?? ""), icuLocale("target"));
          } catch {}
          const targetVariables = Object.keys(targetAnalysis.arguments || {});
          const managedVariables = new Set(
            (targetAnalysis.rules || []).map((rule) => rule.variable),
          );
          const previewVariables = [...new Set(targetVariables)];
          const suggestedVariable =
            targetVariables.find((name) => !managedVariables.has(name)) ||
            targetVariables[0] ||
            previewVariables[0] ||
            "count";
          $("icuVariableName").value = suggestedVariable;
          $("icuTestValues").value = JSON.stringify(
            Object.fromEntries(
              (previewVariables.length
                ? previewVariables
                : [suggestedVariable]
              ).map((name) => [name, 1]),
            ),
          );
          renderIcuPreviewValueFields($("editText").value);
          applyIcuEditorDirection();
          showPlaceholderWarning(r, $("editText").value);
          renderIcuBranchEditor(r, $("editText").value);
          $("editModal").classList.add("open");
          return;
        }
        page = Math.max(1, page);
        render();
        persist();
      }
      function showPlaceholderWarning(r, value) {
        const icuCheck = validateIcuTranslation(r, value);
        const badge = $("icuStatusBadge");
        const result = $("icuValidationResult");
        badge.className = `icu-badge${icuCheck.isIcu ? icuCheck.valid ? " valid" : " invalid" : ""}`;
        badge.textContent = icuCheck.isIcu
          ? icuCheck.valid
            ? "Valid ICU"
            : "Invalid ICU"
          : "Simple text";
        result.className = `icu-result${icuCheck.isIcu ? icuCheck.valid ? " valid" : " invalid" : ""}`;
        result.textContent = icuCheck.isIcu
          ? icuCheck.valid
            ? `Valid ICU message. ${icuCheck.analysis.rules.length} rule${icuCheck.analysis.rules.length === 1 ? "" : "s"}: ${icuCheck.analysis.rules.map((rule) => `${rule.variable} (${rule.type})`).join(", ")}.`
            : `ICU error: ${icuCheck.error}`
          : "This translation does not contain an ICU rule.";
        $("saveEdit").disabled = icuCheck.isIcu && !icuCheck.valid;
        refreshTolgeePluralControl(r, value);
        if (icuCheck.isIcu) {
          $("placeholderWarning").innerHTML = "";
          return icuCheck;
        }
        const before = placeholders(r.english),
          after = placeholders(value);
        $("placeholderWarning").innerHTML = sameArray(before, after)
          ? ""
          : `<div class="placeholder-warning">⚠ Placeholder/tag difference from original English. Original: ${esc(before.join(" · ") || "(none)")}; edited: ${esc(after.join(" · ") || "(none)")}. Save only if intentional.</div>`;
        return icuCheck;
      }
      function updateIcuToolsVisibility() {
        const panel = $("icuToolsPanel");
        const trigger = $("toggleIcuTools");
        if (!panel || !trigger) return;
        const expanded = !!activeIcuToolsExpanded;
        panel.classList.toggle("hidden", !expanded);
        trigger.setAttribute("aria-expanded", String(expanded));
        trigger.textContent = expanded
          ? languageConfig.toolLanguage === "zh"
            ? "隐藏 ICU"
            : "Hide ICU"
          : languageConfig.toolLanguage === "zh"
            ? "添加 ICU"
            : "Add ICU";
      }
      function refreshTolgeePluralControl(r, value) {
        const eligibility = tolgeePluralEligibility(value);
        activePluralModeDraft = eligibility.eligible;
      }
      let icuBranchModel = null;
      function readIcuPreviewValues() {
        try {
          const parsed = JSON.parse($("icuTestValues").value || "{}");
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch (_) {
          return {};
        }
      }
      function renderIcuPreviewValueFields(value, reset = false) {
        const container = $("icuPreviewValueFields");
        if (!container) return;
        let analysis;
        try {
          analysis = ICU.analyze(String(value ?? ""), icuLocale("target"));
        } catch (_) {
          container.innerHTML = "";
          $("icuTestValues").value = "{}";
          return;
        }
        const previous = reset ? {} : readIcuPreviewValues();
        const values = {};
        const ruleVariables = new Set(
          (analysis.rules || []).map((rule) => rule.variable),
        );
        container.innerHTML = Object.entries(analysis.arguments || {})
          .filter(([name]) => ruleVariables.has(name))
          .map(([name, type]) => {
            const numeric = ["number", "plural", "selectordinal"].includes(type);
            const value = Object.prototype.hasOwnProperty.call(previous, name)
              ? previous[name]
              : type === "select"
                ? "other"
                : 1;
            values[name] = value;
            return `<label class="icu-preview-value-field"><span>${esc(name)} · ${esc(type)}</span><input type="${numeric ? "number" : "text"}"${numeric ? ' step="1"' : ""} value="${esc(value)}" data-icu-modal-preview-variable="${esc(name)}" data-icu-modal-preview-type="${esc(type)}"></label>`;
          })
          .join("");
        $("icuTestValues").value = JSON.stringify(values);
        refreshIcuCombinedPreview(value);
      }
      function simpleIcuBranchText(elements) {
        let output = "";
        for (const element of elements || []) {
          if (element.type === 0) output += element.value;
          else if (element.type === 1) output += `{${element.value}}`;
          else if (element.type === 7) output += "#";
          else return null;
        }
        return stripBidiControls(output);
      }
      function icuSelectorPreviewValue(selector, ruleType) {
        const exact = String(selector || "").match(/^=(-?\d+(?:\.\d+)?)$/);
        if (exact) return Number(exact[1]);
        const type = ruleType === "selectordinal" ? "ordinal" : "cardinal";
        try {
          const rules = new Intl.PluralRules(icuLocale("target"), { type });
          const preferred = {
            zero: [0],
            one: [1, 21, 101],
            two: [2, 22, 102],
            few: [3, 4, 5, 23],
            many: [11, 12, 13, 99],
            other: [2, 10, 20, 100, 0],
          }[selector] || [];
          const candidates = [...preferred, ...Array.from({ length: 201 }, (_, i) => i)];
          const match = candidates.find((number) => rules.select(number) === selector);
          if (match != null) return match;
        } catch {}
        return DEFAULT_ICU_PREVIEW_VALUE;
      }
      function icuBranchPreview(value, model, selector) {
        try {
          const values = icuSampleValues(
            value,
            readIcuPreviewValues(),
            "target",
          );
          values[model.variable] = icuSelectorPreviewValue(
            selector,
            model.type,
          );
          return {
            text: stripBidiControls(
              ICU.format(
                protectRtlIcuBidi(value, languageConfig.targetCode),
                icuLocale("target"),
                values,
              ),
            ),
            value: values[model.variable],
          };
        } catch (_) {
          return { text: "Preview unavailable", value: "" };
        }
      }
      function refreshIcuBranchPreviews(value) {
        if (!icuBranchModel) return;
        icuBranchModel.rules.forEach((model, ruleIndex) => {
          model.selectors.forEach((selector) => {
            const preview = icuBranchPreview(value, model, selector);
            const output = [
              ...$("icuBranchEditor").querySelectorAll(
                "[data-icu-branch-preview]",
              ),
            ].find(
              (element) =>
                element.dataset.icuRuleIndex === String(ruleIndex) &&
                element.dataset.icuBranchPreview === selector,
            );
            if (!output) return;
            output.textContent = preview.text;
            output.dataset.previewValue = String(preview.value);
          });
        });
      }
      function serializeRemovedIcuBranch(elements, variable) {
        const parts = (elements || []).map((element) =>
          element?.type === 7 ? `{${variable}}` : serializeIcuElement(element),
        );
        return parts.some((part) => part == null) ? null : parts.join("");
      }
      function removeTopLevelIcuRule(ruleIndex) {
        if (!icuBranchModel) return;
        const model = icuBranchModel.rules[ruleIndex];
        if (!model) return;
        const element = icuBranchModel.ast[model.elementIndex];
        const fallbackOption =
          element?.options?.other || Object.values(element?.options || {})[0];
        const replacement = serializeRemovedIcuBranch(
          fallbackOption?.value,
          model.variable,
        );
        if (replacement == null) {
          notify(
            "This ICU rule is too complex to remove automatically. Edit the raw ICU message instead.",
            6500,
          );
          return;
        }
        const zh = languageConfig.toolLanguage === "zh";
        const confirmed = confirm(
          zh
            ? `删除变量“${model.variable}”的 ICU 规则？将保留 other 分支作为普通文本，并丢弃其他分支。`
            : `Remove the ICU rule for “${model.variable}”? The other branch will be kept as normal text and the remaining branch variants will be discarded.`,
        );
        if (!confirmed) return;
        const rebuilt = icuBranchModel.ast.map((astElement, elementIndex) =>
          elementIndex === model.elementIndex
            ? replacement
            : serializeIcuElement(astElement),
        );
        if (rebuilt.some((part) => part == null)) return;
        $("editText").value = rebuilt.join("");
        const row = findRow(activeEditKey);
        if (row) showPlaceholderWarning(row, $("editText").value);
        renderIcuBranchEditor(row, $("editText").value);
        renderIcuPreviewValueFields($("editText").value);
        applyIcuEditorDirection();
        notify(
          zh
            ? `已删除变量“${model.variable}”的 ICU 规则。`
            : `Removed the ICU rule for “${model.variable}”.`,
        );
      }
      function renderIcuBranchEditor(r, value) {
        const editor = $("icuBranchEditor");
        const check = validateIcuTranslation(r, value);
        const ast = check.analysis?.ast;
        const ruleModels = [];
        if (check.isIcu && check.valid && Array.isArray(ast)) {
          ast.forEach((element, elementIndex) => {
            if (element?.type !== 6) return;
            const branches = Object.entries(element.options || {}).map(
              ([selector, option]) => ({
                selector,
                text: simpleIcuBranchText(option.value),
              }),
            );
            if (branches.every((branch) => branch.text != null))
              ruleModels.push({
                elementIndex,
                variable: element.value,
                type:
                  element.pluralType === "ordinal"
                    ? "selectordinal"
                    : "plural",
                selectors: branches.map((branch) => branch.selector),
                branches,
                before: serializeIcuElements(ast.slice(0, elementIndex)),
                after: serializeIcuElements(ast.slice(elementIndex + 1)),
              });
          });
        }
        const serializable =
          Array.isArray(ast) &&
          ast.every((element) => serializeIcuElement(element) != null);
        if (!ruleModels.length || !serializable) {
          editor.classList.add("hidden");
          editor.innerHTML = "";
          icuBranchModel = null;
          return;
        }
        icuBranchModel = {
          ast,
          rules: ruleModels,
        };
        const zh = languageConfig.toolLanguage === "zh";
        const branchDir = isRtlLanguage() ? "rtl" : "ltr";
        editor.innerHTML = `<h4>${esc(zh ? "分别填写每个变量的复数分支" : "Edit plural branches for each variable")}</h4>${ruleModels
          .map(
            (model, ruleIndex) =>
              `<section class="icu-rule-section" data-icu-rule-section="${ruleIndex}"><div class="icu-rule-heading"><span>${esc(model.variable)}</span><span class="icu-rule-heading-actions"><span class="icu-rule-kind">${esc(model.type === "selectordinal" ? "Ordinal plural" : "Cardinal plural")}</span><button type="button" class="small bad" data-remove-icu-rule="${ruleIndex}">${esc(zh ? "删除 ICU 规则" : "Remove ICU rule")}</button></span></div><div class="icu-branch-grid">${model.branches
                .map((branch) => {
                  const preview = icuBranchPreview(value, model, branch.selector);
                  const previewLabel = zh ? "完整句子预览" : "Full sentence preview";
                  const editLabel = zh ? "分支文本" : "Branch wording";
                  const sampleLabel = zh ? "示例" : "Sample";
                  return `<div class="icu-branch-card"><span class="icu-branch-selector">${esc(branch.selector)}</span><span class="icu-branch-preview-label">${esc(previewLabel)} · ${esc(sampleLabel)} ${esc(preview.value)}</span><span class="icu-branch-preview" data-icu-rule-index="${ruleIndex}" data-icu-branch-preview="${esc(branch.selector)}" data-preview-value="${esc(preview.value)}" dir="${branchDir}">${esc(preview.text)}</span><label class="icu-branch-edit-field"><span class="icu-branch-edit-label">${esc(editLabel)}</span><span class="icu-editable-branch" data-icu-rule-index="${ruleIndex}" data-icu-branch="${esc(branch.selector)}" dir="${branchDir}" contenteditable="plaintext-only" role="textbox" aria-multiline="true" spellcheck="true">${esc(branch.text)}</span></label></div>`;
                })
                .join("")}</div></section>`,
          )
          .join("")}`;
        editor.classList.remove("hidden");
      }
      function refreshIcuCombinedPreview(value = $("editText").value) {
        const container = $("icuLivePreview");
        const output = $("icuPreviewOutput");
        if (!container || !output) return;
        const row = findRow(activeEditKey);
        const check = row
          ? validateIcuTranslation(row, value)
          : { isIcu: false, valid: false };
        if (!check.isIcu || !check.valid) {
          container.classList.add("hidden");
          output.textContent = "";
          return;
        }
        try {
          const values = icuSampleValues(
            value,
            readIcuPreviewValues(),
            "target",
          );
          output.textContent = ICU.format(
            protectRtlIcuBidi(value, languageConfig.targetCode),
            icuLocale("target"),
            values,
          );
          container.classList.remove("hidden");
          applyIcuEditorDirection();
        } catch (error) {
          logClientError("ICU preview failed", error);
          output.textContent = `Preview error: ${error.message || error}`;
          container.classList.remove("hidden");
        }
      }
      function applyIcuEditorDirection() {
        const rtl = isRtlLanguage();
        const mixedIcu = rtl && looksLikeIcuRule($("editText").value);
        const direction = mixedIcu ? "ltr" : rtl ? "rtl" : "ltr";
        $("editText").dir = direction;
        $("editText").style.direction = direction;
        $("icuPreviewValueFields").dir = "ltr";
        $("icuPreviewValueFields").style.direction = "ltr";
        $("icuPreviewOutput").dir = rtl ? "rtl" : "ltr";
        $("icuPreviewOutput").classList.toggle("rtl", rtl);
      }
      $("icuPreviewValueFields").addEventListener("input", (event) => {
        if (!event.target.matches("[data-icu-modal-preview-variable]")) return;
        const values = readIcuPreviewValues();
        const name = event.target.dataset.icuModalPreviewVariable;
        const type = event.target.dataset.icuModalPreviewType;
        values[name] = ["number", "plural", "selectordinal"].includes(type)
          ? Number(event.target.value)
          : event.target.value;
        $("icuTestValues").value = JSON.stringify(values);
        refreshIcuBranchPreviews($("editText").value);
        refreshIcuCombinedPreview();
      });
      $("icuBranchEditor").addEventListener("input", (event) => {
        if (!event.target.matches("[data-icu-branch]") || !icuBranchModel)
          return;
        event.target.dir = isRtlLanguage() ? "rtl" : "ltr";
        const branchText = Object.fromEntries(
          [...$("icuBranchEditor").querySelectorAll("[data-icu-branch]")].map(
            (field) => [
              `${field.dataset.icuRuleIndex}\u0000${field.dataset.icuBranch}`,
              field.textContent,
            ],
          ),
        );
        const rulesByElement = new Map(
          icuBranchModel.rules.map((model, ruleIndex) => [
            model.elementIndex,
            { model, ruleIndex },
          ]),
        );
        const rebuilt = icuBranchModel.ast.map((element, elementIndex) => {
          const managed = rulesByElement.get(elementIndex);
          if (!managed) return serializeIcuElement(element);
          const { model, ruleIndex } = managed;
          return `{${model.variable}, ${model.type}, ${model.selectors
            .map(
              (selector) =>
                `${selector} {${branchText[`${ruleIndex}\u0000${selector}`] ?? ""}}`,
            )
            .join(" ")}}`;
        });
        if (rebuilt.some((part) => part == null)) return;
        $("editText").value = rebuilt.join("");
        const r = findRow(activeEditKey);
        if (r) showPlaceholderWarning(r, $("editText").value);
        refreshIcuBranchPreviews($("editText").value);
        refreshIcuCombinedPreview();
      });
      $("icuBranchEditor").addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-icu-rule]");
        if (!button) return;
        removeTopLevelIcuRule(Number(button.dataset.removeIcuRule));
      });
      $("editText").addEventListener("input", () => {
        const r = findRow(activeEditKey);
        if (r) {
          showPlaceholderWarning(r, $("editText").value);
          renderIcuBranchEditor(r, $("editText").value);
          renderIcuPreviewValueFields($("editText").value);
          applyIcuEditorDirection();
        }
      });
      $("editText").addEventListener("keydown", (event) => {
        if (
          event.key !== "Enter" ||
          event.shiftKey ||
          event.ctrlKey ||
          event.altKey ||
          event.metaKey ||
          event.isComposing ||
          event.keyCode === 229
        )
          return;
        event.preventDefault();
        if (!$("saveEdit").disabled) $("saveEdit").click();
      });
      function splitIcuConnector(value) {
        const text = String(value ?? "");
        const match = text.match(
          /^(.*?)(\s+(?:and|or|with|et|y|e|und)\s+|\s+و\s*|\s*&\s*|[和与及])$/i,
        );
        return match
          ? { phrase: match[1], connector: match[2] }
          : { phrase: text, connector: "" };
      }
      function addTopLevelIcuRule(value, variable, ruleType) {
        const analysis = ICU.analyze(String(value ?? ""), icuLocale("target"));
        if (
          (analysis.rules || []).some(
            (rule) => rule.variable === variable && rule.type === ruleType,
          )
        )
          return { value: String(value ?? ""), alreadyManaged: true };
        const ast = analysis.ast || [];
        const argumentIndex = ast.findIndex(
          (element) => element?.type === 1 && element.value === variable,
        );
        if (argumentIndex < 0) {
          if (Object.prototype.hasOwnProperty.call(analysis.arguments, variable))
            throw Error(
              `{${variable}} is inside another ICU branch. Start from the original translation, then add each quantity variable as a separate rule.`,
            );
          throw Error(
            `The target translation does not contain {${variable}}. Add that placeholder before creating its ICU rule.`,
          );
        }
        let segmentEnd = argumentIndex + 1;
        let connector = "";
        const followingLiteral = ast[segmentEnd]?.type === 0
          ? ast[segmentEnd]
          : null;
        if (followingLiteral) {
          const hasFollowingExpression = segmentEnd + 1 < ast.length;
          const split = hasFollowingExpression
            ? splitIcuConnector(followingLiteral.value)
            : { phrase: followingLiteral.value, connector: "" };
          ast[segmentEnd] = { ...followingLiteral, value: split.phrase };
          connector = split.connector;
          segmentEnd += 1;
        }
        const segmentElements = ast.slice(argumentIndex, segmentEnd);
        if (ruleType === "selectordinal")
          segmentElements[0] = { type: 7, location: segmentElements[0]?.location };
        const segment = serializeIcuElements(
          segmentElements,
          ruleType === "selectordinal",
        );
        const before = serializeIcuElements(ast.slice(0, argumentIndex));
        const after = serializeIcuElements(ast.slice(segmentEnd));
        if (segment == null || before == null || after == null)
          throw Error(
            "This message contains ICU syntax that the visual rule builder cannot safely rewrite. Edit the raw ICU message instead.",
          );
        const ordinal = ruleType === "selectordinal";
        const selectors = ICU.pluralCategories(
          icuLocale("target"),
          ordinal ? "ordinal" : "cardinal",
        );
        const ordinalSegment = (selector) => {
          if (!ordinal || !/^en(?:-|$)/i.test(languageConfig.targetCode || ""))
            return segment;
          const suffix =
            { one: "st", two: "nd", few: "rd", other: "th" }[selector] ||
            "th";
          return /#(?:st|nd|rd|th)\b/i.test(segment)
            ? segment.replace(/#(?:st|nd|rd|th)\b/i, `#${suffix}`)
            : segment.replace("#", `#${suffix}`);
        };
        const rule = `{${variable}, ${ruleType}, ${selectors
          .map((selector) => `${selector} {${ordinalSegment(selector)}}`)
          .join(" ")}}`;
        return {
          value: `${before}${rule}${serializeIcuLiteral(connector)}${after}`,
          alreadyManaged: false,
        };
      }
      $("toggleIcuTools").onclick = () => {
        activeIcuToolsExpanded = !activeIcuToolsExpanded;
        updateIcuToolsVisibility();
      };
      $("createIcuRule").onclick = () => {
        const r = findRow(activeEditKey);
        if (!r) return;
        if (tolgee?.project?.icu_placeholders_enabled === false) {
          notify(
            "ICU creation is blocked because this Tolgee project has ICU placeholders disabled. Ask a project administrator to enable them first.",
            8000,
          );
          return;
        }
        const current = $("editText").value;
        const variable = $("icuVariableName").value.trim();
        try {
          const editedAnalysis = ICU.analyze(current, icuLocale("target"));
          if (
            !Object.prototype.hasOwnProperty.call(
              editedAnalysis.arguments || {},
              variable,
            )
          )
            throw Error(
              `The edited translation does not contain {${variable}}. Add that placeholder to the edited text before creating its ICU rule.`,
            );
          const ruleType = $("icuRuleType").value;
          const added = addTopLevelIcuRule(
            current,
            variable,
            ruleType,
          );
          $("editText").value = added.value;
          const previewValues = readIcuPreviewValues();
          const combinedAnalysis = ICU.analyze(
            $("editText").value,
            icuLocale("target"),
          );
          Object.keys(combinedAnalysis.arguments || {}).forEach((name) => {
            if (!Object.prototype.hasOwnProperty.call(previewValues, name))
              previewValues[name] = 1;
          });
          $("icuTestValues").value = JSON.stringify(previewValues);
          showPlaceholderWarning(r, $("editText").value);
          renderIcuBranchEditor(r, $("editText").value);
          renderIcuPreviewValueFields($("editText").value);
          applyIcuEditorDirection();
          const managedVariables = new Set(
            (combinedAnalysis.rules || []).map((rule) => rule.variable),
          );
          const nextVariable = Object.keys(combinedAnalysis.arguments || {}).find(
            (name) => !managedVariables.has(name),
          );
          if (nextVariable) $("icuVariableName").value = nextVariable;
          notify(
            added.alreadyManaged
              ? `${variable} already has an ICU rule. Its branch editor is shown below.`
              : nextVariable
                ? `ICU rule for ${variable} added. Add ${nextVariable} next, or edit the branches below.`
                : tolgee?.project?.icu_placeholders_enabled == null
                  ? "ICU rule added. Confirm Tolgee ICU placeholders are enabled before pushing."
                  : "ICU rule added. Edit each branch, preview the combined message, then save.",
            6500,
          );
        } catch (error) {
          logClientError("ICU rule creation failed", error);
          const result = $("icuValidationResult");
          result.className = "icu-result invalid";
          result.textContent = `Could not create ICU: ${error.message || error}`;
          notify(`Could not create ICU: ${error.message || error}`, 6500);
        }
      };
      $("saveEdit").onclick = async () => {
        const r = findRow(activeEditKey);
        if (!r || !isReviewableRow(r)) return;
        const before = decisionSnapshot(r);
        const icuCheck = showPlaceholderWarning(r, $("editText").value);
        if (icuCheck.isIcu && !icuCheck.valid) {
          notify(`Fix the ICU error before saving: ${icuCheck.error}`, 7000);
          return;
        }
        const pluralEligibility = tolgeePluralEligibility($("editText").value);
        if (
          r._originalIsPlural !== true &&
          activePluralModeDraft &&
          !pluralEligibility.eligible
        ) {
          notify(
            "Tolgee Use plural forms can only be requested for exactly one valid plural rule.",
            7000,
          );
          return;
        }
        const editedValue = $("editText").value;
        r.pluralModeRequest =
          r._originalIsPlural !== true && activePluralModeDraft
            ? {
                action: "enable",
                plural_arg_name: pluralEligibility.variable,
                rule_type: pluralEligibility.type,
              }
            : null;
        if (activeEditSource === "doubleCheckEdit") {
          // A double-check edit changes the final translation without rewriting
          // the original review decision or labeling it as a human edit.
          r.finalEnglish = editedValue;
          r.doubleChecked = true;
          r.doubleCheckEdited = true;
          r.doubleCheckEditedAt = new Date().toISOString();
          clearAttentionState(r);
          markReviewed(r);
        } else {
          if (activeEditSource === "editProposal" && isUnchangedProposal(r))
            r.proposal = editedValue;
          r.editedFrom = activeEditSource;
          r.editedText = editedValue;
          r.finalEnglish = editedValue;
          clearAttentionState(r);
          r.decision = "edited";
          r.decisionAt = new Date().toISOString();
          markReviewed(r);
        }
        $("editModal").classList.remove("open");
        render();
        persist();
        notify(
          languageConfig.toolLanguage === "zh"
            ? "已保存人工编辑。"
            : "Human edit saved.",
          3000,
          async () => {
            restoreDecisionSnapshot(r, before);
            notify(languageConfig.toolLanguage === "zh" ? "已撤销人工编辑。" : "Human edit undone.");
          },
        );
      };
      ["closeEdit", "cancelEdit"].forEach(
        (id) =>
          ($(id).onclick = () => {
            $("editModal").classList.remove("open");
            activeIcuToolsExpanded = false;
            updateIcuToolsVisibility();
          }),
      );
      ["closeScreenshot", "closeScreenshotBottom"].forEach((id) =>
        $(id).addEventListener("click", closeScreenshot),
      );
      ["closeContextModal", "closeContextModalBottom"].forEach((id) =>
        $(id).addEventListener("click", closeContextModal),
      );
      $("previousContextProfileImage").addEventListener("click", () =>
        navigateContextProfileImage(-1),
      );
      $("nextContextProfileImage").addEventListener("click", () =>
        navigateContextProfileImage(1),
      );
      $("contextModal").addEventListener("click", (event) => {
        if (event.target.id === "contextModal") closeContextModal();
      });
      $("previousScreenshot").addEventListener("click", () =>
        navigateScreenshot(-1),
      );
      $("nextScreenshot").addEventListener("click", () =>
        navigateScreenshot(1),
      );
      $("screenshotModal").addEventListener("click", (e) => {
        if (e.target.id === "screenshotModal") closeScreenshot();
      });
      document.addEventListener("keydown", (e) => {
        if ($("contextModal").classList.contains("open")) {
          if (e.key === "Escape") closeContextModal();
          if (e.key === "ArrowLeft") navigateContextProfileImage(-1);
          if (e.key === "ArrowRight") navigateContextProfileImage(1);
        }
        if (!$("screenshotModal").classList.contains("open")) return;
        if (e.key === "Escape") closeScreenshot();
        if (e.key === "ArrowLeft") navigateScreenshot(-1);
        if (e.key === "ArrowRight") navigateScreenshot(1);
      });
      $("list").addEventListener("pointerdown", beginMobileDeckGesture);
      $("list").addEventListener("pointermove", moveMobileDeckGesture);
      $("list").addEventListener("pointerup", finishMobileDeckGesture);
      $("list").addEventListener("pointercancel", (event) => {
        if (!mobileDeckGesture || mobileDeckGesture.pointerId !== event.pointerId)
          return;
        resetMobileDeckCardVisual(mobileDeckGesture.card);
        mobileDeckGesture = null;
      });
      $("list").addEventListener("click", (e) => {
        if (Date.now() < suppressMobileDeckClickUntil) {
          e.preventDefault();
          return;
        }
        if (e.target.matches("[data-icu-preview-input]")) {
          e.stopPropagation();
          return;
        }
        if (doubleCheckMode) {
          const card = e.target.closest(".double-check-card");
          const finalPanel = e.target.closest(".double-check-card .cols .panelwrap:nth-child(2) .panel");
          if (card && finalPanel) {
            act(card.dataset.doubleCheckKey, "doubleCheckEdit");
            return;
          }
        }
        let b = e.target.closest("[data-act]");
        if (!b) {
          if (
            mobileDeckEnabled() &&
            !e.target.closest(
              "button,input,select,textarea,a,summary,details,label,[contenteditable='true'],.mobile-swipe-handle",
            )
          ) {
            const card = e.target.closest(".mobile-deck-active");
            const identity = mobileDeckCardIdentity(card);
            if (identity)
              act(
                identity,
                doubleCheckMode ? "doubleCheckEdit" : "editFinal",
              );
          }
          return;
        }
        if (b.dataset.act === "showScreenshot") {
          if (mobileDeckEnabled() && b.closest(".mobile-deck-active"))
            openContextModalForRow(
              findRow(b.dataset.key),
              b.dataset.shotIndex,
            );
          else showScreenshot(b.dataset.key, b.dataset.shotIndex);
          return;
        }
        act(b.dataset.key, b.dataset.act);
      });
      $("list").addEventListener("change", (e) => {
        if (!e.target.matches("[data-icu-preview-input]")) return;
        const previewKey = e.target.dataset.icuPreviewKey;
        const variable = e.target.dataset.icuPreviewVariable;
        const argumentType = e.target.dataset.icuPreviewType;
        if (!previewKey || !variable) return;
        const values = { ...(icuPreviewValuesByRow.get(previewKey) || {}) };
        if (["number", "plural", "selectordinal"].includes(argumentType)) {
          const next = Number(e.target.value);
          if (!Number.isFinite(next)) return;
          values[variable] = next;
        } else {
          values[variable] = e.target.value;
        }
        icuPreviewValuesByRow.set(previewKey, values);
        render();
      });
      $("list").addEventListener("keydown", (e) => {
        if (
          doubleCheckMode &&
          (e.key === "Enter" || e.key === " ") &&
          e.target.matches(".double-check-card .cols .panelwrap:nth-child(2) .panel")
        ) {
          e.preventDefault();
          const card = e.target.closest(".double-check-card");
          if (card) act(card.dataset.doubleCheckKey, "doubleCheckEdit");
          return;
        }
        if (
          (e.key === "Enter" || e.key === " ") &&
          e.target.matches(".edit-source[data-act]")
        ) {
          e.preventDefault();
          act(e.target.dataset.key, e.target.dataset.act);
        }
      });
      $("mobileDeckSize").addEventListener("change", () => {
        resetMobileDeck();
        render();
      });
      $("mobileSkipButton").addEventListener("click", () => {
        const card = activeMobileDeckCard();
        const previousTop = card?.getBoundingClientRect().top ?? 0;
        rotateMobileDeck();
        restoreMobileCardViewport(previousTop);
      });
      $("mobileUnableButton").addEventListener("click", async () => {
        const card = activeMobileDeckCard();
        const identity = mobileDeckCardIdentity(card);
        if (!identity) return;
        const previousTop = card.getBoundingClientRect().top;
        await act(identity, "toggleUntranslatable");
        restoreMobileCardViewport(previousTop);
      });
      $("mobileNextDeck").addEventListener("click", startNextMobileDeck);
      const mobileDeckMediaChanged = () => {
        resetMobileDeck();
        render();
      };
      if (typeof mobileDeckMedia.addEventListener === "function")
        mobileDeckMedia.addEventListener("change", mobileDeckMediaChanged);
      else mobileDeckMedia.addListener(mobileDeckMediaChanged);
      function closeMobileExport() {
        $("mobileExportModal").classList.remove("open");
        pendingMobileExport = null;
      }
      function offerJsonExport(filename, content) {
        const mime = "application/json";
        const native = window.UTranslateNative?.isNative === true;
        if (!native && !mobileDeckMedia.matches) {
          download(filename, content, mime);
          return;
        }
        pendingMobileExport = { filename, content, mime };
        $("mobileExportFilename").textContent = filename;
        $("mobileExportModal").classList.add("open");
      }
      async function savePendingMobileExport() {
        const payload = pendingMobileExport;
        if (!payload) return;
        try {
          if (
            window.UTranslateNative?.isNative === true &&
            typeof window.UTranslateNative.saveJson === "function"
          ) {
            const result = await window.UTranslateNative.saveJson(
              payload.filename,
              payload.content,
            );
            closeMobileExport();
            notify(
              `Saved ${payload.filename}${result?.uri ? ` · ${result.uri}` : ""}`,
              6000,
            );
            return;
          }
          download(payload.filename, payload.content, payload.mime);
          closeMobileExport();
          notify(`Saved ${payload.filename}.`, 4500);
        } catch (error) {
          logClientError("Mobile JSON save failed", error);
          notify(`Could not save JSON: ${error.message || "unknown error"}`, 7000);
        }
      }
      async function sharePendingMobileExport() {
        const payload = pendingMobileExport;
        if (!payload) return;
        try {
          if (
            window.UTranslateNative?.isNative === true &&
            typeof window.UTranslateNative.shareJson === "function"
          ) {
            await window.UTranslateNative.shareJson(
              payload.filename,
              payload.content,
            );
            closeMobileExport();
            return;
          }
          const file = new File([payload.content], payload.filename, {
            type: payload.mime,
          });
          if (
            typeof navigator.share === "function" &&
            (!navigator.canShare || navigator.canShare({ files: [file] }))
          ) {
            await navigator.share({
              title: payload.filename,
              text: "uTranslate final review JSON",
              files: [file],
            });
            closeMobileExport();
            return;
          }
          download(payload.filename, payload.content, payload.mime);
          closeMobileExport();
          notify(
            "This browser cannot share JSON files directly, so the file was saved instead.",
            6500,
          );
        } catch (error) {
          if (error?.name === "AbortError") return;
          logClientError("Mobile JSON share failed", error);
          notify(`Could not share JSON: ${error.message || "unknown error"}`, 7000);
        }
      }
      $("closeMobileExport").addEventListener("click", closeMobileExport);
      $("cancelMobileExport").addEventListener("click", closeMobileExport);
      $("saveMobileExport").addEventListener("click", savePendingMobileExport);
      $("shareMobileExport").addEventListener("click", sharePendingMobileExport);
      $("mobileExportModal").addEventListener("click", (event) => {
        if (event.target.id === "mobileExportModal") closeMobileExport();
      });
      function download(filename, content, mime = "application/json") {
        if (
          window.UTranslateNative?.isNative === true &&
          mime.includes("json") &&
          typeof window.UTranslateNative.saveJson === "function"
        ) {
          window.UTranslateNative
            .saveJson(filename, content)
            .then((result) =>
              notify(
                `Saved ${filename}${result?.uri ? ` · ${result.uri}` : ""}`,
                6000,
              ),
            )
            .catch((error) => {
              logClientError("Native JSON download failed", error);
              notify(`Could not save ${filename}: ${error.message || "unknown error"}`, 7000);
            });
          return;
        }
        downloadBlob(filename, new Blob([content], { type: mime }));
      }
      function downloadBlob(filename, blob) {
        let url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      const ZIP_CRC32_TABLE = (() => {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
          let value = n;
          for (let bit = 0; bit < 8; bit++)
            value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
          table[n] = value >>> 0;
        }
        return table;
      })();
      function zipCrc32(bytes) {
        let crc = 0xffffffff;
        for (const byte of bytes)
          crc = ZIP_CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
        return (crc ^ 0xffffffff) >>> 0;
      }
      function zipDateTime(date = new Date()) {
        const year = Math.max(1980, date.getFullYear());
        return {
          time:
            (date.getHours() << 11) |
            (date.getMinutes() << 5) |
            Math.floor(date.getSeconds() / 2),
          date:
            ((year - 1980) << 9) |
            ((date.getMonth() + 1) << 5) |
            date.getDate(),
        };
      }
      function buildStoredZip(files) {
        const encoder = new TextEncoder();
        const stamp = zipDateTime();
        const localParts = [];
        const centralParts = [];
        let localOffset = 0;
        let centralSize = 0;
        files.forEach(({ name, content }) => {
          const nameBytes = encoder.encode(name);
          const data = encoder.encode(content);
          const crc = zipCrc32(data);
          const localHeader = new Uint8Array(30);
          const localView = new DataView(localHeader.buffer);
          localView.setUint32(0, 0x04034b50, true);
          localView.setUint16(4, 20, true);
          localView.setUint16(6, 0x0800, true);
          localView.setUint16(8, 0, true);
          localView.setUint16(10, stamp.time, true);
          localView.setUint16(12, stamp.date, true);
          localView.setUint32(14, crc, true);
          localView.setUint32(18, data.length, true);
          localView.setUint32(22, data.length, true);
          localView.setUint16(26, nameBytes.length, true);
          localView.setUint16(28, 0, true);
          localParts.push(localHeader, nameBytes, data);

          const centralHeader = new Uint8Array(46);
          const centralView = new DataView(centralHeader.buffer);
          centralView.setUint32(0, 0x02014b50, true);
          centralView.setUint16(4, 20, true);
          centralView.setUint16(6, 20, true);
          centralView.setUint16(8, 0x0800, true);
          centralView.setUint16(10, 0, true);
          centralView.setUint16(12, stamp.time, true);
          centralView.setUint16(14, stamp.date, true);
          centralView.setUint32(16, crc, true);
          centralView.setUint32(20, data.length, true);
          centralView.setUint32(24, data.length, true);
          centralView.setUint16(28, nameBytes.length, true);
          centralView.setUint16(30, 0, true);
          centralView.setUint16(32, 0, true);
          centralView.setUint16(34, 0, true);
          centralView.setUint16(36, 0, true);
          centralView.setUint32(38, 0, true);
          centralView.setUint32(42, localOffset, true);
          centralParts.push(centralHeader, nameBytes);
          localOffset += localHeader.length + nameBytes.length + data.length;
          centralSize += centralHeader.length + nameBytes.length;
        });
        const end = new Uint8Array(22);
        const endView = new DataView(end.buffer);
        endView.setUint32(0, 0x06054b50, true);
        endView.setUint16(4, 0, true);
        endView.setUint16(6, 0, true);
        endView.setUint16(8, files.length, true);
        endView.setUint16(10, files.length, true);
        endView.setUint32(12, centralSize, true);
        endView.setUint32(16, localOffset, true);
        endView.setUint16(20, 0, true);
        return new Blob([...localParts, ...centralParts, end], {
          type: "application/zip",
        });
      }
      function sourceDocumentFallback(document) {
        const source = clone(document || {});
        // Older saves predate pristine-source storage and only added this
        // tool-owned root field to the imported document.
        delete source.review_config;
        return source;
      }
      function safeProjectFilename(project, suffix, extension = "json") {
        const id = String(project?.id ?? "")
          .replace(/[^\w\-]+/g, "_")
          .replace(/^_+|_+$/g, "");
        const name = String(project?.name || "tolgee")
          .replace(/[^\w\-]+/g, "_")
          .replace(/^_+|_+$/g, "");
        const stem = ["tolgee", id, name && name !== "tolgee" ? name : ""]
          .filter(Boolean)
          .join("_");
        return `${stem}_${suffix}.${extension}`;
      }
      function finalTargetValue(row) {
        const status = statusOf(row);
        const selected = finalEnglish(row);
        // Keep an existing China Only translation byte-for-byte, including
        // any original direction markers, regardless of who exports it.
        if ((status === "accepted" || status === "rejected") &&
            selected === row.english && rowHasReviewTag(row, CHINA_ONLY_TAG))
          return String(selected ?? "");
        return protectRtlIcuBidi(selected, languageConfig.targetCode);
      }
      function buildFinalDocumentAndReport() {
        if (!tolgee || !Array.isArray(rows))
          throw Error("Import a Tolgee JSON file first.");
        const exportRows = rows.filter((row) => !isDeletedAfterUpdate(row));
        const archivedDeletedRows = rows.filter(isReviewArchiveRow);
        const finalDocument = clone(
          originalTolgeeJson || sourceDocumentFallback(tolgee),
        );
        const projectId = String(finalDocument.project?.id ?? "").trim();
        if (!projectId)
          throw Error("The original JSON is missing project.id.");
        finalDocument.project = {
          ...(finalDocument.project || {}),
          branch: "main",
        };
        if (!Array.isArray(finalDocument.translations))
          throw Error("The original JSON no longer contains translations[].");
        if (finalDocument.translations.length !== exportRows.length)
          throw Error(
            `Export stopped because the latest source JSON has ${finalDocument.translations.length} entries but the active review workspace has ${exportRows.length}.`,
          );

        const byKeyId = new Map();
        const byObjectId = new Map();
        const byOriginalIndex = new Map();
        exportRows.forEach((row) => {
          if (row.key_id != null && String(row.key_id).trim() !== "")
            byKeyId.set(String(row.key_id), row);
          if (row.object_id != null && String(row.object_id).trim() !== "")
            byObjectId.set(String(row.object_id), row);
          if (Number.isInteger(row.originalIndex))
            byOriginalIndex.set(row.originalIndex, row);
        });
        const usedRows = new Set();
        const records = [];
        finalDocument.translations.forEach((entry, index) => {
          if (!entry || typeof entry !== "object")
            throw Error(`Invalid original translation entry at index ${index}.`);
          let row =
            entry.key_id != null
              ? byKeyId.get(String(entry.key_id))
              : null;
          if (!row && entry.object_id != null)
            row = byObjectId.get(String(entry.object_id));
          if (!row) row = byOriginalIndex.get(index);
          if (!row)
            throw Error(
              `Could not safely match original translation entry ${index + 1}.`,
            );
          if (
            usedRows.has(row) ||
            String(entry.key ?? "") !== String(row.key ?? "") ||
            String(entry.namespace ?? "") !== String(row.namespace ?? "") ||
            (entry.key_id != null &&
              row.key_id != null &&
              String(entry.key_id) !== String(row.key_id))
          )
            throw Error(
              `Identity validation failed for original translation entry ${index + 1}.`,
            );
          usedRows.add(row);
          // The original entry is already in place. Do not rewrite its target,
          // state, tags or plural metadata, even if an older review edited it.
          if (isPendingDeletion(row) || isPendingDeletion(entry)) return;
          const targetField = [
            row._targetField,
            ...languageFieldCandidates(languageConfig.targetCode, "target"),
          ].find(
            (field) =>
              field && Object.prototype.hasOwnProperty.call(entry, field),
          );
          if (!targetField)
            throw Error(
              `Export stopped because target field is missing for ${row.object_id || row.key}.`,
            );
          const originalTarget = String(
            row._originalEnglish ?? entry[targetField] ?? "",
          );
          const finalTarget = finalTargetValue(row);
          const status = statusOf(row);
          const reviewed = ["accepted", "rejected", "edited"].includes(status);
          const acceptedUnchanged =
            status === "accepted" &&
            ((row.proposal === row.english && typeof row.finalEnglish !== "string") ||
              (!hasProposal(row) && row.finalEnglish === row.english));
          const targetChanged = finalTarget !== originalTarget;
          const icuCheck = validateIcuTranslation(row, finalTarget);
          if (targetChanged && icuCheck.isIcu && !icuCheck.valid)
            throw Error(
              `Export stopped because ICU is invalid for ${row.namespace ? `${row.namespace}.` : ""}${row.key}: ${icuCheck.error}`,
            );
          const icuCreated =
            targetChanged &&
            !looksLikeIcuRule(originalTarget) &&
            icuCheck.isIcu &&
            icuCheck.valid;
          const pluralEligibility = tolgeePluralEligibility(finalTarget);
          const pluralModeRequest = normalizedPluralModeRequest(
            row.pluralModeRequest,
          );
          if (
            pluralModeRequest &&
            (!pluralEligibility.eligible ||
              pluralModeRequest.plural_arg_name !==
                pluralEligibility.variable ||
              pluralModeRequest.rule_type !== pluralEligibility.type)
          )
            throw Error(
              `Export stopped because the Tolgee plural-mode request is no longer compatible with the ICU message for ${row.namespace ? `${row.namespace}.` : ""}${row.key}. Reopen the entry and save it again.`,
            );
          const effectivePluralMode = pluralEligibility.eligible
            ? {
                plural_arg_name: pluralEligibility.variable,
                rule_type: pluralEligibility.type,
              }
            : null;
          const originalIsPlural =
            typeof row._originalIsPlural === "boolean"
              ? row._originalIsPlural
              : null;
          const originalPluralArgName =
            typeof row._originalPluralArgName === "string"
              ? row._originalPluralArgName
              : null;
          const pluralMetadataNeedsUpdate =
            effectivePluralMode &&
            (originalIsPlural !== true ||
              originalPluralArgName !== effectivePluralMode.plural_arg_name);
          const pluralModeChange = pluralMetadataNeedsUpdate
            ? {
                action: "enable",
                original_is_plural: originalIsPlural,
                original_plural_arg_name: originalPluralArgName,
                is_plural: true,
                plural_arg_name: effectivePluralMode.plural_arg_name,
                rule_type: effectivePluralMode.rule_type,
              }
            : null;
          const changeSource = !targetChanged
            ? null
            : row.doubleCheckEdited
              ? "double_check_edit"
              : status === "edited"
              ? "human_edit"
              : status === "accepted" && !acceptedUnchanged
                ? "accepted_proposal"
                : status === "rejected" &&
                    typeof row.finalEnglish === "string"
                  ? "rejected_final_adjustment"
                  : "final_adjustment";
          entry[targetField] = finalTarget;
          if (
            Array.isArray(row.tags) ||
            Object.prototype.hasOwnProperty.call(entry, "tags") ||
            Object.prototype.hasOwnProperty.call(entry, "keyTags")
          ) {
            entry.tags = clone(normalizeKeyTags(row.tags));
            if (Object.prototype.hasOwnProperty.call(entry, "keyTags"))
              delete entry.keyTags;
          }
          if (effectivePluralMode) {
            entry.is_plural = true;
            entry.plural_arg_name = effectivePluralMode.plural_arg_name;
            if (Object.prototype.hasOwnProperty.call(entry, "isPlural"))
              entry.isPlural = true;
            if (Object.prototype.hasOwnProperty.call(entry, "pluralArgName"))
              entry.pluralArgName = effectivePluralMode.plural_arg_name;
          }
          if (reviewed) {
            if (Object.prototype.hasOwnProperty.call(entry, "translation_state"))
              entry.translation_state = "REVIEWED";
            if (
              Object.prototype.hasOwnProperty.call(
                entry,
                "translation_state_raw",
              )
            )
              entry.translation_state_raw = "REVIEWED";
          }
          records.push({
            original_order_index: index,
            object_id: row.object_id ?? null,
            key_id: row.key_id ?? null,
            key: row.key,
            namespace: row.namespace ?? null,
            decision: status,
            reviewed,
            double_check_edited: row.doubleCheckEdited === true,
            accepted_unchanged: acceptedUnchanged,
            unable_to_translate: !!row.unable_to_translate,
            original_target: originalTarget,
            final_target: finalTarget,
            target_changed: targetChanged,
            change_source: changeSource,
            icu: icuCheck.isIcu,
            icu_valid: !icuCheck.isIcu || icuCheck.valid,
            icu_created: icuCreated,
            icu_rules: icuCheck.analysis?.rules?.map((rule) => ({
              variable: rule.variable,
              type: rule.type,
              branches: rule.options,
            })) || [],
            original_is_plural:
              typeof row._originalIsPlural === "boolean"
                ? row._originalIsPlural
                : null,
            original_plural_arg_name:
              typeof row._originalPluralArgName === "string"
                ? row._originalPluralArgName
                : null,
            plural_mode_change: pluralModeChange,
          });
        });
        if (usedRows.size !== exportRows.length)
          throw Error("Export stopped because not every reviewed row was matched.");

        const count = (predicate) => records.filter(predicate).length;
        const namespaceSummary = {};
        records.forEach((record) => {
          const name = record.namespace ?? "(without namespace)";
          namespaceSummary[name] ||= {
            total_keys: 0,
            reviewed_keys: 0,
            target_values_changed: 0,
            humanly_edited: 0,
          };
          const summary = namespaceSummary[name];
          summary.total_keys += 1;
          if (record.reviewed) summary.reviewed_keys += 1;
          if (record.target_changed) summary.target_values_changed += 1;
          if (record.decision === "edited") summary.humanly_edited += 1;
        });
        const report = {
          schema_version: 1,
          report_type: "translation_review_report",
          generated_at: new Date().toISOString(),
          project: clone(finalDocument.project || tolgee.project || {}),
          archived_deleted_after_update: archivedDeletedRows.map((row) => ({
            key_id: row.key_id ?? null,
            object_id: row.object_id ?? null,
            key: row.key,
            namespace: row.namespace ?? null,
            preserved_decision: statusOf(row),
            deleted_after_update_at: row.deletedAfterUpdateAt || null,
          })),
          base_language: exactLanguageTag("base"),
          target_language: exactLanguageTag("target"),
          order_preserved: true,
          summary: {
            // Package validation checks total_keys against translations.length.
            total_keys: finalDocument.translations.length,
            reviewable_keys: records.length,
            reviewed_keys: count((record) => record.reviewed),
            target_values_changed: count((record) => record.target_changed),
            proposals_accepted: count(
              (record) =>
                record.decision === "accepted" &&
                !record.accepted_unchanged,
            ),
            accepted_unchanged: count(
              (record) => record.accepted_unchanged,
            ),
            humanly_edited: count(
              (record) =>
                record.change_source === "human_edit" &&
                !record.double_check_edited,
            ),
            double_check_edited: count(
              (record) => record.double_check_edited,
            ),
            rejected: count((record) => record.decision === "rejected"),
            rejected_with_final_value_change: count(
              (record) =>
                record.decision === "rejected" && record.target_changed,
            ),
            pending_review: count(
              (record) => record.decision === "pending",
            ),
            unchanged_unreviewed: count(
              (record) => record.decision === "unchanged",
            ),
            unable_to_translate: count(
              (record) => record.unable_to_translate,
            ),
            icu_entries: count((record) => record.icu),
            icu_entries_created: count((record) => record.icu_created),
            plural_mode_enable_requests: count(
              (record) => record.plural_mode_change?.action === "enable",
            ),
            invalid_icu_entries: count(
              (record) => record.icu && !record.icu_valid,
            ),
          },
          changes_by_namespace: namespaceSummary,
          changed_entries: records.filter((record) => record.target_changed),
          reviewed_entries: records.filter((record) => record.reviewed),
          plural_metadata_changes: records.filter(
            (record) => record.plural_mode_change != null,
          ),
        };
        if (
          report.summary.icu_entries_created > 0 &&
          finalDocument.project?.icu_placeholders_enabled === false
        )
          throw Error(
            "Export stopped because this project has Tolgee ICU placeholders disabled. Enable the setting in Tolgee before exporting newly created ICU translations.",
          );
        return { finalDocument, report };
      }
      function buildReviewPackage(finalDocument, report) {
        const files = [
          {
            name: safeProjectFilename(finalDocument.project, "final_reviewed"),
            content: JSON.stringify(finalDocument, null, 2),
          },
          {
            name: safeProjectFilename(finalDocument.project, "review_report"),
            content: JSON.stringify(report, null, 2),
          },
        ];
        return {
          files,
          filename: safeProjectFilename(
            finalDocument.project,
            "review_package",
            "zip",
          ),
          blob: buildStoredZip(files),
        };
      }
      function finalTransferReadiness(
        sourceRows = rows,
        isDoubleCheck = doubleCheckMode,
      ) {
        const reviewRows = (Array.isArray(sourceRows) ? sourceRows : []).filter(isReviewableRow);
        const needsClarification = reviewRows.filter(
          (row) =>
            row?.clarification_needed === true &&
            row?.unable_to_translate !== true,
        );
        const unableToTranslate = reviewRows.filter(
          (row) => row?.unable_to_translate === true,
        );
        if (isDoubleCheck) {
          return {
            pending: reviewRows.filter(
              (row) => !hasAttentionState(row) && row?.doubleChecked !== true,
            ),
            pendingChanged: [],
            unableToTranslate,
            needsClarification,
            uncheckedUnchanged: [],
          };
        }
        const uncheckedUnchanged = reviewRows.filter(
          isUncheckedUnchangedProposal,
        );
        return {
          pending: reviewRows.filter(isPendingReview),
          pendingChanged: reviewRows.filter(
            (row) =>
              !hasAttentionState(row) &&
              statusOf(row) === "pending" &&
              differs(row),
          ),
          unableToTranslate,
          needsClarification,
          uncheckedUnchanged,
        };
      }
      function finalTransferBlockingMessage(readiness) {
        const pending = readiness.pending.length;
        const unchecked = readiness.uncheckedUnchanged.length;
        const clarification = readiness.needsClarification.length;
        const unable = readiness.unableToTranslate.length;
        if (!pending && !unchecked && !clarification && !unable) return "";
        const zh = languageConfig.toolLanguage === "zh";
        const chinaOnly = [...readiness.pending, ...readiness.uncheckedUnchanged]
          .filter(isChinaOnlyRow).length;
        const chinaNote = chinaOnly
          ? zh
            ? `\n其中 ${chinaOnly} 条带有“仅限中国”标签。`
            : `\nThese totals include ${chinaOnly} keys tagged China Only.`
          : "";
        if (zh)
          return `无法导出最终文件。\n\n整个项目的以下四项必须全部为 0：\n待处理：${pending}\n未检查的未更改提案：${unchecked}\n需要人工澄清：${clarification}\n无法翻译：${unable}${chinaNote}`;
        return `Cannot export the final file.\n\nAll four counts must be 0 across the entire project:\nPending: ${pending}\nUnchecked unchanged proposals: ${unchecked}\nNeeds human clarification: ${clarification}\nUnable to translate: ${unable}${chinaNote}`;
      }
      function buildFinalTransferSnapshot(readiness) {
        const payload = workspaceSnapshot({ backup: true });
        payload.tolgee = clone(payload.tolgee || {});
        payload.tolgee.project = {
          ...(payload.tolgee.project || {}),
          branch: "main",
        };
        payload.final_transfer_schema_version = 1;
        payload.final_transfer_ready = true;
        payload.final_transfer_created_at = new Date().toISOString();
        payload.final_transfer_note =
          "Final-ready review handoff. Use Generate final package to create the final reviewed JSON and review report.";
        payload.final_transfer_summary = {
          total_entries: rows.filter(isReviewableRow).length,
          archived_deleted_after_update: rows.filter(isReviewArchiveRow).length,
          pending: readiness.pending.length,
          pending_changed_proposals: readiness.pendingChanged.length,
          needs_human_clarification: readiness.needsClarification.length,
          unable_to_translate: readiness.unableToTranslate.length,
          unchecked_unchanged_proposals:
            readiness.uncheckedUnchanged.length,
          unchecked_unchanged_keep_original_translation: false,
        };
        return payload;
      }
      function exportFinalJson() {
        try {
          if (!tolgee || !rows.length)
            throw Error("Import or restore a review project first.");
          const readiness = finalTransferReadiness();
          const blockingMessage = finalTransferBlockingMessage(readiness);
          if (blockingMessage) {
            alert(blockingMessage);
            return;
          }
          // Validate identity, ICU, plural metadata, and source ordering before
          // creating a handoff file that will later produce push artifacts.
          buildFinalDocumentAndReport();
          const payload = buildFinalTransferSnapshot(readiness);
          const filename = safeProjectFilename(
            tolgee.project,
            "final_transfer",
          );
          offerJsonExport(filename, JSON.stringify(payload, null, 2));
          notify(
            languageConfig.toolLanguage === "zh"
              ? `最终文件已导出：${filename}。发送此单个 JSON 文件即可。`
              : `Final file exported: ${filename}. Send this single JSON file for package generation.`,
            6000,
          );
        } catch (error) {
          logClientError("Final file export failed", error);
          notify(
            (languageConfig.toolLanguage === "zh"
              ? "无法导出最终文件："
              : "Could not export final file: ") +
              (error.message || "unknown error"),
            8000,
          );
        }
      }
      function validateFinalTransfer(data) {
        if (
          !data ||
          data.backup_schema_version !== 1 ||
          data.final_transfer_schema_version !== 1 ||
          data.final_transfer_ready !== true ||
          !data.tolgee ||
          !Array.isArray(data.rows)
        )
          throw Error(
            "This is not a final file created by Export final file.",
          );
        if (!data.originalTolgeeJson)
          throw Error(
            "The final file is missing the original Tolgee JSON structure.",
          );
        const readiness = finalTransferReadiness(
          workspaceRowsWithTags(data),
          data.workflowMode === "double_check",
        );
        if (
          readiness.pending.length ||
          readiness.uncheckedUnchanged.length ||
          readiness.needsClarification.length ||
          readiness.unableToTranslate.length
        )
          throw Error(finalTransferBlockingMessage(readiness));
        return readiness;
      }
      function buildPackageFromWorkspaceData(data, requireFinalTransfer = false) {
        if (requireFinalTransfer) validateFinalTransfer(data);
        else {
          if (
            !data ||
            data.backup_schema_version !== 1 ||
            !data.tolgee ||
            !data.originalTolgeeJson ||
            !Array.isArray(data.rows)
          )
            throw Error("This cloud project does not contain a complete review workspace.");
          const readiness = finalTransferReadiness(
            workspaceRowsWithTags(data),
            data.workflowMode === "double_check",
          );
          if (
            readiness.pending.length ||
            readiness.uncheckedUnchanged.length ||
            readiness.needsClarification.length ||
            readiness.unableToTranslate.length
          )
            throw Error(finalTransferBlockingMessage(readiness));
        }
        const previousState = {
          tolgee,
          originalTolgeeJson,
          rows,
          languageConfig,
        };
        try {
          tolgee = clone(data.tolgee);
          originalTolgeeJson = clone(data.originalTolgeeJson);
          rows = rowsWithoutScreenshotImages(workspaceRowsWithTags(data)).map(
            normalizePersistedRow,
          );
          languageConfig = {
            ...previousState.languageConfig,
            ...(data.languageConfig || tolgee.review_config || {}),
          };
          syncExactLanguageTagsFromProject(tolgee);
          const { finalDocument, report } = buildFinalDocumentAndReport();
          return buildReviewPackage(finalDocument, report);
        } finally {
          tolgee = previousState.tolgee;
          originalTolgeeJson = previousState.originalTolgeeJson;
          rows = previousState.rows;
          languageConfig = previousState.languageConfig;
        }
      }
      function buildPackageFromFinalTransfer(data) {
        return buildPackageFromWorkspaceData(data, true);
      }
      function chooseFinalTransferFile() {
        const input = $("finalTransferInput");
        input.value = "";
        input.click();
      }
      /* Backups preserve decisions and Tolgee screenshot URLs without embedding image data. */
      function exportBackup() {
        try {
          const payload = workspaceSnapshot({ backup: true });
          download(
            "ulearning_translation_review_progress_backup.json",
            JSON.stringify(payload, null, 2),
          );
          notify(
            languageConfig.toolLanguage === "zh"
              ? "已下载进度备份。审核决定和 Tolgee 截图链接已保留。"
              : "Progress backup downloaded. Decisions and Tolgee screenshot links are preserved.",
            6000,
          );
        } catch (error) {
          logClientError("Progress backup export failed", error);
          notify(
            (languageConfig.toolLanguage === "zh"
              ? "无法创建进度备份："
              : "Could not create progress backup: ") +
              (error.message || "unknown error"),
            8000,
          );
        }
      }
      function importBackup(data) {
        if (
          !data ||
          data.backup_schema_version !== 1 ||
          !Array.isArray(data.rows) ||
          !data.tolgee
        )
          throw Error(
            "This does not look like a progress backup exported by this tool.",
          );
        resetCloudSession();
        restoredCloudLink = data.cloud_sync || null;
        cloudWorkspaceId = null;
        cloudWorkspaceKey = null;
        cloudWorkspaceVersion = null;
        cloudWorkspaceOwnerId = null;
        cloudBlockedWorkspaceKey = null;
        cloudChangeRevision = 0;
        cloudSyncedRevision = 0;
        if (
          restoredCloudLink?.workspace_id &&
          cloudUser &&
          (restoredCloudLink.owner_user_id === cloudUser.id || cloudRole === "admin")
        ) {
          cloudWorkspaceId = restoredCloudLink.workspace_id;
          cloudWorkspaceKey = restoredCloudLink.workspace_key || null;
          cloudWorkspaceVersion = restoredCloudLink.sync_version ?? null;
          cloudWorkspaceOwnerId = restoredCloudLink.owner_user_id || cloudUser.id;
        }
        tolgee = data.tolgee;
        originalTolgeeJson = data.originalTolgeeJson
          ? clone(data.originalTolgeeJson)
          : sourceDocumentFallback(data.tolgee);
        rows = rowsWithoutScreenshotImages(workspaceRowsWithTags(data)).map(normalizePersistedRow);
        languageConfig = {
          ...languageConfig,
          ...(data.languageConfig || tolgee.review_config || {}),
        };
        syncExactLanguageTagsFromProject(tolgee);
        $("setupBaseLanguage").value = languageConfig.baseCode;
        $("setupTargetLanguage").value = languageConfig.targetCode;
        $("setupToolLanguage").value = languageConfig.toolLanguage;
        applyToolLanguage();
        const restoredView = data.currentView;
        currentView =
          restoredView === "doubleToCheck" || restoredView === "doubleChecked"
            ? "pending"
            : restoredView === "needs"
              ? "pending"
              : restoredView || "pending";
        $("pageSize").value = String(data.pageSize || 20);
        pageByView =
          data.pageByView && typeof data.pageByView === "object"
            ? { ...data.pageByView }
            : {};
        page = Math.max(
          1,
          Number(pageByView[currentView] ?? data.page) || 1,
        );
        pageByView[currentView] = page;
        syncProject();
        render();
        persist();
        notify(
          languageConfig.toolLanguage === "zh"
            ? "已打开审核工作区。"
            : "Review workspace opened.",
        );
      }
      function reviewWorkspaceKind(data) {
        if (data?.proposal_package_schema_version === 1)
          return "proposal";
        if (data?.final_transfer_schema_version === 1)
          return "finalTransfer";
        return "backup";
      }
      function validateProposalWorkspace(data) {
        if (data?.proposal_package_schema_version !== 1) return;
        const originals = data.originalTolgeeJson?.translations;
        const semanticTranslations = data.tolgee?.translations;
        const workspaceRows = data.rows;
        if (!Array.isArray(originals))
          throw Error(
            "This proposal workspace is missing originalTolgeeJson.translations.",
          );
        if (!Array.isArray(semanticTranslations))
          throw Error(
            "This proposal workspace is missing tolgee.translations.",
          );
        if (
          workspaceRows.length !== originals.length ||
          semanticTranslations.length !== originals.length
        )
          throw Error(
            `This proposal workspace has inconsistent entry counts: ${originals.length} original, ${semanticTranslations.length} Tolgee, and ${workspaceRows.length} review rows.`,
          );
        const originalProjectId = data.originalTolgeeJson?.project?.id;
        const workspaceProjectId = data.tolgee?.project?.id;
        if (
          originalProjectId != null &&
          workspaceProjectId != null &&
          String(originalProjectId) !== String(workspaceProjectId)
        )
          throw Error(
            `Project ID mismatch: original project ${originalProjectId}, workspace project ${workspaceProjectId}.`,
          );
        const config = data.languageConfig || data.tolgee?.review_config;
        if (!config?.baseCode || !config?.targetCode)
          throw Error(
            "This proposal workspace is missing its base and target language configuration.",
          );
        const keyIds = new Set();
        const objectIds = new Set();
        const sameIdentity = (left, right) =>
          String(left?.key_id ?? "") === String(right?.key_id ?? "") &&
          String(left?.object_id ?? "") === String(right?.object_id ?? "") &&
          String(left?.key ?? "") === String(right?.key ?? "") &&
          String(left?.namespace ?? "") === String(right?.namespace ?? "");
        originals.forEach((original, index) => {
          const row = workspaceRows[index];
          const semantic = semanticTranslations[index];
          if (!sameIdentity(row, original) || !sameIdentity(semantic, original))
            throw Error(
              `Entry ${index + 1} does not match the original key identity or order. Generate the workspace again without reordering entries.`,
            );
          if (Number(row.originalIndex) !== index)
            throw Error(
              `Entry ${index + 1} has originalIndex ${row.originalIndex}; expected ${index}.`,
            );
          if (original.key_id != null) {
            const value = String(original.key_id);
            if (keyIds.has(value))
              throw Error(`Duplicate key_id ${value} in the proposal workspace.`);
            keyIds.add(value);
          }
          if (original.object_id != null) {
            const value = String(original.object_id);
            if (objectIds.has(value))
              throw Error(`Duplicate object_id ${value} in the proposal workspace.`);
            objectIds.add(value);
          }
        });
      }
      function syncProject() {
        let p = tolgee?.project || {};
        const zh = languageConfig.toolLanguage === "zh";
        const activeCount = rows.filter(isReviewableRow).length;
        const archivedCount = rows.filter(isReviewArchiveRow).length;
        $("projectTitle").textContent = p.name
          ? `${p.name} · ${zh ? "翻译审核" : "Translation review"}`
          : zh
            ? "翻译审核工作区"
            : "Translation review workspace";
        $("notice").textContent = zh
          ? `Tolgee 项目：${p.name || "未知"}（ID ${p.id ?? "—"}）。已加载 ${activeCount} 个活动键${archivedCount ? `；保留 ${archivedCount} 个更新后已删除键的审核历史` : ""}。源语言：${languageLabel(languageConfig.baseCode)}；目标语言：${languageLabel(languageConfig.targetCode)}。`
          : `Tolgee project: ${p.name || "Unknown"} (ID ${p.id ?? "—"}). ${activeCount} ${activeCount === 1 ? "key" : "keys"} for review.${archivedCount ? ` Review history retained for ${archivedCount} deleted keys.` : ""} ${languageLabel(languageConfig.baseCode)} → ${languageLabel(languageConfig.targetCode)}. Existing translation state is retained as metadata.`;
      }
      function readFile(file) {
        return new Promise((resolve, reject) => {
          let reader = new FileReader();
          reader.onload = () => {
            try {
              resolve(JSON.parse(reader.result));
            } catch (e) {
              reject(Error("Invalid JSON in " + file.name + ": " + e.message));
            }
          };
          reader.onerror = () => reject(Error("Could not read " + file.name));
          reader.readAsText(file);
        });
      }
      function tagMetadataTranslations(document) {
        return Array.isArray(document?.translations)
          ? document.translations
          : [];
      }
      function metadataUpdateRecords(data) {
        if (
          data?.type === "tolgee_project_metadata" &&
          data?.schema_version === 1 &&
          Array.isArray(data.keys)
        )
          return data.keys;
        if (Array.isArray(data?.translations)) return data.translations;
        if (data?.type === "tolgee_key_tags" && Array.isArray(data?.keys))
          return data.keys;
        return null;
      }
      function mergeTagsIntoDocument(document, tagsByKeyId) {
        let matched = 0;
        tagMetadataTranslations(document).forEach((entry) => {
          const keyId = entry?.key_id == null
            ? ""
            : String(entry.key_id).trim();
          if (!keyId || !tagsByKeyId.has(keyId)) return;
          entry.tags = clone(tagsByKeyId.get(keyId));
          matched += 1;
        });
        return matched;
      }
      function normalizeScreenshotLinks(value) {
        if (!Array.isArray(value)) return [];
        return value
          .filter((screenshot) => screenshot && typeof screenshot === "object")
          .map((screenshot) => {
            const { _previewDataUrl, ...metadata } = screenshot;
            return { ...metadata, _previewDataUrl: null };
          });
      }
      function mergeScreenshotsIntoDocument(document, screenshotsByKeyId) {
        let matched = 0;
        tagMetadataTranslations(document).forEach((entry) => {
          const keyId = entry?.key_id == null
            ? ""
            : String(entry.key_id).trim();
          if (!keyId || !screenshotsByKeyId.has(keyId)) return;
          entry.screenshots = clone(screenshotsByKeyId.get(keyId)).map(
            ({ _previewDataUrl, ...metadata }) => metadata,
          );
          matched += 1;
        });
        return matched;
      }
      function mergeContextIntoDocument(document, contextByKeyId) {
        let matched = 0;
        tagMetadataTranslations(document).forEach((entry) => {
          const keyId = entry?.key_id == null
            ? ""
            : String(entry.key_id).trim();
          if (!keyId || !contextByKeyId.has(keyId)) return;
          entry.context_description = contextByKeyId.get(keyId);
          matched += 1;
        });
        return matched;
      }
      async function refreshKeyTags(data) {
        if (!tolgee || !rows.length)
          throw Error("Open the review project before refreshing its tags.");
        const metadataRecords = metadataUpdateRecords(data);
        if (!data?.project || !metadataRecords)
          throw Error("This is not a supported Tolgee metadata JSON file.");
        const activeProjectId = String(tolgee.project?.id ?? "").trim();
        const metadataProjectId = String(data.project?.id ?? "").trim();
        if (!activeProjectId || metadataProjectId !== activeProjectId)
          throw Error(
            `Project mismatch: this workspace is ${activeProjectId || "unknown"}, but the tag file is ${metadataProjectId || "unknown"}.`,
          );
        if (String(data.project?.branch ?? "").trim() !== "main")
          throw Error("The tag file must come from the exact main branch.");
        if (String(tolgee.project?.branch ?? "").trim() !== "main")
          throw Error("The open review workspace is not on the main branch.");
        const tagsByKeyId = new Map();
        const metadataByKeyId = new Map();
        metadataRecords.forEach((entry, index) => {
          const keyId = entry?.key_id == null
            ? ""
            : String(entry.key_id).trim();
          if (!keyId)
            throw Error(`Tag record ${index + 1} is missing key_id.`);
          if (tagsByKeyId.has(keyId))
            throw Error(`Duplicate key_id ${keyId} in the tag file.`);
          tagsByKeyId.set(keyId, normalizeKeyTags(entry.tags));
          metadataByKeyId.set(keyId, entry);
        });

        const activeKeyIds = new Set();
        let matchedRows = 0;
        rows.forEach((row) => {
          const keyId = row?.key_id == null ? "" : String(row.key_id).trim();
          if (!keyId) return;
          activeKeyIds.add(keyId);
          if (!tagsByKeyId.has(keyId)) return;
          const metadata = metadataByKeyId.get(keyId);
          if (
            metadata?.key != null &&
            String(metadata.key) !== String(row.key ?? "")
          )
            throw Error(`Key identity mismatch for key_id ${keyId}.`);
          row.tags = clone(tagsByKeyId.get(keyId));
          matchedRows += 1;
        });
        if (!matchedRows)
          throw Error("No tag records matched the open review workspace.");

        const unmatchedTagRecords = [...tagsByKeyId.keys()].filter(
          (keyId) => !activeKeyIds.has(keyId),
        );
        const activeRowsAbsentFromFile = [...activeKeyIds].filter(
          (keyId) => !tagsByKeyId.has(keyId),
        );
        mergeTagsIntoDocument(originalTolgeeJson, tagsByKeyId);
        mergeTagsIntoDocument(tolgee, tagsByKeyId);
        syncProject();
        render();
        await persist();
        notify(
          languageConfig.toolLanguage === "zh"
            ? `已刷新 ${matchedRows} 个条目的标签；审核进度保持不变。标签文件中有 ${unmatchedTagRecords.length} 个未匹配条目，工作区有 ${activeRowsAbsentFromFile.length} 个条目不在标签文件中。`
            : `Tags refreshed for ${matchedRows} entries; review progress was preserved. ${unmatchedTagRecords.length} tag-file records were unmatched, and ${activeRowsAbsentFromFile.length} workspace entries were absent from the tag file.`,
          9000,
        );
        return {
          matchedRows,
          unmatchedTagRecords: unmatchedTagRecords.length,
          activeRowsAbsentFromFile: activeRowsAbsentFromFile.length,
        };
      }
      async function refreshScreenshotLinks(data) {
        if (!tolgee || !rows.length)
          throw Error("Open the review project before refreshing screenshot links.");
        const metadataRecords = metadataUpdateRecords(data);
        if (!data?.project || !metadataRecords)
          throw Error("Choose a supported Tolgee metadata or complete import JSON.");
        const activeProjectId = String(tolgee.project?.id ?? "").trim();
        const sourceProjectId = String(data.project.id ?? "").trim();
        if (!activeProjectId || sourceProjectId !== activeProjectId)
          throw Error(
            `Project mismatch: this workspace is ${activeProjectId || "unknown"}, but the screenshot-link file is ${sourceProjectId || "unknown"}.`,
          );
        if (String(data.project.branch ?? "").trim() !== "main")
          throw Error("The screenshot-link source must come from the exact main branch.");
        const screenshotsByKeyId = new Map();
        metadataRecords.forEach((entry, index) => {
          const keyId = entry?.key_id == null
            ? ""
            : String(entry.key_id).trim();
          if (!keyId)
            throw Error(`Screenshot-link record ${index + 1} is missing key_id.`);
          if (screenshotsByKeyId.has(keyId))
            throw Error(`Duplicate key_id ${keyId} in the screenshot-link source.`);
          screenshotsByKeyId.set(
            keyId,
            normalizeScreenshotLinks(entry.screenshots),
          );
        });
        const activeKeyIds = new Set();
        let matchedRows = 0;
        rows.forEach((row) => {
          const keyId = row?.key_id == null ? "" : String(row.key_id).trim();
          if (!keyId) return;
          activeKeyIds.add(keyId);
          if (!screenshotsByKeyId.has(keyId)) return;
          row.screenshots = clone(screenshotsByKeyId.get(keyId));
          matchedRows += 1;
        });
        if (!matchedRows)
          throw Error("No screenshot-link records matched the open review workspace.");
        const unmatchedSourceRecords = [...screenshotsByKeyId.keys()].filter(
          (keyId) => !activeKeyIds.has(keyId),
        ).length;
        const activeRowsAbsentFromSource = [...activeKeyIds].filter(
          (keyId) => !screenshotsByKeyId.has(keyId),
        ).length;
        mergeScreenshotsIntoDocument(originalTolgeeJson, screenshotsByKeyId);
        mergeScreenshotsIntoDocument(tolgee, screenshotsByKeyId);
        render();
        await persist();
        const linkedRows = rows.filter((row) =>
          (row.screenshots || []).some((screenshot) => screenshotImageUrl(screenshot)),
        ).length;
        notify(
          languageConfig.toolLanguage === "zh"
            ? `已为 ${matchedRows} 个条目刷新截图链接；${linkedRows} 个当前条目有关联截图。审核进度保持不变。${unmatchedSourceRecords} 个新文件条目暂未匹配。`
            : `Screenshot links refreshed for ${matchedRows} entries; ${linkedRows} current entries have linked screenshots. Review progress was preserved. ${unmatchedSourceRecords} newer source entries were unmatched for now.`,
          9000,
        );
        return {
          matchedRows,
          linkedRows,
          unmatchedSourceRecords,
          activeRowsAbsentFromSource,
        };
      }
      async function refreshContextDescriptions(data) {
        if (!tolgee || !rows.length)
          throw Error("Open the review project before refreshing context descriptions.");
        const metadataRecords = metadataUpdateRecords(data);
        if (!data?.project || !metadataRecords)
          throw Error("Choose a supported Tolgee metadata or complete import JSON.");
        const activeProjectId = String(tolgee.project?.id ?? "").trim();
        const sourceProjectId = String(data.project.id ?? "").trim();
        if (!activeProjectId || sourceProjectId !== activeProjectId)
          throw Error(
            `Project mismatch: this workspace is ${activeProjectId || "unknown"}, but the context source is ${sourceProjectId || "unknown"}.`,
          );
        if (String(data.project.branch ?? "").trim() !== "main")
          throw Error("The context source must come from the exact main branch.");

        const contextByKeyId = new Map();
        const metadataByKeyId = new Map();
        metadataRecords.forEach((entry, index) => {
          const keyId = entry?.key_id == null
            ? ""
            : String(entry.key_id).trim();
          if (!keyId)
            throw Error(`Context record ${index + 1} is missing key_id.`);
          if (contextByKeyId.has(keyId))
            throw Error(`Duplicate key_id ${keyId} in the context source.`);
          contextByKeyId.set(
            keyId,
            typeof entry.context_description === "string"
              ? entry.context_description
              : "",
          );
          metadataByKeyId.set(keyId, entry);
        });

        const activeKeyIds = new Set();
        let matchedRows = 0;
        let changedRows = 0;
        rows.forEach((row) => {
          const keyId = row?.key_id == null ? "" : String(row.key_id).trim();
          if (!keyId) return;
          activeKeyIds.add(keyId);
          if (!contextByKeyId.has(keyId)) return;
          const metadata = metadataByKeyId.get(keyId);
          if (
            metadata?.key != null &&
            String(metadata.key) !== String(row.key ?? "")
          )
            throw Error(`Key identity mismatch for key_id ${keyId}.`);
          const nextContext = contextByKeyId.get(keyId);
          if (String(row.context_description ?? "") !== nextContext)
            changedRows += 1;
          row.context_description = nextContext;
          matchedRows += 1;
        });
        if (!matchedRows)
          throw Error("No context records matched the open review workspace.");

        const unmatchedSourceRecords = [...contextByKeyId.keys()].filter(
          (keyId) => !activeKeyIds.has(keyId),
        ).length;
        const activeRowsAbsentFromSource = [...activeKeyIds].filter(
          (keyId) => !contextByKeyId.has(keyId),
        ).length;
        mergeContextIntoDocument(originalTolgeeJson, contextByKeyId);
        mergeContextIntoDocument(tolgee, contextByKeyId);
        render();
        await persist();
        const rowsWithContext = rows.filter(
          (row) => String(row.context_description ?? "").trim().length > 0,
        ).length;
        notify(
          languageConfig.toolLanguage === "zh"
            ? `已为 ${matchedRows} 个条目刷新上下文说明；${changedRows} 个条目有更新，${rowsWithContext} 个当前条目包含上下文。审核进度保持不变。`
            : `Context descriptions refreshed for ${matchedRows} entries; ${changedRows} changed and ${rowsWithContext} current entries now have context. Review progress was preserved.`,
          9000,
        );
        return {
          matchedRows,
          changedRows,
          rowsWithContext,
          unmatchedSourceRecords,
          activeRowsAbsentFromSource,
        };
      }
      async function refreshProjectMetadata(data) {
        if (
          data?.type !== "tolgee_project_metadata" ||
          data?.schema_version !== 1 ||
          !Array.isArray(data?.keys)
        )
          throw Error(
            "Choose a supported Tolgee project-metadata JSON containing tags, screenshots, and context.",
          );
        const tagResult = await refreshKeyTags(data);
        const screenshotResult = await refreshScreenshotLinks(data);
        const contextResult = await refreshContextDescriptions(data);
        notify(
          languageConfig.toolLanguage === "zh"
            ? `项目元数据已刷新：${tagResult.matchedRows} 个标签记录、${screenshotResult.linkedRows} 个带截图的条目、${contextResult.rowsWithContext} 个带上下文的条目。审核进度保持不变。`
            : `Project metadata refreshed: ${tagResult.matchedRows} tag records, ${screenshotResult.linkedRows} entries with screenshots, and ${contextResult.rowsWithContext} entries with context. Review progress was preserved.`,
          10000,
        );
        return { tagResult, screenshotResult, contextResult };
      }
      function projectUpdateKeyId(value, label = "entry") {
        const keyId = value?.key_id == null
          ? ""
          : String(value.key_id).trim();
        if (!keyId) throw Error(`${label} is missing key_id.`);
        return keyId;
      }
      function projectUpdateFingerprint(document) {
        const translations = Array.isArray(document?.translations)
          ? document.translations
          : [];
        const canonical = translations.map((entry, index) => [
          projectUpdateKeyId(entry, `Latest entry ${index + 1}`),
          String(entry.key ?? ""),
          String(entry.namespace ?? ""),
          readLanguageValue(entry, languageConfig.baseCode, "base"),
        ]);
        let hash = 2166136261;
        const text = JSON.stringify(canonical);
        for (let index = 0; index < text.length; index += 1) {
          hash ^= text.charCodeAt(index);
          hash = Math.imul(hash, 16777619);
        }
        return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}-${translations.length}`;
      }
      function validateLatestProjectUpdateDocument(data) {
        if (!data || !Array.isArray(data.translations) || !data.translations.length || !data.project ||
            data.export_metadata?.project_update_subset || data.project_update_manifest)
          throw Error("Choose a complete latest Tolgee JSON with project metadata and translations[].");
        const activeProjectId = String(tolgee?.project?.id ?? "").trim();
        const latestProjectId = String(data.project.id ?? "").trim();
        if (!activeProjectId || latestProjectId !== activeProjectId)
          throw Error(
            `Project mismatch: the open workspace is ${activeProjectId || "unknown"}, but the latest JSON is ${latestProjectId || "unknown"}.`,
          );
        if (String(data.project.branch ?? "").trim() !== "main")
          throw Error("The latest Tolgee JSON must come from the exact main branch.");
        const expectedBase = String(exactLanguageTag("base") || "").trim();
        const expectedTarget = String(exactLanguageTag("target") || "").trim();
        const latestBase = String(data.project.base_language_tag || "").trim();
        const latestTarget = String(data.project.target_language_tag || "").trim();
        if (latestBase && expectedBase && latestBase !== expectedBase)
          throw Error(`Base-language mismatch: expected ${expectedBase}, received ${latestBase}.`);
        if (latestTarget && expectedTarget && latestTarget !== expectedTarget)
          throw Error(`Target-language mismatch: expected ${expectedTarget}, received ${latestTarget}.`);
        const seen = new Set();
        data.translations.forEach((entry, index) => {
          const keyId = projectUpdateKeyId(entry, `Latest entry ${index + 1}`);
          if (seen.has(keyId))
            throw Error(`Duplicate key_id ${keyId} in the latest Tolgee JSON.`);
          seen.add(keyId);
        });
      }
      function analyzeProjectUpdate(latestData) {
        validateLatestProjectUpdateDocument(latestData);
        const parsedLatest = parseTolgee(clone(latestData)).parsed;
        const latestByKeyId = new Map();
        parsedLatest.forEach((row) => {
          latestByKeyId.set(projectUpdateKeyId(row, "Latest review row"), row);
        });
        const existingByKeyId = new Map();
        rows.forEach((row, index) => {
          const keyId = projectUpdateKeyId(row, `Existing review row ${index + 1}`);
          if (existingByKeyId.has(keyId))
            throw Error(`Duplicate key_id ${keyId} in the current review workspace.`);
          existingByKeyId.set(keyId, row);
        });
        const added = [];
        const sourceChanged = [];
        const renamed = [];
        const externalTargetChanged = [];
        parsedLatest.forEach((latestRow, index) => {
          const keyId = String(latestRow.key_id);
          const existing = existingByKeyId.get(keyId);
          const entry = latestData.translations[index];
          if (existing && !Object.hasOwn(entry, "tags") && !Object.hasOwn(entry, "keyTags"))
            latestRow.tags = normalizeKeyTags(existing.tags);
          if (isPendingDeletion(latestRow)) return;
          if (!existing) {
            added.push({ keyId, index, latestRow });
            return;
          }
          if (String(existing.chinese ?? "") !== String(latestRow.chinese ?? ""))
            sourceChanged.push({ keyId, index, latestRow, existing });
          if (
            String(existing.key ?? "") !== String(latestRow.key ?? "") ||
            String(existing.namespace ?? "") !== String(latestRow.namespace ?? "")
          )
            renamed.push({ keyId, index, latestRow, existing });
          if (
            String(existing._originalEnglish ?? existing.english ?? "") !==
            String(latestRow.english ?? "")
          )
            externalTargetChanged.push({ keyId, index, latestRow, existing });
        });
        const deleted = rows
          .filter((row) => !isPendingDeletion(row) && !latestByKeyId.has(String(row.key_id)))
          .map((row) => ({ keyId: String(row.key_id), existing: row }));
        const requiresTranslation = [...added, ...sourceChanged].sort(
          (left, right) => left.index - right.index,
        );
        return {
          parsedLatest,
          reviewCount: parsedLatest.filter(isReviewableRow).length,
          latestByKeyId,
          existingByKeyId,
          added,
          sourceChanged,
          renamed,
          externalTargetChanged,
          deleted,
          requiresTranslation,
          fingerprint: projectUpdateFingerprint(latestData),
        };
      }
      function projectUpdateSummaryText(analysis) {
        const unchanged = Math.max(
          0,
          analysis.reviewCount -
            analysis.added.length -
            analysis.sourceChanged.length,
        );
        const zh = languageConfig.toolLanguage === "zh";
        return zh
          ? `最新审核键：${analysis.reviewCount}\n保持现有审核进度：${unchanged}\n新增键：${analysis.added.length}\n源文本已更改：${analysis.sourceChanged.length}\n重命名/移动：${analysis.renamed.length}\n外部目标译文已更改：${analysis.externalTargetChanged.length}\n更新后已删除（保留审核历史）：${analysis.deleted.length}\n需要 ChatGPT 提案：${analysis.requiresTranslation.length}`
          : `Keys for review: ${analysis.reviewCount}\nExisting review progress preserved: ${unchanged}\nNew keys: ${analysis.added.length}\nSource text changed: ${analysis.sourceChanged.length}\nRenamed or moved: ${analysis.renamed.length}\nExternal target changes: ${analysis.externalTargetChanged.length}\nDeleted after update (review history preserved): ${analysis.deleted.length}\nEntries requiring ChatGPT proposals: ${analysis.requiresTranslation.length}`;
      }
      function buildProjectUpdateTranslationInput(latestData, analysis) {
        const input = clone(latestData);
        input.translations = analysis.requiresTranslation.map(
          ({ index }) => clone(latestData.translations[index]),
        );
        input.project_update_manifest = {
          schema_version: 1,
          type: "utranslate_project_update_translation_input",
          created_at: new Date().toISOString(),
          project_id: String(latestData.project.id),
          branch: "main",
          latest_project_fingerprint: analysis.fingerprint,
          previous_workspace_entries: rows.filter(isReviewableRow).length,
          latest_active_entries: analysis.reviewCount,
          added_key_ids: analysis.added.map((item) => item.keyId),
          source_changed_key_ids: analysis.sourceChanged.map((item) => item.keyId),
          deleted_key_ids: analysis.deleted.map((item) => item.keyId),
          renamed_key_ids: analysis.renamed.map((item) => item.keyId),
          external_target_changed_key_ids: analysis.externalTargetChanged.map(
            (item) => item.keyId,
          ),
          required_proposal_key_ids: analysis.requiresTranslation.map(
            (item) => item.keyId,
          ),
        };
        input.export_metadata = {
          ...(input.export_metadata || {}),
          total_keys: input.translations.length,
          project_update_subset: true,
          latest_full_project_total_keys: analysis.parsedLatest.length,
        };
        return input;
      }
      function updateRowWithLatestMetadata(row, latestRow, fullIndex) {
        return {
          ...row,
          tags: clone(latestRow.tags),
          key: latestRow.key,
          object_id: latestRow.object_id,
          key_id: latestRow.key_id,
          namespace: latestRow.namespace,
          chinese: latestRow.chinese,
          translation_state: latestRow.translation_state,
          translation_state_raw: latestRow.translation_state_raw,
          context_description: latestRow.context_description,
          screenshots: clone(latestRow.screenshots || []),
          originalIndex: fullIndex,
          _sourceField: latestRow._sourceField,
          _targetField: latestRow._targetField,
          _originalIsPlural: latestRow._originalIsPlural,
          _originalPluralArgName: latestRow._originalPluralArgName,
          _deletedAfterUpdate: false,
          deletedAfterUpdateAt: null,
        };
      }
      async function prepareProjectUpdate(latestData) {
        if (!tolgee || !rows.length)
          throw Error("Open the existing review project before preparing an update.");
        const analysis = analyzeProjectUpdate(latestData);
        const summary = projectUpdateSummaryText(analysis);
        $("projectUpdateSummary").textContent = summary;
        $("projectUpdateSummary").hidden = false;
        if (!analysis.requiresTranslation.length) {
          $("projectUpdateSummary").textContent += languageConfig.toolLanguage === "zh"
            ? "\n无需翻译提案，可直接应用更新。"
            : "\nNo proposals are needed. You can apply this update directly.";
          return analysis;
        }
        const input = buildProjectUpdateTranslationInput(latestData, analysis);
        const filename = safeProjectFilename(
          latestData.project,
          "project_update_translation_input",
        );
        offerJsonExport(filename, JSON.stringify(input, null, 2));
        notify(
          `${languageConfig.toolLanguage === "zh" ? "已生成项目更新翻译输入" : "Project-update translation input created"}: ${analysis.requiresTranslation.length} ${languageConfig.toolLanguage === "zh" ? "条" : "entries"}.`,
          7000,
        );
        return analysis;
      }
      function projectUpdateProposals(analysis, proposalWorkspace) {
        if (!analysis.requiresTranslation.length && !proposalWorkspace) return new Map();
        if (proposalWorkspace?.proposal_package_schema_version !== 1)
          throw Error("Choose the combined proposal workspace returned by the translation prompt.");
        validateProposalWorkspace(proposalWorkspace);
        const manifest =
          proposalWorkspace.originalTolgeeJson?.project_update_manifest ||
          proposalWorkspace.tolgee?.project_update_manifest;
        if (
          manifest?.schema_version !== 1 ||
          manifest?.type !== "utranslate_project_update_translation_input"
        )
          throw Error("The translated proposal workspace is not a project-update file created by this tool.");
        if (String(manifest.project_id ?? "") !== String(tolgee.project.id))
          throw Error("The translated update belongs to a different project.");
        if (manifest.latest_project_fingerprint !== analysis.fingerprint)
          throw Error("The translated update and latest Tolgee JSON are from different project versions.");
        const expectedIds = analysis.requiresTranslation.map((item) => item.keyId);
        const manifestIds = Array.isArray(manifest.required_proposal_key_ids)
          ? manifest.required_proposal_key_ids.map(String)
          : [];
        if (
          expectedIds.length !== manifestIds.length ||
          expectedIds.some((keyId, index) => keyId !== manifestIds[index])
        )
          throw Error("The translated update does not cover the currently required key set.");
        const proposalByKeyId = new Map();
        proposalWorkspace.rows.forEach((row, index) => {
          const keyId = projectUpdateKeyId(row, `Translated update row ${index + 1}`);
          if (proposalByKeyId.has(keyId))
            throw Error(`Duplicate key_id ${keyId} in the translated update.`);
          proposalByKeyId.set(keyId, normalizePersistedRow(clone(row)));
        });
        if (
          proposalByKeyId.size !== expectedIds.length ||
          expectedIds.some((keyId) => !proposalByKeyId.has(keyId))
        )
          throw Error("The translated update is incomplete or contains unexpected entries.");
        return proposalByKeyId;
      }

      async function applyProjectUpdate(latestData, proposalWorkspace) {
        if (!tolgee || !rows.length)
          throw Error("Open the existing review project before applying an update.");
        if (cloudClient && cloudUser && cloudWorkspaceId) {
          const currentCloud = await cloudClient
            .from("review_workspaces")
            .select("id,sync_version")
            .eq("id", cloudWorkspaceId)
            .maybeSingle();
          if (currentCloud.error) throw currentCloud.error;
          if (
            currentCloud.data &&
            String(currentCloud.data.sync_version ?? "") !==
              String(cloudWorkspaceVersion ?? "")
          )
            throw Error(
              "The cloud project changed after it was opened. Reopen it from the dashboard before applying the update so newer reviewer progress is not overwritten.",
            );
        }
        const analysis = analyzeProjectUpdate(latestData);
        const proposalByKeyId = projectUpdateProposals(analysis, proposalWorkspace);
        const summary = projectUpdateSummaryText(analysis);
        $("projectUpdateSummary").textContent = summary;
        $("projectUpdateSummary").hidden = false;
        if (
          !confirm(
            `${summary}\n\nApply this update? An automatic pre-update backup will download first.`,
          )
        )
          return null;

        const preUpdateSnapshot = workspaceSnapshot({ backup: true });
        preUpdateSnapshot.pre_project_update_backup = true;
        preUpdateSnapshot.pre_project_update_created_at = new Date().toISOString();
        download(
          safeProjectFilename(tolgee.project, "pre_update_backup"),
          JSON.stringify(preUpdateSnapshot, null, 2),
        );

        const sourceChangedIds = new Set(
          analysis.sourceChanged.map((item) => item.keyId),
        );
        const now = new Date().toISOString();
        const activeRows = analysis.parsedLatest.map((latestRow, index) => {
          const keyId = String(latestRow.key_id);
          const existing = analysis.existingByKeyId.get(keyId);
          let nextRow;
          if (isPendingDeletion(latestRow) &&
              (!existing || String(existing.chinese ?? "") !== latestRow.chinese)) {
            // Keep the complete latest source even when no proposal was requested.
            nextRow = latestRow;
          } else if (!existing || sourceChangedIds.has(keyId)) {
            nextRow = proposalByKeyId.get(keyId);
            if (!nextRow)
              throw Error(`No translated proposal was supplied for key_id ${keyId}.`);
            nextRow = clone(nextRow);
            nextRow._addedByProjectUpdate = !existing;
            nextRow._sourceChangedByProjectUpdate = !!existing;
            nextRow.projectUpdatedAt = now;
          } else {
            nextRow = clone(existing);
            const previousOriginalTarget = String(
              existing._originalEnglish ?? existing.english ?? "",
            );
            if (previousOriginalTarget !== String(latestRow.english ?? "")) {
              nextRow._externalTargetChangedAfterUpdate = true;
              nextRow.latestExternalTarget = latestRow.english;
            }
          }
          return normalizePersistedRow(
            updateRowWithLatestMetadata(nextRow, latestRow, index),
          );
        });
        const activeIds = new Set(activeRows.map((row) => String(row.key_id)));
        const archivedDeletedRows = rows
          .filter((row) => !activeIds.has(String(row.key_id)))
          .map((row, index) => ({
            ...clone(row),
            _deletedAfterUpdate: true,
            deletedAfterUpdateAt: row.deletedAfterUpdateAt || now,
            originalIndex: activeRows.length + index,
          }));

        originalTolgeeJson = clone(latestData);
        tolgee = clone(latestData);
        tolgee.review_config = clone(languageConfig);
        rows = [...activeRows, ...archivedDeletedRows].map(normalizePersistedRow);
        proposalCount = activeRows.filter((row) => isReviewableRow(row) && hasProposal(row)).length;
        currentView = analysis.requiresTranslation.length ? "pending" : "all";
        page = 1;
        pageByView = { [currentView]: 1 };
        icuRawVisible.clear();
        syncProject();
        render();
        await persist();
        const archiveCount = archivedDeletedRows.filter(isReviewArchiveRow).length;
        notify(
          languageConfig.toolLanguage === "zh"
            ? `项目已更新：${analysis.reviewCount} 个审核键，${archiveCount} 个已删除键保留审核历史。`
            : `Project updated with ${analysis.reviewCount} keys for review. Review history was preserved for ${archiveCount} deleted keys.`,
          9000,
        );
        return { analysis, activeRows, archivedDeletedRows };
      }
      function openImport() {
        $("modalError").textContent = "";
        $("tolgeeFile").value = "";
        $("proposalFile").value = "";
        $("screenshotsFolder").value = "";
        const baseField =
            LANGUAGES[languageConfig.baseCode]?.field ||
            languageConfig.baseCode,
          targetField =
            LANGUAGES[languageConfig.targetCode]?.field ||
            languageConfig.targetCode;
        $("modalIntro").textContent =
          languageConfig.toolLanguage === "zh"
            ? `当前语言设置：${languageLabel(languageConfig.baseCode)} → ${languageLabel(languageConfig.targetCode)}。请确认 Tolgee JSON 的每个翻译条目包含源语言字段（例如 ${baseField}）和目标语言字段（例如 ${targetField} 或 target_text）。提案 JSON 可单独导入。`
            : `Selected languages: ${languageLabel(languageConfig.baseCode)} → ${languageLabel(languageConfig.targetCode)}. Ensure each Tolgee translation entry contains the source-language field (for example ${baseField}) and target-language field (for example ${targetField} or target_text). The proposal JSON can be imported separately.`;
        $("importModal").classList.add("open");
      }
      function screenshotReferenceCount() {
        return rows.filter(isReviewableRow).reduce(
          (n, r) =>
            n + (Array.isArray(r.screenshots) ? r.screenshots.length : 0),
          0,
        );
      }
      function screenshotUrlCount() {
        return rows.filter(isReviewableRow).reduce(
          (count, row) =>
            count +
            (Array.isArray(row.screenshots)
              ? row.screenshots.filter((screenshot) =>
                  Boolean(screenshotImageUrl(screenshot)),
                ).length
              : 0),
          0,
        );
      }
      function finishSetup() {
        cloudDashboardIsHome = false;
        updateDashboardHomeControls();
        showWorkspaceScreen();
        return true;
      }
      function refreshSetup() {
        const hasSource = !!tolgee;
        const reviewCount = rows.filter(isReviewableRow).length;
        $("setupBaseLanguage").disabled = hasSource;
        $("setupTargetLanguage").disabled = hasSource;
        const nshots = screenshotReferenceCount();
        const screenshotUrls = screenshotUrlCount();
        $("setupJsonStatus").textContent = hasSource
          ? languageConfig.toolLanguage === "zh"
            ? `已从 ${tolgee.project?.name || "项目"}（ID ${tolgee.project?.id ?? "—"}）导入 ${reviewCount} 个审核键。`
            : `Loaded ${reviewCount} keys for review from ${tolgee.project?.name || "project"} (ID ${tolgee.project?.id ?? "—"}).`
          : languageConfig.toolLanguage === "zh"
            ? "尚未打开审核工作区。"
            : "No review workspace opened yet.";
        $("setupJsonStatus").className =
          "setup-status" + (hasSource ? " ok" : "");
        $("setupImportScreenshots").disabled = true;
        $("setupImportScreenshots").hidden = true;
        $("setupSkipScreenshots").hidden = true;
        if (!hasSource) {
          $("setupScreenshotStatus").textContent =
            languageConfig.toolLanguage === "zh"
              ? "打开工作区后，Tolgee 截图链接会自动加载。"
              : "Tolgee screenshot links will load automatically after opening the workspace.";
          $("setupScreenshotStatus").className = "setup-status";
        } else if (nshots === 0 || screenshotUrls === 0) {
          $("setupScreenshotStatus").textContent =
            languageConfig.toolLanguage === "zh"
              ? "此项目没有关联的截图。"
              : "No screenshots are linked to this project.";
          $("setupScreenshotStatus").className = "setup-status ok";
        } else {
          $("setupScreenshotStatus").textContent =
            languageConfig.toolLanguage === "zh"
              ? `${screenshotUrls} 个 Tolgee 截图链接将自动加载。`
              : `${screenshotUrls} Tolgee screenshot link(s) will load automatically.`;
          $("setupScreenshotStatus").className = "setup-status ok";
        }
        setupScreenshotsHandled = hasSource;
        const ready = hasSource;
        if (nativeApp) {
          $("setupFolderStep").classList.toggle("setup-step-locked", !ready);
          $("setupChooseFolder").disabled = true;
          $("setupContinueBrowser").hidden = true;
          $("setupContinueBrowser").disabled = true;
          $("setupFolderStatus").textContent = ready
            ? languageConfig.toolLanguage === "zh"
              ? "无需选择文件夹。进度会保存在应用中，并自动备份到 Documents/uTranslate/autosave/。"
              : "No folder is needed. Progress is saved inside the app and backed up automatically to Documents/uTranslate/autosave/."
            : languageConfig.toolLanguage === "zh"
              ? "请先完成第 2 步。"
              : "Complete step 2 before continuing.";
          $("setupFolderStatus").className =
            "setup-status" + (ready ? " ok" : "");
          return;
        }
        $("setupFolderStep").classList.toggle("setup-step-locked", !ready);
        $("setupChooseFolder").disabled = !ready;
        $("setupContinueBrowser").hidden = true;
        $("setupContinueBrowser").disabled = true;
        $("setupFolderStatus").textContent = ready
          ? window.showDirectoryPicker
            ? languageConfig.toolLanguage === "zh"
              ? "请选择保存文件夹。未选择文件夹时，无法启动新项目工作区。"
              : "Select the saving folder. A new project workspace cannot start until a folder is selected."
            : languageConfig.toolLanguage === "zh"
              ? "此浏览器不支持文件夹访问。请使用支持文件夹访问的 Chrome 或 Edge。"
              : "This browser does not support folder access. Use Chrome or Edge with folder-access support."
          : languageConfig.toolLanguage === "zh"
            ? "请先完成第 2 步。"
            : "Complete step 2 before continuing.";
        $("setupFolderStatus").className =
          "setup-status" +
          (ready ? (window.showDirectoryPicker ? "" : " error") : "");
      }
      async function setToolLanguage(value, announce = true) {
        languageConfig = {
          ...languageConfig,
          toolLanguage: value === "zh" ? "zh" : "en",
        };
        if (tolgee) tolgee.review_config = clone(languageConfig);
        applyToolLanguage();
        refreshSetup();
        render();
        await persist();
        if (announce)
          notify(
            languageConfig.toolLanguage === "zh"
              ? "界面语言已切换。"
              : "Interface language changed.",
          );
      }
      document.querySelectorAll("[data-tool-language-selector]").forEach(
        (selector) =>
          selector.addEventListener("change", () =>
            setToolLanguage(selector.value),
          ),
      );
      document.querySelectorAll("[data-theme-selector]").forEach((selector) =>
        selector.addEventListener("change", () => {
          applyTheme(selector.value);
        }),
      );
      function chooseWorkspaceScreenshots() {
        $("setupScreenshotsInput").value = "";
        $("setupScreenshotsInput").click();
      }
      $("importFilesTop").addEventListener("click", chooseWorkspaceScreenshots);
      $("importScreenshotsTop").addEventListener("click", chooseWorkspaceScreenshots);
      $("setupImportJsons").addEventListener("click", openImport);
      function openRestoreBackupModal(context = "workspace") {
        restoreModalContext = context;
        nativeRestoreBackupSelection = null;
        $("restoreBackupFile").value = "";
        $("restoreScreenshotsFolder").value = "";
        $("restoreBackupError").textContent = "";
        $("continueRestoreBackup").disabled = true;
        const nativePickerAvailable =
          window.UTranslateNative?.isNative === true &&
          typeof window.UTranslateNative.pickJsonFile === "function";
        $("restoreBackupFile").hidden = nativePickerAvailable;
        $("nativeRestoreBackupPicker").hidden = !nativePickerAvailable;
        $("nativeRestoreBackupName").hidden = true;
        $("nativeRestoreBackupName").textContent = "";
        const doubleCheck = context === "doubleCheck";
        const setup = context === "setup";
        const zh = languageConfig.toolLanguage === "zh";
        $("restoreBackupTitle").textContent = doubleCheck
          ? zh ? "进行双重复核" : "Conduct double check"
          : setup
            ? tr("restoreTitle")
            : zh ? "恢复审核进度" : "Restore review progress";
        $("restoreBackupIntro").textContent = doubleCheck
          ? zh
            ? "请选择进度备份 JSON。Tolgee 截图链接会自动加载；无需原始 JSON 或提案 JSON。"
            : "Select a progress backup JSON. Tolgee screenshot links load automatically; no original or proposal JSON is required."
          : setup
            ? tr("restoreIntro")
            : zh
              ? "请选择进度备份 JSON。Tolgee 截图链接会自动加载。"
              : "Select the progress backup JSON. Tolgee screenshot links load automatically.";
        $("restoreBackupFileLabel").textContent = setup
          ? tr("restoreFile")
          : zh ? "进度备份 JSON（必需）" : "Progress backup JSON (required)";
        $("continueRestoreBackup").textContent = setup
          ? tr("continueRestore")
          : zh ? "继续恢复" : "Continue restore";
        $("restoreBackupModal").classList.add("open");
      }
      function closeRestoreBackupModal() {
        $("restoreBackupModal").classList.remove("open");
        $("restoreBackupError").textContent = "";
      }
      async function finishRestoredSetup(openedData = null) {
        const kind = reviewWorkspaceKind(openedData);
        const zh = languageConfig.toolLanguage === "zh";
        const action =
          kind === "proposal"
            ? zh ? "已打开新的提案工作区" : "Opened new proposal workspace"
            : kind === "finalTransfer"
              ? zh ? "已打开最终交接工作区" : "Opened final-transfer workspace"
              : zh ? "已恢复审核工作区" : "Restored review workspace";
        setupScreenshotsHandled = true;
        refreshSetup();
        $("setupJsonStatus").textContent =
          `${action}: ${rows.filter(isReviewableRow).length} ${zh ? "条目，项目" : "entries from"} ${tolgee.project?.name || (zh ? "项目" : "project")} (ID ${tolgee.project?.id ?? "—"}).`;
        $("setupJsonStatus").className = "setup-status ok";
        $("setupScreenshotStatus").textContent = screenshotUrlCount()
          ? languageConfig.toolLanguage === "zh"
            ? "审核决定已恢复，Tolgee 截图链接会自动加载。"
            : "Review decisions were restored. Tolgee screenshot links load automatically."
          : languageConfig.toolLanguage === "zh"
            ? "审核决定已恢复。此项目没有关联的截图。"
            : "Review decisions were restored. No screenshots are linked to this project.";
        $("setupScreenshotStatus").className = "setup-status ok";
        $("setupSkipScreenshots").hidden = true;
        finishSetup(true);
        // Screenshot files are attached after importBackup renders the rows.
        // Render once more so restored cards immediately receive their images.
        render();
        await persist();
      }
      $("setupRestoreBackup").addEventListener("click", () =>
        openRestoreBackupModal("setup"),
      );
      $("setupDoubleCheck").addEventListener("click", () =>
        openRestoreBackupModal("doubleCheck"),
      );
      $("setupGenerateFinalPackage").addEventListener(
        "click",
        chooseFinalTransferFile,
      );
      $("finalTransferInput").addEventListener("change", async () => {
        const input = $("finalTransferInput");
        const file = input.files[0];
        if (!file) return;
        try {
          const transfer = await readFile(file);
          const reviewPackage = buildPackageFromFinalTransfer(transfer);
          downloadBlob(reviewPackage.filename, reviewPackage.blob);
          notify(
            languageConfig.toolLanguage === "zh"
              ? `最终包已生成：${reviewPackage.filename}。其中包含最终审核 JSON 和审核报告。`
              : `Final package generated: ${reviewPackage.filename}. It contains the final reviewed JSON and review report.`,
            7000,
          );
        } catch (error) {
          logClientError("Final package generation failed", error);
          notify(
            (languageConfig.toolLanguage === "zh"
              ? "无法生成最终包："
              : "Could not generate final package: ") +
              (error.message || "unknown error"),
            9000,
          );
        } finally {
          input.value = "";
        }
      });
      function validateDoubleCheckBackup(data) {
        return finalTransferReadiness(workspaceRowsWithTags(data), false);
      }
      $("restoreBackupFile").addEventListener("change", () => {
        $("continueRestoreBackup").disabled =
          !$("restoreBackupFile").files[0];
        $("restoreBackupError").textContent = "";
      });
      $("nativeRestoreBackupPicker").addEventListener("click", async () => {
        $("restoreBackupError").textContent = "";
        try {
          const selected = await window.UTranslateNative.pickJsonFile();
          if (!selected) return;
          nativeRestoreBackupSelection = selected;
          $("nativeRestoreBackupName").textContent = selected.name;
          $("nativeRestoreBackupName").hidden = false;
          $("continueRestoreBackup").disabled = false;
        } catch (error) {
          if (/cancel/i.test(String(error?.message || error))) return;
          logClientError("Native JSON selection failed", error);
          $("restoreBackupError").textContent =
            `Could not open the selected JSON: ${error?.message || error}`;
        }
      });
      ["closeRestoreBackup", "cancelRestoreBackup"].forEach(
        (id) => ($(id).onclick = closeRestoreBackupModal),
      );
      $("restoreBackupModal").addEventListener("click", (event) => {
        if (event.target.id === "restoreBackupModal")
          closeRestoreBackupModal();
      });
      $("continueRestoreBackup").onclick = async () => {
        const backupFile = $("restoreBackupFile").files[0];
        if (!backupFile && !nativeRestoreBackupSelection) return;
        $("continueRestoreBackup").disabled = true;
        $("restoreBackupError").textContent = "";
        try {
          const backup = nativeRestoreBackupSelection
            ? JSON.parse(nativeRestoreBackupSelection.text)
            : await readFile(backupFile);
          if (
            !backup ||
            backup.backup_schema_version !== 1 ||
            !backup.tolgee ||
            !Array.isArray(backup.rows)
          )
            throw Error(
              "This is not a valid review workspace. Choose a proposal workspace, progress backup, or final-transfer JSON created for this tool.",
            );
          validateProposalWorkspace(backup);
          if (restoreModalContext === "doubleCheck") {
            const issues = validateDoubleCheckBackup(backup);
            if (
              issues.pending.length ||
              issues.uncheckedUnchanged.length ||
              issues.needsClarification.length ||
              issues.unableToTranslate.length
            ) {
              const details = [
                issues.pending.length ? `${issues.pending.length} pending entr${issues.pending.length === 1 ? "y" : "ies"}` : "",
                issues.uncheckedUnchanged.length ? `${issues.uncheckedUnchanged.length} unchecked unchanged proposal${issues.uncheckedUnchanged.length === 1 ? "" : "s"}` : "",
                issues.needsClarification.length ? `${issues.needsClarification.length} entr${issues.needsClarification.length === 1 ? "y" : "ies"} needing human clarification` : "",
                issues.unableToTranslate.length ? `${issues.unableToTranslate.length} unable-to-translate entr${issues.unableToTranslate.length === 1 ? "y" : "ies"}` : "",
              ].filter(Boolean).join(", ");
              throw Error(`Double-check requires a completed review backup. This backup still contains ${details}. Finish the normal review workflow first, then download a new backup.`);
            }
          }
          autosaveFileHandle = null;
          autosaveDirectoryHandle = null;
          await clearStoredHandle("autosaveFileHandle");
          await clearStoredHandle("autosaveDirectoryHandle");
          setAutosaveStatus(
            nativeApp
              ? "Review workspace opened. Progress will be saved automatically on this device."
              : cloudUser
                ? "Review workspace opened. Cloud synchronization is active."
                : "Review workspace opened. Sign in to synchronize it online, or download a manual backup.",
          );
          if (restoreModalContext !== "doubleCheck")
            configureDoubleCheckMode(false);
          importBackup(backup);
          closeRestoreBackupModal();
          if (restoreModalContext === "doubleCheck") {
            configureDoubleCheckMode(true);
            currentView = "doubleToCheck";
            closeRestoreBackupModal();
            finishSetup(true);
            refreshSetup();
            render();
            await persist();
            const reviewCount = rows.filter(isReviewableRow).length;
            notify(
              languageConfig.toolLanguage === "zh"
                ? `双重复核已开始：${reviewCount} 条字符串已加载。`
                : `Double-check started with ${reviewCount} strings loaded.`,
              5000,
            );
          } else if (restoreModalContext === "setup")
            await finishRestoredSetup(backup);
          else {
            setupScreenshotsHandled = true;
            document
              .querySelectorAll(".nav[data-view]")
              .forEach((button) =>
                button.classList.toggle(
                  "active",
                  button.dataset.view === currentView,
                ),
              );
            refreshSetup();
            render();
            await persist();
          }
          const kind = reviewWorkspaceKind(backup);
          const openedLabel =
            kind === "proposal"
              ? languageConfig.toolLanguage === "zh" ? "提案工作区已打开" : "Proposal workspace opened"
              : kind === "finalTransfer"
                ? languageConfig.toolLanguage === "zh" ? "最终交接工作区已打开" : "Final-transfer workspace opened"
                : languageConfig.toolLanguage === "zh" ? "审核工作区已恢复" : "Review workspace restored";
          notify(
            `${openedLabel}${screenshotUrlCount() ? languageConfig.toolLanguage === "zh" ? "；Tolgee 截图链接会自动加载" : "; Tolgee screenshot links load automatically" : languageConfig.toolLanguage === "zh" ? "；此项目没有关联的截图" : "; no screenshots are linked to this project"}.`,
          );
          nativeRestoreBackupSelection = null;
        } catch (e) {
          logClientError("Review workspace opening failed", e);
          $("restoreBackupError").textContent =
            (languageConfig.toolLanguage === "zh"
              ? "无法打开审核工作区："
              : "Could not open review workspace: ") + e.message;
          $("continueRestoreBackup").disabled = false;
        }
      };
      $("setupImportScreenshots").addEventListener("click", () =>
        $("setupScreenshotsInput").click(),
      );
      $("setupSkipScreenshots").addEventListener("click", () => {
        setupScreenshotsHandled = true;
        refreshSetup();
        notify(
          "Screenshot step skipped. Screenshot metadata is retained, but images not loaded will not display.",
        );
      });
      $("setupChooseFolder").addEventListener("click", () =>
        chooseAutosaveFile(true),
      );
      $("setupContinueBrowser").addEventListener("click", () => {
        notify(
          languageConfig.toolLanguage === "zh"
            ? "新项目必须先选择保存文件夹。请使用支持文件夹访问的 Chrome 或 Edge。"
            : "A new project requires a selected saving folder. Please use Chrome or Edge with folder-access support.",
        );
      });
      $("setupScreenshotsInput").addEventListener("change", async () => {
        const files = [...$("setupScreenshotsInput").files];
        if (!files.length) return;
        try {
          const result = await attachScreenshotFiles(files);
          setupScreenshotsHandled = true;
          refreshSetup();
          render();
          await persist();
          notify(
            languageConfig.toolLanguage === "zh"
              ? `已选择 ${result.selected} 个图片文件；匹配 ${result.matched} 个截图引用${result.missing ? `；${result.missing} 个引用未找到` : ""}。`
              : `${result.selected} image file(s) selected; ${result.matched} screenshot reference(s) matched${result.missing ? `; ${result.missing} reference(s) not found` : ""}.`,
            6500,
          );
        } catch (e) {
          logClientError("Screenshot-folder import failed", e);
          notify("Could not load screenshots: " + e.message);
        }
        $("setupScreenshotsInput").value = "";
      });
      ["closeModal", "cancelModal"].forEach(
        (id) =>
          ($(id).onclick = () => $("importModal").classList.remove("open")),
      );
      $("loadFiles").onclick = async () => {
        try {
          const tf = $("tolgeeFile").files[0],
            pf = $("proposalFile").files[0];
          let sf = [...$("screenshotsFolder").files],
            messages = [];
          let sourceData = null;
          if (tf) sourceData = await readFile(tf);
          if (sourceData) {
            resetCloudSession();
            originalTolgeeJson = clone(sourceData);
            const parsed = parseTolgee(clone(sourceData));
            tolgee = parsed.data;
            syncExactLanguageTagsFromProject(tolgee);
            tolgee.review_config = clone(languageConfig);
            rows = parsed.parsed;
            cloudWorkspaceId = null;
            cloudWorkspaceKey = null;
            cloudWorkspaceVersion = null;
            cloudWorkspaceOwnerId = null;
            cloudBlockedWorkspaceKey = null;
            cloudChangeRevision = 0;
            cloudSyncedRevision = 0;
            restoredCloudLink = null;
            autosaveFileHandle = null;
            await clearStoredHandle("autosaveFileHandle");
            setupScreenshotsHandled = false;
            proposalCount = 0;
            page = 1;
            pageByView = {};
            currentView = "pending";
            pageByView[currentView] = page;
            if (pf) {
              const proposalData = await readFile(pf);
              if (
                proposalData.project?.id != null &&
                String(proposalData.project.id) !== String(tolgee.project.id)
              )
                throw Error(
                  "Proposal project ID does not match the imported Tolgee project. No proposals were applied.",
                );
              if (
                proposalData.project?.branch &&
                proposalData.project.branch !== tolgee.project.branch
              )
                throw Error(
                  "Proposal branch does not match the imported review branch. No proposals were applied.",
                );
              const result = matchProposals(parseProposals(proposalData));
              messages.push(`${result.matched} proposals matched`);
              if (result.unmatched.length)
                messages.push(
                  `${result.unmatched.length} unmatched proposal keys`,
                );
              if (result.dupes.length)
                messages.push(
                  `${result.dupes.length} duplicate proposals ignored`,
                );
            } else
              messages.push(
                languageConfig.toolLanguage === "zh"
                  ? "未导入提案文件；保留原目标译文"
                  : "No proposal file imported; original target translations are unchanged",
              );
            syncProject();
          } else if (pf) {
            if (!tolgee)
              throw Error(
                "Import the original Tolgee JSON before importing proposals.",
              );
            const result = matchProposals(parseProposals(await readFile(pf)));
            messages.push(`${result.matched} proposals matched`);
            if (result.unmatched.length)
              messages.push(
                `${result.unmatched.length} unmatched proposal keys`,
              );
            if (result.dupes.length)
              messages.push(
                `${result.dupes.length} duplicate proposals ignored`,
              );
          } else if (!sf.length)
            throw Error(
              "Choose a Tolgee JSON or proposal JSON.",
            );
          if (sf.length) {
            if (!rows.length)
              throw Error(
                "Import the Tolgee JSON first so screenshots can be matched to entries.",
              );
            const screenshotResult = await attachScreenshotFiles(sf);
            setupScreenshotsHandled = true;
            messages.push(
              `${screenshotResult.matched} screenshots matched to entries`,
            );
            if (screenshotResult.missing)
              messages.push(
                `${screenshotResult.missing} screenshot references not found`,
              );
          }
          if (tolgee && screenshotReferenceCount() === 0)
            setupScreenshotsHandled = true;
          $("importModal").classList.remove("open");
          document
            .querySelectorAll(".nav[data-view]")
            .forEach((b) =>
              b.classList.toggle("active", b.dataset.view === currentView),
            );
          refreshSetup();
          render();
          await persist();
          notify(messages.join(" · "));
        } catch (e) {
          logClientError("Legacy two-file import failed", e);
          $("modalError").textContent = e.message;
        }
      };
      const CLOUD_PAGE_IDS = [
        "cloudAuthModal",
        "cloudProjectsModal",
        "cloudAdminModal",
      ];
      function hideCloudPages() {
        CLOUD_PAGE_IDS.forEach((id) => $(id).classList.remove("open"));
      }
      function showCloudPage(id) {
        CLOUD_PAGE_IDS.forEach((pageId) =>
          $(pageId).classList.toggle("open", pageId === id),
        );
        $("setupWizard").classList.add("hidden");
        $("appShell").classList.add("hidden");
        window.scrollTo({ top: 0, behavior: "auto" });
      }
      function showWorkspaceScreen() {
        hideCloudPages();
        $("setupWizard").classList.add("hidden");
        $("appShell").classList.remove("hidden");
      }
      function showSetupScreen() {
        hideCloudPages();
        $("appShell").classList.add("hidden");
        $("setupWizard").classList.remove("hidden");
      }
      function openCloudAuthModal() {
        if (cloudUser && !$("cloudAuthModal").classList.contains("open")) {
          cloudAuthReturnScreen = $("cloudProjectsModal").classList.contains("open")
            ? "projects"
            : $("cloudAdminModal").classList.contains("open")
              ? "admin"
              : !$("appShell").classList.contains("hidden")
                ? "workspace"
                : "dashboard";
        }
        $("cloudAuthError").textContent = "";
        updateCloudControls();
        showCloudPage("cloudAuthModal");
        if (!cloudUser) setTimeout(() => $("cloudEmail").focus(), 50);
      }
      function updateDashboardHomeControls() {
        ["closeCloudProjects", "closeCloudAdmin"].forEach((id) => {
          const control = $(id);
          if (control)
            control.hidden = cloudDashboardIsHome || !tolgee;
        });
        ["closeCloudProjectsBottom", "closeCloudAdminBottom"].forEach(
          (id) => ($(id).hidden = true),
        );
        if ($("closeCloudAuth")) $("closeCloudAuth").hidden = !cloudUser;
        if ($("cloudAuthTitle"))
          $("cloudAuthTitle").textContent = cloudUser
            ? tr("account")
            : tr("signIn");
      }
      function setCloudPasswordVisibility(visible) {
        const input = $("cloudPassword");
        const button = $("toggleCloudPassword");
        input.type = visible ? "text" : "password";
        button.classList.toggle("is-visible", visible);
        const label =
          languageConfig.toolLanguage === "zh"
            ? visible
              ? "隐藏密码"
              : "显示密码"
            : visible
              ? "Hide password"
              : "Show password";
        button.setAttribute("aria-label", label);
        button.title = label;
      }
      async function closeCloudAuthModal() {
        if (!cloudUser) return;
        $("cloudAuthError").textContent = "";
        setCloudPasswordVisibility(false);
        $("cloudPassword").value = "";
        if (cloudAuthReturnScreen === "workspace" && tolgee) {
          showWorkspaceScreen();
          return;
        }
        if (cloudAuthReturnScreen === "projects") {
          await openCloudProjects(false, cloudDashboardIsHome);
          return;
        }
        if (cloudAuthReturnScreen === "admin" && cloudRole === "admin") {
          await openCloudProjects(true, cloudDashboardIsHome);
          return;
        }
        await showAuthenticatedHome();
      }
      async function offerBrowserCredentialSave(email, password) {
        if (
          !window.PasswordCredential ||
          !navigator.credentials?.store ||
          !email ||
          !password
        )
          return;
        try {
          const credential = new PasswordCredential({
            id: email,
            password,
            name: cloudProfile?.display_name || email,
          });
          await navigator.credentials.store(credential);
        } catch (error) {
          // Password-manager support varies by browser. The semantic form and
          // autocomplete attributes still allow the browser's normal prompt.
          logClientError("Browser credential save was unavailable", error);
        }
      }
      async function signInToCloud() {
        if (!cloudClient) {
          $("cloudAuthError").textContent = "Cloud support is unavailable in this build.";
          return;
        }
        const email = $("cloudEmail").value.trim();
        const password = $("cloudPassword").value;
        if (!email || !password) {
          $("cloudAuthError").textContent = "Enter both email and password.";
          return;
        }
        $("cloudLogin").disabled = true;
        $("cloudAuthError").textContent = "";
        setCloudStatus("Signing in…", "syncing");
        try {
          const { data, error } = await cloudClient.auth.signInWithPassword({
            email,
            password,
          });
          if (error) throw error;
          await loadCloudIdentity(data.user);
          await offerBrowserCredentialSave(email, password);
          try {
            history.replaceState(history.state, "", location.href);
          } catch (_) {}
          notify("Signed in. Cloud synchronization is active.");
          await showAuthenticatedHome();
        } catch (error) {
          logClientError("Cloud sign-in failed", error);
          $("cloudAuthError").textContent = error.message || "Sign-in failed.";
          setCloudStatus("Sign-in failed", "error");
        } finally {
          $("cloudLogin").disabled = false;
        }
      }
      async function clearActiveWorkspaceFromDevice() {
        resetCloudSession();
        cloudHydrating = false;
        configureDoubleCheckMode(false);
        tolgee = null;
        originalTolgeeJson = null;
        rows = [];
        currentView = "pending";
        page = 1;
        pageByView = {};
        proposalCount = 0;
        setupScreenshotsHandled = false;
        cloudWorkspaceId = null;
        cloudWorkspaceKey = null;
        cloudWorkspaceVersion = null;
        cloudWorkspaceOwnerId = null;
        cloudBlockedWorkspaceKey = null;
        cloudChangeRevision = 0;
        cloudSyncedRevision = 0;
        restoredCloudLink = null;
        icuRawVisible.clear();
        resetMobileDeck();
        clearMobileDeckPresentation();
        try {
          if (db)
            await new Promise((resolve) => {
              const tx = db.transaction(STORE, "readwrite");
              tx.objectStore(STORE).delete("active");
              tx.oncomplete = resolve;
              tx.onerror = resolve;
            });
          localStorage.removeItem(STORE_KEY);
        } catch (error) {
          logClientError("Local active workspace cleanup failed", error);
        }
        document
          .querySelectorAll(".nav[data-view]")
          .forEach((button) =>
            button.classList.toggle("active", button.dataset.view === currentView),
          );
        $("projectTitle").textContent =
          languageConfig.toolLanguage === "zh"
            ? "翻译审核工作区"
            : "Translation review workspace";
        $("notice").textContent =
          languageConfig.toolLanguage === "zh"
            ? "登录后，从团队项目中打开已分配的项目；也可以打开一个新的审核工作区。"
            : "Sign in and open an assigned project from Team Projects, or open a new review workspace.";
        $("cloudProjectsModal").classList.remove("open");
        $("cloudAdminModal").classList.remove("open");
        render();
        refreshSetup();
        showSetupScreen();
      }
      async function flushActiveWorkspaceToCloud() {
        await persistQueue;
        if (!tolgee) return;
        if (!cloudClient || !cloudUser)
          throw Error("The account is no longer connected.");
        if (cloudBlockedWorkspaceKey === currentCloudWorkspaceKey())
          throw Error(
            "This workspace has a cloud conflict. Reopen it from the project dashboard before signing out.",
          );
        if (!cloudWorkspaceNeedsSync()) return false;
        clearTimeout(cloudSyncTimer);
        cloudSyncTimer = null;
        const pending = pendingCloudSnapshot;
        pendingCloudSnapshot = null;
        await cloudSyncQueue;
        if (!pending && !cloudWorkspaceNeedsSync()) return false;
        await enqueueCloudSave(pending || {
          snapshot: workspaceSnapshot({ backup: true }),
          revision: ++cloudChangeRevision,
          session: cloudSession,
        });
        if (
          !cloudWorkspaceId ||
          cloudBlockedWorkspaceKey === currentCloudWorkspaceKey()
        )
          throw Error(
            "The workspace could not be linked to your cloud account. Open the project dashboard and resolve the existing-project warning before signing out.",
          );
        if (cloudWorkspaceNeedsSync())
          return flushActiveWorkspaceToCloud();
        return true;
      }
      async function returnToMainMenu() {
        const logo = $("workspaceHomeLogo");
        if (logo) logo.disabled = true;
        try {
          await persistQueue;
          if (tolgee && cloudUser) {
            if (cloudWorkspaceNeedsSync()) {
              setCloudStatus("Saving before returning…", "syncing");
              await flushActiveWorkspaceToCloud();
            }
            await clearActiveWorkspaceFromDevice();
            setCloudStatus("Signed in", "ok");
            notify(
              "Returned to the main menu. The project remains saved in the cloud dashboard.",
              6000,
            );
            await showAuthenticatedHome();
            return;
          }
          $("appShell").classList.add("hidden");
          $("setupWizard").classList.remove("hidden");
          refreshSetup();
          notify(
            "Returned to the main menu. This unsigned workspace remains in local browser recovery.",
            6500,
          );
        } catch (error) {
          logClientError("Return to main menu failed", error);
          setCloudStatus("Could not return safely", "error");
          notify(
            `Could not return to the main menu safely: ${error.message || "cloud save failed"}`,
            9000,
          );
        } finally {
          if (logo) logo.disabled = false;
        }
      }
      async function signOutOfCloud() {
        if (!cloudClient) return;
        $("cloudLogout").disabled = true;
        try {
          await persistQueue;
          if (tolgee && cloudWorkspaceNeedsSync()) {
            setCloudStatus("Saving before sign-out…", "syncing");
            await flushActiveWorkspaceToCloud();
          } else setCloudStatus("Signing out…", "syncing");
          const { error } = await cloudClient.auth.signOut();
          if (error) throw error;
          await loadCloudIdentity(null);
          await clearActiveWorkspaceFromDevice();
          cloudDashboardIsHome = true;
          updateDashboardHomeControls();
          openCloudAuthModal();
          notify(
            "Signed out. This device returned to the main page; your project remains in Team Projects.",
            6000,
          );
        } catch (error) {
          logClientError("Cloud sign-out failed", error);
          $("cloudAuthError").textContent = error.message || "Sign-out failed.";
          setCloudStatus("Sign-out stopped · workspace not cleared", "error");
          notify(
            `Could not sign out safely: ${error.message || "cloud save failed"}`,
            9000,
          );
        } finally {
          $("cloudLogout").disabled = false;
        }
      }
      function formatCloudDate(value) {
        const date = new Date(value || "");
        return Number.isNaN(date.getTime())
          ? languageConfig.toolLanguage === "zh"
            ? "未知"
            : "Unknown"
          : date.toLocaleString(
              languageConfig.toolLanguage === "zh" ? "zh-CN" : "en",
            );
      }
      function cloudReviewerNames(record) {
        return String(record?.assigned_reviewers || "")
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name && name !== "No reviewers assigned");
      }
      function populateCloudFilter(
        targetId,
        reviewerId,
        records,
        { defaultReviewer = "", preserveEmptyReviewer = true } = {},
      ) {
        const targetSelect = $(targetId);
        const reviewerSelect = $(reviewerId);
        const previousTarget = targetSelect.value;
        const previousReviewer = reviewerSelect.value;
        const targets = [
          ...new Set(
            records.map((record) => record.target_language_tag).filter(Boolean),
          ),
        ].sort((a, b) => a.localeCompare(b));
        const reviewers = [
          ...new Set(records.flatMap(cloudReviewerNames)),
        ].sort((a, b) => a.localeCompare(b));
        if (defaultReviewer && !reviewers.includes(defaultReviewer))
          reviewers.unshift(defaultReviewer);
        targetSelect.innerHTML =
          `<option value="">${esc(tr("allTargetLanguages"))}</option>` +
          targets
            .map(
              (target) =>
                `<option value="${esc(target)}">${esc(target)}</option>`,
            )
            .join("");
        reviewerSelect.innerHTML =
          `<option value="">${esc(tr("allReviewers"))}</option>` +
          reviewers
            .map(
              (reviewer) =>
                `<option value="${esc(reviewer)}">${esc(reviewer)}</option>`,
            )
            .join("");
        if (targets.includes(previousTarget)) targetSelect.value = previousTarget;
        if (reviewers.includes(previousReviewer))
          reviewerSelect.value = previousReviewer;
        else if (!preserveEmptyReviewer && reviewers.includes(defaultReviewer))
          reviewerSelect.value = defaultReviewer;
      }
      function filteredCloudRecords(records, targetId, reviewerId) {
        const selectedTarget = $(targetId).value;
        const selectedReviewer = $(reviewerId).value;
        return records.filter(
          (record) =>
            (!selectedTarget ||
              record.target_language_tag === selectedTarget) &&
            (!selectedReviewer ||
              cloudReviewerNames(record).includes(selectedReviewer)),
        );
      }
      function cloudProjectCard(
        record,
        ownerLabel = "",
        canOpen = true,
        adminControls = false,
      ) {
        const percent = Math.max(
          0,
          Math.min(100, Number(record.completion_percent) || 0),
        );
        const progressHue = Math.round((percent / 100) * 120);
        const progressColor = `hsl(${progressHue} 72% 42%)`;
        const ready = record.ready_for_export === true;
        const pushed = record.pushed_to_tolgee === true;
        const status = pushed
          ? tr("pushedToTolgee")
          : record.total_entries === 0
            ? tr("noReviewKeys")
            : ready ? tr("readyForExport") : tr("notReadyForExport");
        const owner = ownerLabel
          ? `<div class="cloud-project-meta">${esc(tr("uploadedBy"))}: ${esc(ownerLabel)}</div>`
          : "";
        const reviewerCount = Math.max(0, Number(record.reviewer_count) || 0);
        const assigned = `<div class="cloud-project-meta">${esc(tr("reviewersLabel"))}: ${esc(record.assigned_reviewers || tr("noneAssigned"))} (${reviewerCount}/3)</div>`;
        const openButton = canOpen
          ? `<button class="primary" data-cloud-open="${esc(record.id)}">${esc(tr("continueProject"))}</button>`
          : "";
        const assignmentButton = adminControls
          ? `<button class="utility" data-cloud-assign="${esc(record.id)}">${esc(tr("manageReviewers"))}</button>`
          : "";
        const reuploadButton = adminControls
          ? `<button class="utility" data-cloud-reupload="${esc(record.id)}">${esc(tr("reupload"))}</button>`
          : "";
        const packageButton = adminControls && (ready || record.total_entries === 0)
          ? `<button class="utility" data-cloud-package="${esc(record.id)}">${esc(tr("generateFinalPackage"))}</button>`
          : "";
        const projectTools = canOpen
          ? `<details class="cloud-project-tools"><summary>${esc(tr("projectTools"))}</summary><div class="cloud-project-tools-menu"><button class="utility" data-cloud-update="${esc(record.id)}">${esc(tr("updateProjectShort"))}</button><button class="utility" data-cloud-metadata="${esc(record.id)}">${esc(tr("refreshProjectMetadata"))}</button></div></details>`
          : "";
        const pushedTitle = pushed
          ? tr("clearPushedToTolgee")
          : tr("markPushedToTolgee");
        const pushedButton = adminControls
          ? `<button type="button" class="cloud-pushed-toggle${pushed ? " is-pushed" : ""}" data-cloud-pushed="${esc(record.id)}" aria-pressed="${pushed}" title="${esc(pushedTitle)}" aria-label="${esc(pushedTitle)}">✓</button>`
          : pushed
            ? `<span class="cloud-pushed-toggle is-pushed is-readonly" title="${esc(tr("pushedToTolgee"))}" aria-label="${esc(tr("pushedToTolgee"))}">✓</span>`
            : "";
        return `<article class="cloud-project-card">
          <div>
            <div class="cloud-project-title-row"><h3>${esc(record.project_name || `${tr("projectLabel")} ${record.project_id}`)}</h3>${pushedButton}</div>
            ${owner}
            ${assigned}
            <div class="cloud-project-meta">${esc(tr("projectLabel"))} ${esc(record.project_id)} · ${esc(record.base_language_tag || "?")} → ${esc(record.target_language_tag || "?")} · ${esc(record.workflow_mode === "double_check" ? tr("doubleCheckLabel") : tr("reviewLabel"))}</div>
            <div class="cloud-project-progress">${percent.toFixed(1)}% ${esc(tr("completeLabel"))} · ${record.completed_entries}/${record.total_entries} ${esc(tr("completedLabel"))} · ${record.pending_entries} ${esc(tr("pendingLabel"))} · ${record.unable_to_translate_entries} ${esc(tr("unableLabel"))} · ${record.unchecked_unchanged_entries} ${esc(tr("uncheckedUnchangedLabel"))}</div>
            <div class="cloud-progress-track" role="progressbar" aria-label="${esc(tr("overallProgress"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent.toFixed(1)}"><span style="width:${percent}%;background:${progressColor}"></span></div>
            <div class="cloud-project-meta">${esc(tr("updatedLabel"))} ${esc(formatCloudDate(record.updated_at))} · <span class="${pushed || ready ? "cloud-ready" : "cloud-not-ready"}">${esc(status)}</span></div>
          </div>
          <div class="cloud-project-actions">${openButton}${packageButton}${projectTools}${reuploadButton}${assignmentButton}</div>
        </article>`;
      }
      function cloudSummaryItem(count, label, singular = label) {
        return `<span>${count} ${esc(tr(count === 1 ? singular : label))}</span>`;
      }
      function cloudProjectListing(records, showPushedId, renderCard) {
        // The checkbox only affects cards. Counts reflect the language and reviewer filters.
        const unpushed = records.filter((record) => record.pushed_to_tolgee !== true);
        const ready = unpushed.filter((record) => record.ready_for_export === true).length;
        const pushed = records.length - unpushed.length;
        const visible = $(showPushedId).checked ? records : unpushed;
        return {
          statusCounts: cloudSummaryItem(ready, "readySummary") +
            cloudSummaryItem(pushed, "pushedSummary"),
          cards: visible.length
            ? visible.map(renderCard).join("")
            : `<div class="empty"><b>${esc(tr(records.length ? "allMatchingPushed" : "noMatchingProjects"))}</b></div>`,
        };
      }
      function renderTeamCloudProjects() {
        const records = filteredCloudRecords(
          teamCloudRecords,
          "cloudTargetFilter",
          "cloudReviewerFilter",
        );
        const { statusCounts, cards } = cloudProjectListing(
          records,
          "cloudShowPushed",
          (record) => cloudProjectCard(
            record,
            record.owner_is_current_user
              ? tr("you")
              : record.owner_display_name || tr("anotherReviewer"),
            record.can_edit === true || cloudRole === "admin",
          ),
        );
        const completed = records.reduce(
          (sum, record) => sum + Number(record.completed_entries || 0),
          0,
        );
        const total = records.reduce(
          (sum, record) => sum + Number(record.total_entries || 0),
          0,
        );
        $("cloudProjectsSummary").innerHTML =
          cloudSummaryItem(records.length, "projectsLabel", "projectSummary") +
          statusCounts +
          `<span>${total ? Math.round((completed / total) * 100) : 0}% ${esc(tr("overallProgress"))}</span>`;
        $("cloudProjectsList").innerHTML = cards;
      }
      function renderAdminCloudProjects() {
        const records = filteredCloudRecords(
          adminCloudRecords,
          "cloudAdminTargetFilter",
          "cloudAdminReviewerFilter",
        );
        const { statusCounts, cards } = cloudProjectListing(
          records,
          "cloudAdminShowPushed",
          (record) => cloudProjectCard(
            record,
            record.owner_display_name || record.user_id,
            true,
            true,
          ),
        );
        const reviewers = new Set(records.flatMap(cloudReviewerNames)).size;
        $("cloudAdminSummary").innerHTML =
          cloudSummaryItem(records.length, "projectsLabel", "projectSummary") +
          cloudSummaryItem(reviewers, "reviewersSummary", "reviewerSummary") +
          statusCounts;
        $("cloudAdminList").innerHTML = cards;
      }
      async function loadCloudProjects(adminView = false) {
        const list = adminView ? $("cloudAdminList") : $("cloudProjectsList");
        const errorBox = adminView
          ? $("cloudAdminError")
          : $("cloudProjectsError");
        list.innerHTML = `<div class="empty">${esc(tr("loadingCloudProjects"))}</div>`;
        errorBox.textContent = "";
        if (!cloudUser) {
          list.innerHTML = `<div class="empty">${esc(tr("signInFirst"))}</div>`;
          return;
        }
        try {
          const result = adminView
            ? await cloudClient
                .from("review_workspaces")
                .select("id,user_id,workspace_key,project_id,project_name,base_language_tag,target_language_tag,workflow_mode,total_entries,completed_entries,pending_entries,unable_to_translate_entries,unchecked_unchanged_entries,completion_percent,ready_for_export,sync_version,updated_at")
                .order("updated_at", { ascending: false })
            : await cloudClient.rpc("list_team_workspace_summaries");
          if (result.error) throw result.error;
          let profiles = new Map();
          let members = [];
          let pushedStatuses = new Map();
          if (adminView) {
            const [profileResult, memberResult, pushedStatusResult] = await Promise.all([
              cloudClient.from("profiles").select("id,email,display_name"),
              cloudClient
                .from("review_workspace_members")
                .select("workspace_id,user_id,created_at")
                .order("created_at", { ascending: true }),
              cloudClient
                .from("review_workspace_admin_status")
                .select("workspace_id,pushed_to_tolgee"),
            ]);
            if (profileResult.error) throw profileResult.error;
            if (memberResult.error) throw memberResult.error;
            if (pushedStatusResult.error)
              logClientError(
                "Tolgee push-status lookup unavailable; run the updated team dashboard SQL",
                pushedStatusResult.error,
              );
            else
              pushedStatuses = new Map(
                (pushedStatusResult.data || []).map((item) => [
                  item.workspace_id,
                  item.pushed_to_tolgee === true,
                ]),
              );
            profiles = new Map(
              (profileResult.data || []).map((profile) => [
                profile.id,
                profile.display_name || profile.email || profile.id,
              ]),
            );
            members = memberResult.data || [];
          }
          let records = result.data || [];
          if (adminView) {
            const memberIdsByWorkspace = new Map();
            members.forEach((member) => {
              if (!memberIdsByWorkspace.has(member.workspace_id))
                memberIdsByWorkspace.set(member.workspace_id, []);
              const ids = memberIdsByWorkspace.get(member.workspace_id);
              if (!ids.includes(member.user_id)) ids.push(member.user_id);
            });
            records = records.map((record) => {
              const reviewerIds = memberIdsByWorkspace.get(record.id) || [];
              return {
                ...record,
                assigned_reviewer_ids: reviewerIds,
                assigned_reviewers: reviewerIds.length
                  ? reviewerIds.map((id) => profiles.get(id) || id).join(", ")
                  : "",
                reviewer_count: reviewerIds.length,
                owner_display_name:
                  profiles.get(record.user_id) || record.user_id,
                pushed_to_tolgee: pushedStatuses.get(record.id) === true,
              };
            });
            adminCloudRecords = records;
            populateCloudFilter(
              "cloudAdminTargetFilter",
              "cloudAdminReviewerFilter",
              records,
            );
            renderAdminCloudProjects();
          } else {
            teamCloudRecords = records;
            const currentReviewer =
              cloudProfile?.display_name || cloudUser?.email || "";
            populateCloudFilter(
              "cloudTargetFilter",
              "cloudReviewerFilter",
              records,
              {
                defaultReviewer: currentReviewer,
                preserveEmptyReviewer: teamReviewerFilterInitialized,
              },
            );
            teamReviewerFilterInitialized = true;
            renderTeamCloudProjects();
          }
        } catch (error) {
          logClientError("Cloud project listing failed", error);
          list.innerHTML = "";
          errorBox.textContent = error.message || tr("couldNotLoadCloudProjects");
        }
      }
      function cloudWorkspaceIdentity(data) {
        const config = data?.languageConfig || data?.tolgee?.review_config || {};
        const project = data?.tolgee?.project || {};
        return {
          projectId: String(project.id ?? "").trim(),
          projectName: String(project.name ?? "").trim(),
          baseTag: String(
            config.baseTag ||
              config.baseCode ||
              project.base_language_tag ||
              "",
          ).trim(),
          targetTag: String(
            config.targetTag ||
              config.targetCode ||
              project.target_language_tag ||
              "",
          ).trim(),
          workflowMode:
            data?.workflowMode === "double_check" ||
            data?.workflow_mode === "double_check"
              ? "double_check"
              : "review",
        };
      }
      async function reuploadCloudWorkspace(file) {
        const record = activeCloudReuploadRecord;
        activeCloudReuploadRecord = null;
        if (!record || !file || cloudRole !== "admin") return;
        const errorBox = $("cloudAdminError");
        errorBox.textContent = "";
        try {
          const backup = await readFile(file);
          if (
            !backup ||
            backup.backup_schema_version !== 1 ||
            !backup.tolgee ||
            !Array.isArray(backup.rows)
          )
            throw Error(
              "Choose a valid proposal workspace, progress backup, or final-transfer JSON created for this tool.",
            );
          validateProposalWorkspace(backup);
          const identity = cloudWorkspaceIdentity(backup);
          const mismatches = [];
          if (identity.projectId !== String(record.project_id ?? "").trim())
            mismatches.push(
              `project ID ${identity.projectId || "(missing)"} instead of ${record.project_id}`,
            );
          if (
            identity.projectName.toLocaleLowerCase() !==
            String(record.project_name ?? "").trim().toLocaleLowerCase()
          )
            mismatches.push(
              `project name “${identity.projectName || "(missing)"}” instead of “${record.project_name}”`,
            );
          if (identity.targetTag !== String(record.target_language_tag ?? "").trim())
            mismatches.push(
              `target language ${identity.targetTag || "(missing)"} instead of ${record.target_language_tag}`,
            );
          if (mismatches.length)
            throw Error(
              `This JSON does not match the selected project: ${mismatches.join("; ")}. Nothing was replaced.`,
            );
          if (
            !confirm(
              `Replace ${record.project_name} (${record.target_language_tag}) with ${file.name}?\n\nIts workspace ID and reviewer assignments will be preserved. The existing cloud workspace data will be overwritten.`,
            )
          )
            return;
          const progress = workspaceProgressSummaryForRows(
            workspaceRowsWithTags(backup),
            identity.workflowMode === "double_check",
          );
          const replacementWorkspaceKey = `${identity.projectId}:${identity.baseTag || record.base_language_tag || "base"}:${identity.targetTag}:${identity.workflowMode}`;
          if (record.sync_version == null)
            throw Error("Refresh the dashboard to retrieve the current cloud version.");
          const button = document.querySelector(`[data-cloud-reupload="${record.id}"]`);
          const snapshot = {
            ...backup,
            cloud_sync: {
              workspace_id: record.id,
              workspace_key: replacementWorkspaceKey,
              owner_user_id: record.user_id,
              sync_version: record.sync_version,
            },
          };
          if (button) button.disabled = true;
          const replacement = {
            workspace_key: replacementWorkspaceKey,
            workspace_data: await workspaceParts.stage(
              cloudClient, snapshot, null, cloudTransferProgress(true, button),
            ),
            base_language_tag:
              identity.baseTag || record.base_language_tag || "base",
            target_language_tag: identity.targetTag,
            workflow_mode: identity.workflowMode,
            ...progress,
            last_device_id: cloudDeviceId,
            client_updated_at: new Date().toISOString(),
          };
          const updated = await cloudClient
            .from("review_workspaces")
            .update(replacement)
            .eq("id", record.id)
            .eq("sync_version", record.sync_version)
            .select("id,sync_version,updated_at")
            .maybeSingle();
          if (updated.error) throw updated.error;
          if (!updated.data)
            throw Error(
              "This project changed after the dashboard loaded. Refresh the dashboard and try the re-upload again.",
            );
          if (cloudWorkspaceId === record.id) {
            resetCloudSession();
            cloudWorkspaceVersion = updated.data.sync_version;
            cloudWorkspaceKey = replacementWorkspaceKey;
            cloudBlockedWorkspaceKey = replacementWorkspaceKey;
            rememberCurrentCloudLink();
            setCloudStatus("Project re-uploaded · reopen to continue", "conflict");
            notify(
              `${record.project_name} was replaced and its reviewers were preserved. Reopen it from this dashboard before making more edits.`,
              9000,
            );
          } else {
            notify(
              `${record.project_name} was replaced. Its reviewer assignments were preserved.`,
              6000,
            );
          }
          await loadCloudProjects(true);
        } catch (error) {
          logClientError("Admin project re-upload failed", error);
          errorBox.textContent = error.message || "Could not replace this project.";
        } finally {
          const button = document.querySelector(`[data-cloud-reupload="${record.id}"]`);
          if (button) {
            button.disabled = false;
            button.textContent = tr("reupload");
          }
          $("cloudReuploadInput").value = "";
        }
      }
      async function generateCloudFinalPackage(workspaceId, button = null) {
        if (!workspaceId || cloudRole !== "admin") return;
        const errorBox = $("cloudAdminError");
        errorBox.textContent = "";
        if (button) button.disabled = true;
        try {
          const { record, snapshot } = await readCloudWorkspace(workspaceId, {
            requireReady: true,
            progress: cloudTransferProgress(false, button),
          });
          const reviewPackage = buildPackageFromWorkspaceData(snapshot);
          downloadBlob(reviewPackage.filename, reviewPackage.blob);
          notify(
            `Final package generated for ${record.project_name}. It contains the final reviewed JSON and review report.`,
            8000,
          );
        } catch (error) {
          logClientError("Cloud final package generation failed", error);
          errorBox.textContent =
            error.message || "Could not generate this project's final package.";
        } finally {
          if (button) {
            button.disabled = false;
            button.textContent = tr("generateFinalPackage");
          }
        }
      }
      async function toggleCloudTolgeePushStatus(workspaceId, button = null) {
        if (!workspaceId || cloudRole !== "admin") return;
        const record = adminCloudRecords.find((item) => item.id === workspaceId);
        if (!record) return;
        const nextValue = record.pushed_to_tolgee !== true;
        const errorBox = $("cloudAdminError");
        errorBox.textContent = "";
        if (button) button.disabled = true;
        try {
          const result = await cloudClient.rpc(
            "set_workspace_tolgee_push_status",
            { workspace: workspaceId, pushed: nextValue },
          );
          if (result.error) throw result.error;
          record.pushed_to_tolgee = nextValue;
          renderAdminCloudProjects();
          notify(
            nextValue
              ? `${record.project_name} marked as pushed to Tolgee.`
              : `${record.project_name} is no longer marked as pushed to Tolgee.`,
            4500,
          );
        } catch (error) {
          logClientError("Tolgee push-status update failed", error);
          errorBox.textContent =
            `Could not update the Tolgee push marker: ${error?.message || "unknown database error"}. Run the latest supabase/team-project-dashboard.sql, refresh the dashboard, then try again.`;
        } finally {
          if (button?.isConnected) button.disabled = false;
        }
      }
      async function showAuthenticatedHome() {
        if (!cloudUser) {
          cloudDashboardIsHome = true;
          updateDashboardHomeControls();
          openCloudAuthModal();
          return;
        }
        cloudDashboardIsHome = true;
        cloudAuthReturnScreen = "dashboard";
        await openCloudProjects(cloudRole === "admin", true);
      }
      async function openCloudProjects(adminView = false, asHome = false) {
        if (!cloudUser) {
          openCloudAuthModal();
          return;
        }
        if (adminView && cloudRole !== "admin") {
          notify("This account is not an administrator.");
          return;
        }
        cloudDashboardIsHome = asHome;
        updateDashboardHomeControls();
        showCloudPage(adminView ? "cloudAdminModal" : "cloudProjectsModal");
        await loadCloudProjects(adminView);
      }
      async function openCloudWorkspace(
        id,
        { stayOnDashboard = false, button = null } = {},
      ) {
        if (!cloudClient || !cloudUser || !id) return false;
        if (
          tolgee &&
          cloudWorkspaceId !== id &&
          !confirm(
            "Open this cloud workspace on this device? The current local workspace will be replaced, but its existing cloud copy and downloaded backups will remain available.",
          )
        )
          return false;
        setCloudStatus("Opening cloud project…", "syncing");
        // The same workspace can appear on both dashboards at once.
        button ??= $(isAdminUser() ? "cloudAdminList" : "cloudProjectsList")
          .querySelector(`[data-cloud-open="${id}"]`);
        const progress = cloudTransferProgress(false, button);
        if (button) {
          button.disabled = true;
          button.setAttribute("aria-busy", "true");
          progress(0, 1);
        }
        try {
          const session = cloudSession;
          const { record, manifest, snapshot } = await readCloudWorkspace(id, { progress });
          if (session !== cloudSession) return false;
          await refreshExcludedKeyProgress(record, snapshot);
          if (session !== cloudSession) return false;
          if (!manifest && button) progress(1, 1);
          cloudHydrating = true;
          configureDoubleCheckMode(false);
          importBackup(snapshot);
          cloudManifest = manifest;
          if (record.workflow_mode === "double_check") configureDoubleCheckMode(true);
          cloudWorkspaceId = record.id;
          cloudWorkspaceKey = record.workspace_key;
          cloudWorkspaceVersion = record.sync_version;
          cloudWorkspaceOwnerId = record.user_id;
          cloudBlockedWorkspaceKey = null;
          rememberCurrentCloudLink();
          if (!stayOnDashboard) finishSetup(true);
          render();
          await persist();
          cloudHydrating = false;
          if (stayOnDashboard)
            showCloudPage(
              cloudRole === "admin"
                ? "cloudAdminModal"
                : "cloudProjectsModal",
            );
          else hideCloudPages();
          setCloudStatus(`Synced ${formatCloudDate(record.updated_at)}`, "ok");
          notify(
            cloudRole === "admin" && record.user_id !== cloudUser.id
              ? "Reviewer workspace opened. You can inspect, edit, or generate its final export."
              : "Cloud workspace opened. Future decisions will sync automatically.",
            7000,
          );
          return true;
        } catch (error) {
          cloudHydrating = false;
          logClientError("Cloud workspace opening failed", error);
          setCloudStatus("Cloud open failed", "error");
          notify(`Could not open cloud workspace: ${error.message}`, 9000);
          return false;
        } finally {
          if (button) {
            button.disabled = false;
            button.removeAttribute("aria-busy");
            button.textContent = tr("continueProject");
          }
        }
      }
      async function openCloudAssignments(workspaceId) {
        if (cloudRole !== "admin") return;
        activeAssignmentWorkspace = workspaceId;
        $("cloudAssignmentsError").textContent = "";
        $("cloudAssignmentsList").innerHTML = '<div class="empty">Loading reviewers…</div>';
        $("cloudAssignmentsModal").classList.add("open");
        try {
          const [workspaceResult, profilesResult, membersResult, rolesResult] = await Promise.all([
            cloudClient
              .from("review_workspaces")
              .select("id,user_id,project_name")
              .eq("id", workspaceId)
              .single(),
            cloudClient
              .from("profiles")
              .select("id,email,display_name")
              .order("display_name", { ascending: true }),
            cloudClient
              .from("review_workspace_members")
              .select("user_id")
              .eq("workspace_id", workspaceId),
            cloudClient.from("user_roles").select("user_id,role"),
          ]);
          if (workspaceResult.error) throw workspaceResult.error;
          if (profilesResult.error) throw profilesResult.error;
          if (membersResult.error) throw membersResult.error;
          if (rolesResult.error) throw rolesResult.error;
          const workspace = workspaceResult.data;
          const members = new Set((membersResult.data || []).map((item) => item.user_id));
          const roles = new Map(
            (rolesResult.data || []).map((item) => [item.user_id, item.role]),
          );
          $("cloudAssignmentsTitle").textContent = `Assign reviewers · ${workspace.project_name || "Project"}`;
          $("cloudAssignmentsList").innerHTML = (profilesResult.data || [])
            .map((profile) => {
              const creator = profile.id === workspace.user_id;
              const creatorMustRemainAssigned =
                creator && roles.get(profile.id) !== "admin";
              const checked =
                members.has(profile.id) || creatorMustRemainAssigned;
              const note = creatorMustRemainAssigned
                ? "Reviewer uploader · always assigned"
                : creator
                  ? "Admin uploader · assignment is optional"
                  : roles.get(profile.id) === "admin"
                    ? "Administrator · counts as a reviewer only when selected"
                    : profile.email || "Reviewer account";
              return `<label class="cloud-assignment-option"><input type="checkbox" value="${esc(profile.id)}" ${checked ? "checked" : ""} ${creatorMustRemainAssigned ? "disabled" : ""}><span><b>${esc(profile.display_name || profile.email || "Reviewer")}</b><br><small>${esc(note)}</small></span></label>`;
            })
            .join("");
        } catch (error) {
          logClientError("Reviewer assignment loading failed", error);
          $("cloudAssignmentsList").innerHTML = "";
          $("cloudAssignmentsError").textContent = error.message || "Could not load reviewers.";
        }
      }
      async function saveCloudAssignments() {
        if (!activeAssignmentWorkspace || cloudRole !== "admin") return;
        const selected = [
          ...new Set(
            [
              ...$("cloudAssignmentsList").querySelectorAll(
                'input[type="checkbox"]:checked',
              ),
            ].map((input) => input.value),
          ),
        ];
        if (selected.length > 3) {
          $("cloudAssignmentsError").textContent = "Choose no more than three reviewers total.";
          return;
        }
        $("saveCloudAssignments").disabled = true;
        $("cloudAssignmentsError").textContent = "";
        try {
          const currentResult = await cloudClient
            .from("review_workspace_members")
            .select("user_id")
            .eq("workspace_id", activeAssignmentWorkspace);
          if (currentResult.error) throw currentResult.error;
          const current = new Set((currentResult.data || []).map((item) => item.user_id));
          const selectedSet = new Set(selected);
          const remove = [...current].filter((userId) => !selectedSet.has(userId));
          const add = selected.filter((userId) => !current.has(userId));
          if (remove.length) {
            const removed = await cloudClient
              .from("review_workspace_members")
              .delete()
              .eq("workspace_id", activeAssignmentWorkspace)
              .in("user_id", remove);
            if (removed.error) throw removed.error;
          }
          if (add.length) {
            const added = await cloudClient.from("review_workspace_members").insert(
              add.map((userId) => ({
                workspace_id: activeAssignmentWorkspace,
                user_id: userId,
                assigned_by: cloudUser.id,
              })),
            );
            if (added.error) throw added.error;
          }
          $("cloudAssignmentsModal").classList.remove("open");
          activeAssignmentWorkspace = null;
          notify("Reviewer assignments updated.");
          await loadCloudProjects(true);
        } catch (error) {
          logClientError("Reviewer assignment save failed", error);
          $("cloudAssignmentsError").textContent = error.message || "Could not save assignments.";
        } finally {
          $("saveCloudAssignments").disabled = false;
        }
      }
      [$("setupCloudAccount"), $("cloudAccountTop")].forEach(
        (button) => (button.onclick = openCloudAuthModal),
      );
      [$("setupCloudProjects"), $("cloudProjectsTop")].forEach(
        (button) => (button.onclick = () => openCloudProjects(false)),
      );
      [$("setupAdminDashboard"), $("cloudAdminTop")].forEach(
        (button) => (button.onclick = () => openCloudProjects(true)),
      );
      $("cloudLoginForm").addEventListener("submit", (event) => {
        event.preventDefault();
        signInToCloud();
      });
      $("cloudLogout").onclick = signOutOfCloud;
      $("retryCloudSave").onclick = () => queueCloudSync();
      $("closeCloudAuth").onclick = closeCloudAuthModal;
      [$("cloudProjectsAccount"), $("cloudAdminAccount")].forEach(
        (button) => (button.onclick = openCloudAuthModal),
      );
      $("toggleCloudPassword").onclick = () => {
        setCloudPasswordVisibility($("cloudPassword").type === "password");
        $("cloudPassword").focus({ preventScroll: true });
      };
      ["closeCloudProjects", "closeCloudProjectsBottom"].forEach(
        (id) =>
          ($(id).onclick = () => {
            if (!cloudDashboardIsHome && tolgee) showWorkspaceScreen();
          }),
      );
      ["closeCloudAdmin", "closeCloudAdminBottom"].forEach(
        (id) =>
          ($(id).onclick = () => {
            if (!cloudDashboardIsHome && tolgee) showWorkspaceScreen();
          }),
      );
      $("refreshCloudProjects").onclick = () => loadCloudProjects(false);
      $("cloudShowPushed").onchange = renderTeamCloudProjects;
      $("cloudTargetFilter").onchange = renderTeamCloudProjects;
      $("cloudReviewerFilter").onchange = () => {
        teamReviewerFilterInitialized = true;
        renderTeamCloudProjects();
      };
      $("refreshCloudAdmin").onclick = () => loadCloudProjects(true);
      $("cloudAdminShowPushed").onchange = renderAdminCloudProjects;
      $("cloudAdminTargetFilter").onchange = renderAdminCloudProjects;
      $("cloudAdminReviewerFilter").onchange = renderAdminCloudProjects;
      [$("cloudProjectsList"), $("cloudAdminList")].forEach((list) =>
        list.addEventListener("click", (event) => {
          const button = event.target.closest("[data-cloud-open]");
          if (button) openCloudWorkspace(button.dataset.cloudOpen, { button });
          const updateButton = event.target.closest("[data-cloud-update]");
          if (updateButton)
            openCloudWorkspace(updateButton.dataset.cloudUpdate, {
              stayOnDashboard: true,
            }).then((opened) => {
              if (opened) openProjectUpdateModal();
            });
          const metadataButton = event.target.closest("[data-cloud-metadata]");
          if (metadataButton) {
            pendingCloudMetadataWorkspaceId =
              metadataButton.dataset.cloudMetadata;
            $("projectMetadataFile").value = "";
            $("projectMetadataFile").click();
          }
          const assignButton = event.target.closest("[data-cloud-assign]");
          if (assignButton) openCloudAssignments(assignButton.dataset.cloudAssign);
          const packageButton = event.target.closest("[data-cloud-package]");
          if (packageButton)
            generateCloudFinalPackage(
              packageButton.dataset.cloudPackage,
              packageButton,
            );
          const pushedButton = event.target.closest("[data-cloud-pushed]");
          if (pushedButton)
            toggleCloudTolgeePushStatus(
              pushedButton.dataset.cloudPushed,
              pushedButton,
            );
          const reuploadButton = event.target.closest("[data-cloud-reupload]");
          if (reuploadButton) {
            activeCloudReuploadRecord =
              adminCloudRecords.find(
                (record) => record.id === reuploadButton.dataset.cloudReupload,
              ) || null;
            if (activeCloudReuploadRecord) {
              $("cloudReuploadInput").value = "";
              $("cloudReuploadInput").click();
            }
          }
        }),
      );
      $("cloudReuploadInput").onchange = (event) => {
        const file = event.target.files?.[0];
        if (file) reuploadCloudWorkspace(file);
      };
      $("saveCloudAssignments").onclick = saveCloudAssignments;
      ["closeCloudAssignments", "cancelCloudAssignments"].forEach(
        (id) =>
          ($(id).onclick = () => {
            $("cloudAssignmentsModal").classList.remove("open");
            activeAssignmentWorkspace = null;
          }),
      );
      function confirmDashboardWorkspaceReplacement(actionLabel) {
        if (
          tolgee &&
          !confirm(
            `${actionLabel}? The currently loaded workspace on this device will be replaced after you select the project files. Its synchronized cloud copy and downloaded backups will remain available.`,
          )
        )
          return false;
        return true;
      }
      function addDashboardWorkspace() {
        if (!confirmDashboardWorkspaceReplacement("Add another project"))
          return;
        openRestoreBackupModal("setup");
      }
      function openDashboardLegacyImport() {
        if (!confirmDashboardWorkspaceReplacement("Start a legacy two-file import"))
          return;
        openImport();
      }
      $("adminUploadProject").onclick = addDashboardWorkspace;
      $("cloudProjectsAddWorkspace").onclick = addDashboardWorkspace;
      $("cloudProjectsLegacyImport").onclick = openDashboardLegacyImport;
      $("cloudAdminLegacyImport").onclick = openDashboardLegacyImport;
      [$("cloudAssignmentsModal")].forEach(
        (modal) =>
          modal.addEventListener("click", (event) => {
            if (event.target !== modal) return;
            modal.classList.remove("open");
          }),
      );
      window.addEventListener("offline", () => {
        if (cloudUser) setCloudStatus("Cloud offline · changes pending");
      });
      window.addEventListener("online", () => {
        if (cloudUser && tolgee && cloudWorkspaceNeedsSync())
          queueCloudSync(workspaceSnapshot({ backup: true }));
      });

      $("exportTop").onclick = exportFinalJson;
      $("replaceTermsTop").onclick = openTermReplacement;
      ["closeReplaceTerms", "cancelReplaceTerms"].forEach(
        (id) =>
          ($(id).onclick = () =>
            $("replaceTermsModal").classList.remove("open")),
      );
      ["replaceFind", "replaceWith"].forEach((id) =>
        $(id).addEventListener("input", proposalReplacementPreview),
      );
      $("replaceScope").addEventListener(
        "change",
        proposalReplacementPreview,
      );
      $("applyTermReplacement").onclick = applyTermReplacement;
      $("downloadGlossaryJson").onclick = exportReplacementGlossary;
      $("replaceTermsModal").addEventListener("click", (event) => {
        if (event.target.id === "replaceTermsModal")
          $("replaceTermsModal").classList.remove("open");
      });
      document.addEventListener("keydown", (event) => {
        if (
          event.key === "Escape" &&
          $("replaceTermsModal").classList.contains("open")
        )
          $("replaceTermsModal").classList.remove("open");
        if (
          event.key === "Escape" &&
          $("restoreBackupModal").classList.contains("open")
        )
          closeRestoreBackupModal();
        if (
          event.key === "Escape" &&
          $("projectUpdateModal").classList.contains("open")
        )
          closeProjectUpdateModal();
      });
      $("autosaveFileTop").onclick = () => chooseAutosaveFile(false);
      document.querySelectorAll("[data-stat-view]").forEach((el) => {
        const go = () => setView(el.dataset.statView);
        el.addEventListener("click", go);
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        });
      });
      $("backupTop").onclick = exportBackup;
      $("restoreTop").onclick = () => openRestoreBackupModal("workspace");
      function openProjectUpdateModal() {
        if (!tolgee || !rows.length) {
          notify(
            languageConfig.toolLanguage === "zh"
              ? "请先从团队项目或管理员面板打开要更新的现有项目。"
              : "Open the existing project from Team Projects or the Admin dashboard first.",
            7000,
          );
          if (cloudUser) openCloudProjects(cloudRole === "admin");
          return;
        }
        $("projectUpdateLatestFile").value = "";
        $("projectUpdateProposalFile").value = "";
        $("projectUpdateError").textContent = "";
        $("projectUpdateSummary").textContent = "";
        $("projectUpdateSummary").hidden = true;
        $("projectUpdateModal").classList.add("open");
      }
      function closeProjectUpdateModal() {
        $("projectUpdateModal").classList.remove("open");
      }
      $("setupUpdateProject").onclick = openProjectUpdateModal;
      $("updateProjectTop").onclick = openProjectUpdateModal;
      $("closeProjectUpdate").onclick = closeProjectUpdateModal;
      $("cancelProjectUpdate").onclick = closeProjectUpdateModal;
      $("projectUpdateModal").addEventListener("click", (event) => {
        if (event.target.id === "projectUpdateModal") closeProjectUpdateModal();
      });
      $("prepareProjectUpdate").onclick = async () => {
        const latestFile = $("projectUpdateLatestFile").files[0];
        $("projectUpdateError").textContent = "";
        if (!latestFile) {
          $("projectUpdateError").textContent = "Choose the latest full Tolgee JSON first.";
          return;
        }
        $("prepareProjectUpdate").disabled = true;
        try {
          await prepareProjectUpdate(await readFile(latestFile));
        } catch (error) {
          logClientError("Project-update preparation failed", error);
          $("projectUpdateError").textContent = error.message || "Could not prepare the project update.";
        } finally {
          $("prepareProjectUpdate").disabled = false;
        }
      };
      $("applyProjectUpdate").onclick = async () => {
        const latestFile = $("projectUpdateLatestFile").files[0];
        const proposalFile = $("projectUpdateProposalFile").files[0];
        $("projectUpdateError").textContent = "";
        if (!latestFile) {
          $("projectUpdateError").textContent = "Choose the latest full Tolgee JSON first.";
          return;
        }
        $("applyProjectUpdate").disabled = true;
        try {
          const result = await applyProjectUpdate(
            await readFile(latestFile),
            proposalFile ? await readFile(proposalFile) : null,
          );
          if (result) closeProjectUpdateModal();
        } catch (error) {
          logClientError("Project update failed", error);
          $("projectUpdateError").textContent = error.message || "Could not apply the project update.";
        } finally {
          $("applyProjectUpdate").disabled = false;
        }
      };
      $("refreshProjectMetadataTop").onclick = () => {
        pendingCloudMetadataWorkspaceId = null;
        $("projectMetadataFile").value = "";
        $("projectMetadataFile").click();
      };
      $("projectMetadataFile").onchange = async (event) => {
        const file = event.target.files?.[0];
        const workspaceId = pendingCloudMetadataWorkspaceId;
        pendingCloudMetadataWorkspaceId = null;
        if (!file) return;
        try {
          if (
            workspaceId &&
            !(await openCloudWorkspace(workspaceId, {
              stayOnDashboard: true,
            }))
          )
            return;
          await refreshProjectMetadata(await readFile(file));
          if (workspaceId) await flushActiveWorkspaceToCloud();
          $("projectMenu").removeAttribute("open");
          if (workspaceId)
            await loadCloudProjects(cloudRole === "admin");
        } catch (error) {
          logClientError("Project metadata refresh failed", error);
          notify(
            `${languageConfig.toolLanguage === "zh" ? "无法刷新项目元数据：" : "Could not refresh project metadata: "}${error.message || "unknown error"}`,
            9000,
          );
        } finally {
          event.target.value = "";
        }
      };
      $("workspaceHomeLogo").onclick = returnToMainMenu;
      [
        "q",
        "confidence",
        "sort",
        "projectPart",
        "pageSize",
        "tagFilter",
      ].forEach((id) =>
        $(id).addEventListener(id === "q" ? "input" : "change", () => {
          page = 1;
          pageByView[currentView] = page;
          render();
        }),
      );
      function selectedSearchScopes() {
        return [
          ...document.querySelectorAll(
            "#searchScopeMenu input[type=checkbox]:checked",
          ),
        ].map((el) => el.value);
      }
      function updateSearchScopeCaption() {
        const selected = selectedSearchScopes(),
          allScopes = document.querySelectorAll(
            "#searchScopeMenu input[type=checkbox]",
          ),
          caption = $("searchScopeCaption");
        if (!caption) return;
        if (selected.length === allScopes.length)
          caption.textContent = tr("searchInAll");
        else if (selected.length === 1) {
          const input = document.querySelector(
            `#searchScopeMenu input[value="${selected[0]}"]`,
          );
          caption.textContent =
            input?.parentElement?.querySelector("span")?.textContent ||
            tr("searchInAll");
        } else
          caption.textContent = tr("searchInCount").replace(
            "{count}",
            selected.length,
          );
      }
      $("searchScopeTrigger").addEventListener("click", () => {
        const wrap = $("searchScope"),
          open = !wrap.classList.contains("open");
        wrap.classList.toggle("open", open);
        $("searchScopeTrigger").setAttribute("aria-expanded", String(open));
      });
      document
        .querySelectorAll("#searchScopeMenu input[type=checkbox]")
        .forEach((el) =>
          el.addEventListener("change", (event) => {
            if (!selectedSearchScopes().length) event.target.checked = true;
            page = 1;
            pageByView[currentView] = page;
            updateSearchScopeCaption();
            render();
          }),
        );
      $("selectAllSearchScopes").addEventListener("click", () => {
        document
          .querySelectorAll("#searchScopeMenu input[type=checkbox]")
          .forEach((el) => (el.checked = true));
        page = 1;
        pageByView[currentView] = page;
        updateSearchScopeCaption();
        render();
      });
      document.addEventListener("click", (e) => {
        const wrap = $("searchScope");
        if (wrap && !wrap.contains(e.target)) {
          wrap.classList.remove("open");
          $("searchScopeTrigger").setAttribute("aria-expanded", "false");
        }
      });
      document
        .querySelectorAll(".nav[data-view]")
        .forEach((b) =>
          b.addEventListener("click", () => {
            setView(b.dataset.view);
            setMobileToolsOpen(false);
          }),
        );
      $("mobileNavToggle")?.addEventListener("click", () => {
        const layout = document.querySelector(".layout");
        if (!layout) return;
        const open = layout.classList.toggle("mobile-nav-open");
        $("mobileNavToggle").setAttribute("aria-expanded", String(open));
      });
      function setMobileToolsOpen(open) {
        const shell = $("appShell");
        const toggle = $("mobileToolsToggle");
        const layout = document.querySelector(".layout");
        if (!shell || !toggle) return;
        shell.classList.toggle("mobile-tools-open", open);
        layout?.classList.toggle("mobile-nav-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        toggle.setAttribute(
          "aria-label",
          open
            ? languageConfig.toolLanguage === "zh"
              ? "关闭审核视图"
              : "Close review views"
            : languageConfig.toolLanguage === "zh"
              ? "打开审核视图"
              : "Open review views",
        );
      }
      $("mobileToolsToggle")?.addEventListener("click", () => {
        setMobileToolsOpen(!$("appShell").classList.contains("mobile-tools-open"));
      });
      $("mobileToolsBackdrop")?.addEventListener("click", () =>
        setMobileToolsOpen(false),
      );
      $("mobileToolsPanel")?.addEventListener("click", (event) => {
        if (event.target.closest("button") && !event.target.closest(".project-menu summary"))
          setMobileToolsOpen(false);
      });
      function syncMobileContainers() {
        const mobile = mobileDeckMedia.matches;
        const actions = $("mobileToolsPanel");
        const sidebar = $("reviewSidebar");
        const appbar = document.querySelector(".appbar");
        const toolbar = document.querySelector(".toolbar");
        const filtersHost = $("mobileFiltersHost");
        const main = document.querySelector("main.main");
        if (mobile) {
          if (actions && sidebar && !sidebar.contains(actions))
            sidebar.appendChild(actions);
          if (toolbar && filtersHost && !filtersHost.contains(toolbar))
            filtersHost.appendChild(toolbar);
        } else {
          if (actions && appbar && !appbar.contains(actions))
            appbar.appendChild(actions);
          if (toolbar && main && !main.contains(toolbar)) {
            const meta = main.querySelector(":scope > .meta");
            main.insertBefore(toolbar, meta || main.firstChild);
          }
          setMobileToolsOpen(false);
          $("mobileFiltersModal")?.classList.remove("open");
        }
      }
      function closeMobileFilters() {
        $("mobileFiltersModal").classList.remove("open");
      }
      $("mobileFiltersButton").addEventListener("click", () =>
        $("mobileFiltersModal").classList.add("open"),
      );
      $("closeMobileFilters").addEventListener("click", closeMobileFilters);
      $("applyMobileFilters").addEventListener("click", closeMobileFilters);
      $("mobileFiltersModal").addEventListener("click", (event) => {
        if (event.target.id === "mobileFiltersModal") closeMobileFilters();
      });
      syncMobileContainers();
      if (typeof mobileDeckMedia.addEventListener === "function")
        mobileDeckMedia.addEventListener("change", syncMobileContainers);
      else mobileDeckMedia.addListener(syncMobileContainers);
      document.addEventListener("click", (event) => {
        const menu = $("projectMenu");
        if (menu?.open && !menu.contains(event.target)) menu.open = false;
      });
      document
        .querySelectorAll(".project-menu-popover button")
        .forEach((button) =>
          button.addEventListener("click", () => {
            const menu = $("projectMenu");
            if (menu) menu.open = false;
          }),
        );
      function movePage(n) {
        let arr = doubleCheckMode ? doubleCheckVisibleRows() : visibleRows(),
          pages = Math.max(
            1,
            Math.ceil(arr.length / (Number($("pageSize").value) || 20)),
          );
        page = Math.max(1, Math.min(pages, page + n));
        pageByView[currentView] = page;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      $("firstPage").onclick = () => {
        page = 1;
        pageByView[currentView] = page;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      $("prevPage").onclick = $("prevBottom").onclick = () => movePage(-1);
      $("nextPage").onclick = $("nextBottom").onclick = () => movePage(1);
      $("lastPage").onclick = () => {
        page = Math.max(
          1,
          Math.ceil(
            (doubleCheckMode ? doubleCheckVisibleRows() : visibleRows()).length /
              (Number($("pageSize").value) || 20),
          ),
        );
        pageByView[currentView] = page;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      (async () => {
        cloudDashboardIsHome = true;
        updateDashboardHomeControls();
        openCloudAuthModal();
        db = await openDB();
        if (db) {
          try {
            // Folder/file autosave was retired when account-based cloud sync
            // became the primary workflow. Remove remembered permissions.
            await clearStoredHandle("autosaveFileHandle");
            await clearStoredHandle("autosaveDirectoryHandle");
            autosaveFileHandle = null;
            autosaveDirectoryHandle = null;
          } catch (e) {
            autosaveDirectoryHandle = null;
            autosaveFileHandle = null;
          }
        }
        let old = await restoreAutosave();
        if (old && old.tolgee && Array.isArray(old.rows) && old.rows.length) {
          restoredCloudLink = old.cloud_sync || null;
          tolgee = old.tolgee;
          originalTolgeeJson = old.originalTolgeeJson
            ? clone(old.originalTolgeeJson)
            : sourceDocumentFallback(old.tolgee);
          languageConfig = {
            ...languageConfig,
            ...(old.languageConfig || tolgee.review_config || {}),
          };
          syncExactLanguageTagsFromProject(tolgee);
          $("setupBaseLanguage").value = languageConfig.baseCode;
          $("setupTargetLanguage").value = languageConfig.targetCode;
          $("setupToolLanguage").value = languageConfig.toolLanguage;
          applyToolLanguage();
          rows = rowsWithoutScreenshotImages(workspaceRowsWithTags(old)).map(normalizePersistedRow);
          currentView =
            old.currentView === "needs"
              ? "pending"
              : old.currentView || "pending";
          $("pageSize").value = String(old.pageSize || 20);
          pageByView =
            old.pageByView && typeof old.pageByView === "object"
              ? { ...old.pageByView }
              : {};
          page = Math.max(
            1,
            Number(pageByView[currentView] ?? old.page) || 1,
          );
          pageByView[currentView] = page;
          syncProject();
          document
            .querySelectorAll(".nav[data-view]")
            .forEach((b) =>
              b.classList.toggle("active", b.dataset.view === currentView),
            );
          $("setupWizard").classList.remove("hidden");
          $("appShell").classList.add("hidden");
        } else {
          applyToolLanguage();
          refreshSetup();
          $("setupWizard").classList.remove("hidden");
          $("appShell").classList.add("hidden");
        }
        render();
        await initializeCloud();
        if (cloudUser) await showAuthenticatedHome();
        else openCloudAuthModal();
      })();

      if (
        "serviceWorker" in navigator &&
        window.UTranslateNative?.isNative !== true
      ) {
        window.addEventListener("load", () => {
          navigator.serviceWorker
            .register("./sw.js")
            .catch((error) => logClientError("Service worker registration failed", error));
        });
      }
