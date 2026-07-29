# Legacy editorial import

The importer reads the private legacy tree, converts each paired desktop/mobile
issue into the normalized bilingual reader contract, and inventories every
private HTML, image, and PDF with a deterministic GCS object key and SHA-256.
It never copies source material into Git.

Dry-run the real inventory:

```powershell
npm --prefix web run editorial:legacy:dry-run
```

Write a private package outside the repository:

```powershell
node web/scripts/import-legacy-editorial.mjs `
  --source "D:\Documents\随便\output" `
  --output "$env:TEMP\ielts-editorial-import"
```

Expected inventory: three issues, six HTML renderings, eleven editorial images,
and ten PDFs. Re-running against unchanged files produces identical checksums.
Delete the temporary package to roll back a dry run; no cloud state is changed
until the authenticated uploader is invoked.
