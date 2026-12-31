# uTranslate
translation tool for json file.

## Dashboard counts

**Ready for export** counts completed projects that have yet to be marked
as pushed. **Pushed to Tolgee** counts every project with the admin check
mark. Both counts follow the target language and reviewer filters.

Pushed projects are hidden by default on both dashboards. Select **Show
pushed to Tolgee** to include them in the list. This leaves the counts and
overall review progress unchanged.

## Large review projects

Upload the usual single proposal or progress JSON through **Add new project**.
In the review desk, use **All parts** to see the entire project or select a
500-key range in source order. Each option shows how many reviewable keys
have a decision. **Generate final package** checks the entire project and
produces one reviewed JSON and one review report.

### Keys pending deletion

Keep **Feature Removed(Pending deletion)** keys in the import. The desk skips
them for all accounts, even when they also have the **China Only** tag.
They take no places in review parts, require no decisions in either workflow,
and stay out of bulk actions and the report's lists of changes.

With 100 imported keys and 5 tagged for deletion, the dashboard reaches
100% at 95/95. The final JSON keeps all 100 keys in source order, including
the 5 original entries with their existing translations, states and metadata.
The report uses `total_keys` for the file size in keys and `reviewable_keys`
for the review count.

Open an existing project once in the updated app to refresh older dashboard
counts. No database migration or reupload is needed. Refreshing tags can
bring a key back into review with its saved decision. Project updates skip
these keys when requesting proposals.

### Reviewing China Only keys

Reviewers and admins can open **China Only** below **All strings**. Undecided
keys with this tag stay out of **Pending review** and **Unchanged proposals**.
They remain searchable in **All strings** and count toward project completion.

- **Ignore all** keeps current translations and moves the keys to **Rejected**.
- **Apply all** uses available ChatGPT suggestions and moves the keys to
  **Accepted / edited**. A missing or blank suggestion keeps the current
  translation and still counts as accepted.

Both actions cover every page and part of **China Only**, including keys
hidden by search or confidence filters. They skip previous decisions, archived
keys and keys flagged under **Attention**. Invalid ICU suggestions stay in
**China Only** for individual review after **Apply all**. Undoing a decision
returns the key to **China Only**. The confirmation message offers **Undo**
for the entire batch for 10 seconds.

The China Only queue uses existing tags and decisions. It requires no database
changes or reupload for projects that already have the tags.

### Deploying multipart storage for the first time

1. With the team dashboard schema in place, run [workspace-parts.sql](supabase/workspace-parts.sql)
   in the project's Supabase SQL Editor. It adds a table, access rules and a
   trigger for future saves. It does not rewrite any existing projects.
2. Publish the updated `public/` directory together, including `workspace-parts.js`.
   Ask users to back up any unsynced work and reload open tabs. Older builds
   cannot open a project after its first multipart save.
3. Retry the original upload. If the project already exists, check its progress
   before agreeing to replace it. Wait for **Synced**, then reopen from the
   dashboard and verify the counts.

Workspaces above 1 MiB switch on save. The client uploads small compressed
groups, then publishes the complete list in one version-checked project write.
Failed uploads leave the last published version available. Abandoned parts
older than 24 hours are removed on a later successful multipart save.
Download a full progress backup before reverting to an older build.

Run the desk and storage tests with `node --test tests/*.test.cjs` on Node 22+.
