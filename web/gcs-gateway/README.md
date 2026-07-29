# Private GCS gateway

This Cloud Run service exposes only `PUT`, `GET`, and `DELETE` for validated
`editorial/...` object keys. It authenticates Worker requests through the
dedicated `X-Ielts-Gcs-Gateway-Key` header with the server-only
`GCS_GATEWAY_SECRET`, then uses the Cloud Run service identity and Application
Default Credentials to access the private bucket. Do not set
`GOOGLE_APPLICATION_CREDENTIALS` or mount a service-account key.

Runtime configuration:

- `GCS_BUCKET_NAME`: private Cloud Storage bucket.
- `GCS_GATEWAY_SECRET`: random 32-512 character value stored as a Cloud Run
  secret and as a server-side Worker secret.
- `PORT`: supplied by Cloud Run.

The attached user-managed service account needs only object read/write/delete
permissions for the target bucket. The gateway intentionally caps request and
object size at 32 MiB, matching the Cloud Run HTTP/1 request limit.

Create the secret from a local file so its value never appears in shell history,
grant the runtime identity access, and deploy from this directory:

```text
gcloud secrets create GATEWAY_SECRET_NAME --replication-policy=automatic
gcloud secrets versions add GATEWAY_SECRET_NAME --data-file=PATH_TO_SECRET_FILE
gcloud secrets add-iam-policy-binding GATEWAY_SECRET_NAME --member=serviceAccount:SERVICE_ACCOUNT --role=roles/secretmanager.secretAccessor
gcloud run deploy ielts-workbench-gcs-gateway --source . --region=REGION --service-account=SERVICE_ACCOUNT --no-invoker-iam-check --set-env-vars=GCS_BUCKET_NAME=BUCKET_NAME --set-secrets=GCS_GATEWAY_SECRET=GATEWAY_SECRET_NAME:latest
```

`--no-invoker-iam-check` leaves invocation authentication to the dedicated,
high-entropy gateway header. Configure the same secret as the Worker's
`GCS_GATEWAY_SECRET` and the resulting `run.app` URL as `GCS_GATEWAY_URL`.

Run the isolated test suite with `npm test`.
