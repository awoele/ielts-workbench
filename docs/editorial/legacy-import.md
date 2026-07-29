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
Delete the temporary package to roll back a dry run; neither dry-run nor package
mode changes cloud state.

Upload to the private bucket and register the three normalized readers through
the authenticated site endpoint:

```powershell
$env:GOOGLE_ACCESS_TOKEN = (gcloud auth print-access-token)
$env:IELTS_ACCESS_PHRASE = Get-Content -Raw ".local/access-phrase.txt"
npm --prefix web run editorial:legacy:upload
Remove-Item Env:GOOGLE_ACCESS_TOKEN, Env:IELTS_ACCESS_PHRASE
```

The uploader never prints either credential. Every source file is read again
and checked against the package byte count and SHA-256 before upload. The GCS
copy is downloaded and checked again before the site receives its asset
metadata. Object creation uses `ifGenerationMatch=0`; an unchanged rerun sees
the existing object, verifies it, and idempotently upserts the same article and
asset records. If a run stops after only some objects were uploaded, rerun the
same command. A source file that changed under the same object key fails the
integrity check instead of silently replacing the private object.

Custom targets can call the script directly with `--upload --endpoint <origin>
--bucket <name>`. The endpoint must be HTTPS except for localhost testing.
