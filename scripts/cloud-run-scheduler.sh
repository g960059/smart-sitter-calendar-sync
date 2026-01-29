#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-northeast1}"
SCHEDULER_REGION="${SCHEDULER_REGION:-$REGION}"
JOB_NAME="${JOB_NAME:-poppins-sync}"
SCHEDULER_NAME="${SCHEDULER_NAME:-poppins-sync-cron}"
SCHEDULE="${SCHEDULE:-0 9 * * 2,5}"
TIME_ZONE="${TIME_ZONE:-Asia/Tokyo}"

SCHEDULER_SA_NAME="${SCHEDULER_SA_NAME:-poppins-scheduler-sa}"
SCHEDULER_SA_EMAIL="${SCHEDULER_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

if [[ -z "$PROJECT_ID" ]]; then
  echo "Set PROJECT_ID or configure gcloud default project." >&2
  exit 1
fi

RUN_URI="https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/${JOB_NAME}:run"

echo "Granting invoker role to scheduler service account..."
gcloud run jobs add-iam-policy-binding "$JOB_NAME" \
  --region "$REGION" \
  --project "$PROJECT_ID" \
  --member="serviceAccount:${SCHEDULER_SA_EMAIL}" \
  --role="roles/run.invoker" >/dev/null

echo "Creating/updating Cloud Scheduler job: ${SCHEDULER_NAME}"
if gcloud scheduler jobs describe "$SCHEDULER_NAME" --location "$SCHEDULER_REGION" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud scheduler jobs update http "$SCHEDULER_NAME" \
    --location "$SCHEDULER_REGION" \
    --project "$PROJECT_ID" \
    --schedule "$SCHEDULE" \
    --time-zone "$TIME_ZONE" \
    --uri "$RUN_URI" \
    --http-method POST \
    --oauth-service-account-email "$SCHEDULER_SA_EMAIL" \
    --oauth-token-scope "https://www.googleapis.com/auth/cloud-platform"
else
  gcloud scheduler jobs create http "$SCHEDULER_NAME" \
    --location "$SCHEDULER_REGION" \
    --project "$PROJECT_ID" \
    --schedule "$SCHEDULE" \
    --time-zone "$TIME_ZONE" \
    --uri "$RUN_URI" \
    --http-method POST \
    --oauth-service-account-email "$SCHEDULER_SA_EMAIL" \
    --oauth-token-scope "https://www.googleapis.com/auth/cloud-platform"
fi

echo "Scheduler setup complete."
