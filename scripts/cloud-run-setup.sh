#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-northeast1}"
REPO="${REPO:-poppins-sync}"

GCAL_SA_NAME="${GCAL_SA_NAME:-poppins-gcal-sa}"
JOB_SA_NAME="${JOB_SA_NAME:-poppins-runner-sa}"
SCHEDULER_SA_NAME="${SCHEDULER_SA_NAME:-poppins-scheduler-sa}"

SECRET_SMARTSITTER_EMAIL="${SECRET_SMARTSITTER_EMAIL:-smartsitter-email}"
SECRET_SMARTSITTER_PASSWORD="${SECRET_SMARTSITTER_PASSWORD:-smartsitter-password}"
SECRET_SLACK_WEBHOOK_URL="${SECRET_SLACK_WEBHOOK_URL:-slack-webhook-url}"
SECRET_GOOGLE_CALENDAR_ID="${SECRET_GOOGLE_CALENDAR_ID:-google-calendar-id}"
SECRET_GCAL_KEY="${SECRET_GCAL_KEY:-gcal-service-account-key}"

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required env var: $name" >&2
    exit 1
  fi
}

if [[ -z "$PROJECT_ID" ]]; then
  echo "Set PROJECT_ID or configure gcloud default project." >&2
  exit 1
fi

require_env SMARTSITTER_EMAIL
require_env SMARTSITTER_PASSWORD
require_env SLACK_WEBHOOK_URL
require_env GOOGLE_CALENDAR_ID

echo "Enabling required APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudscheduler.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  iam.googleapis.com \
  calendar-json.googleapis.com \
  --project "$PROJECT_ID"

PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

echo "Ensuring Artifact Registry repo: $REPO ($REGION)"
if ! gcloud artifacts repositories describe "$REPO" --location "$REGION" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$REPO" \
    --repository-format=docker \
    --location "$REGION" \
    --project "$PROJECT_ID"
fi

create_sa() {
  local name="$1"
  local display="$2"
  local email="${name}@${PROJECT_ID}.iam.gserviceaccount.com"
  if ! gcloud iam service-accounts describe "$email" --project "$PROJECT_ID" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$name" --display-name "$display" --project "$PROJECT_ID"
  fi
}

create_sa "$GCAL_SA_NAME" "Poppins GCal sync (API auth)"
create_sa "$JOB_SA_NAME" "Poppins Cloud Run job runtime"
create_sa "$SCHEDULER_SA_NAME" "Poppins Cloud Scheduler invoker"

GCAL_SA_EMAIL="${GCAL_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
JOB_SA_EMAIL="${JOB_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
SCHEDULER_SA_EMAIL="${SCHEDULER_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

upsert_secret() {
  local secret_name="$1"
  local value="$2"
  if ! gcloud secrets describe "$secret_name" --project "$PROJECT_ID" >/dev/null 2>&1; then
    gcloud secrets create "$secret_name" --replication-policy=automatic --project "$PROJECT_ID" >/dev/null
  fi
  printf '%s' "$value" | gcloud secrets versions add "$secret_name" --data-file=- --project "$PROJECT_ID" >/dev/null
}

echo "Storing secrets..."
upsert_secret "$SECRET_SMARTSITTER_EMAIL" "$SMARTSITTER_EMAIL"
upsert_secret "$SECRET_SMARTSITTER_PASSWORD" "$SMARTSITTER_PASSWORD"
upsert_secret "$SECRET_SLACK_WEBHOOK_URL" "$SLACK_WEBHOOK_URL"
upsert_secret "$SECRET_GOOGLE_CALENDAR_ID" "$GOOGLE_CALENDAR_ID"

if [[ -n "${ROTATE_GCAL_KEY:-}" ]] || ! gcloud secrets describe "$SECRET_GCAL_KEY" --project "$PROJECT_ID" >/dev/null 2>&1; then
  tmp_key="$(mktemp)"
  trap 'rm -f "$tmp_key"' EXIT
  gcloud iam service-accounts keys create "$tmp_key" --iam-account "$GCAL_SA_EMAIL" --project "$PROJECT_ID" >/dev/null
  gcal_key_json="$(cat "$tmp_key")"
  upsert_secret "$SECRET_GCAL_KEY" "$gcal_key_json"
else
  echo "Secret $SECRET_GCAL_KEY already exists; set ROTATE_GCAL_KEY=1 to create a new key."
fi

echo "Granting IAM roles..."
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${JOB_SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" >/dev/null

CLOUD_BUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${CLOUD_BUILD_SA}" \
  --role="roles/artifactregistry.writer" >/dev/null

SCHEDULER_AGENT="service-${PROJECT_NUMBER}@gcp-sa-cloudscheduler.iam.gserviceaccount.com"
gcloud iam service-accounts add-iam-policy-binding "$SCHEDULER_SA_EMAIL" \
  --member="serviceAccount:${SCHEDULER_AGENT}" \
  --role="roles/iam.serviceAccountTokenCreator" >/dev/null

cat <<EOF
Setup complete.

Service account for Calendar API:
  ${GCAL_SA_EMAIL}

Next step:
  Share the target Google Calendar with the above service account (writer access).
EOF
