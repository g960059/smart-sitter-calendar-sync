#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-northeast1}"
REPO="${REPO:-poppins-sync}"
IMAGE_NAME="${IMAGE_NAME:-poppins-sync}"
JOB_NAME="${JOB_NAME:-poppins-sync}"
LOG_LEVEL="${LOG_LEVEL:-info}"

JOB_SA_NAME="${JOB_SA_NAME:-poppins-runner-sa}"
JOB_SA_EMAIL="${JOB_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

SECRET_SMARTSITTER_EMAIL="${SECRET_SMARTSITTER_EMAIL:-smartsitter-email}"
SECRET_SMARTSITTER_PASSWORD="${SECRET_SMARTSITTER_PASSWORD:-smartsitter-password}"
SECRET_SLACK_WEBHOOK_URL="${SECRET_SLACK_WEBHOOK_URL:-slack-webhook-url}"
SECRET_GOOGLE_CALENDAR_ID="${SECRET_GOOGLE_CALENDAR_ID:-google-calendar-id}"
SECRET_GCAL_KEY="${SECRET_GCAL_KEY:-gcal-service-account-key}"

if [[ -z "$PROJECT_ID" ]]; then
  echo "Set PROJECT_ID or configure gcloud default project." >&2
  exit 1
fi

if [[ -z "${IMAGE_TAG:-}" ]]; then
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    IMAGE_TAG="$(git rev-parse --short HEAD)"
  else
    IMAGE_TAG="$(date +%Y%m%d-%H%M%S)"
  fi
fi

IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE_NAME}:${IMAGE_TAG}"

echo "Building image: ${IMAGE_URI}"
gcloud builds submit --tag "$IMAGE_URI" --project "$PROJECT_ID"

SECRETS_ARG="SMARTSITTER_EMAIL=${SECRET_SMARTSITTER_EMAIL}:latest,SMARTSITTER_PASSWORD=${SECRET_SMARTSITTER_PASSWORD}:latest,SLACK_WEBHOOK_URL=${SECRET_SLACK_WEBHOOK_URL}:latest,GOOGLE_CALENDAR_ID=${SECRET_GOOGLE_CALENDAR_ID}:latest,GOOGLE_SERVICE_ACCOUNT_KEY=${SECRET_GCAL_KEY}:latest"

echo "Deploying Cloud Run job: ${JOB_NAME}"
if gcloud run jobs describe "$JOB_NAME" --region "$REGION" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud run jobs update "$JOB_NAME" \
    --image "$IMAGE_URI" \
    --region "$REGION" \
    --project "$PROJECT_ID" \
    --service-account "$JOB_SA_EMAIL" \
    --set-secrets "$SECRETS_ARG" \
    --set-env-vars "HEADLESS=true,LOG_LEVEL=${LOG_LEVEL}" \
    --tasks 1 \
    --max-retries 0 \
    --task-timeout 600s \
    --memory 1Gi \
    --cpu 1
else
  gcloud run jobs create "$JOB_NAME" \
    --image "$IMAGE_URI" \
    --region "$REGION" \
    --project "$PROJECT_ID" \
    --service-account "$JOB_SA_EMAIL" \
    --set-secrets "$SECRETS_ARG" \
    --set-env-vars "HEADLESS=true,LOG_LEVEL=${LOG_LEVEL}" \
    --tasks 1 \
    --max-retries 0 \
    --task-timeout 600s \
    --memory 1Gi \
    --cpu 1
fi

echo "Deployment complete."
