$ErrorActionPreference = "Stop"

$ProjectId = "project-f3257ac8-56a6-453c-94b"
$Bucket = "ielts-workbench-private-337893304981"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$Source = Join-Path $RepoRoot "private-materials\official\ielts-org-academic-samples-2023-v1"
$Target = "gs://$Bucket/official/ielts-org-academic-samples-2023-v1"

if (-not (Test-Path -LiteralPath $Source)) {
  throw "Official sample pack is missing: $Source"
}

$existing = & gcloud storage buckets describe "gs://$Bucket" --project=$ProjectId --format="value(name)" 2>$null
if (-not $existing) {
  & gcloud storage buckets create "gs://$Bucket" --project=$ProjectId --location=ASIA --uniform-bucket-level-access --public-access-prevention
}

& gcloud storage cp --recursive (Join-Path $Source "documents") "$Target/"
& gcloud storage cp --recursive (Join-Path $Source "audio") "$Target/"
& gcloud storage cp (Join-Path $Source "pack.manifest.json") "$Target/pack.manifest.json"

& gcloud storage buckets describe "gs://$Bucket" --project=$ProjectId --format="json"
