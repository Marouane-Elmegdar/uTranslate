# uTranslate
translation tool for json file.

## Large review projects

Upload the usual single proposal or progress JSON through **Add new project**.
In the review desk, use **All parts** to see the entire project or select a
500-key range in source order. Each option shows decisions made out of visible
keys. Restricted tags can reduce the count for reviewers. The dashboard tracks
every active key, including those for admins. **Generate final package** checks
the entire project and produces one reviewed JSON and one review report.

### Deploying the update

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

Run the storage tests with `node --test tests/workspace-parts.test.cjs` on Node 22+.
