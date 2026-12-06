#!/usr/bin/env bash
# SonarQube analysis + quality gate. EXACT branch `main` only: any other branch name exits without contacting Sonar.
# The analysis token is read from SSM Parameter Store with the agent's instance role (published by the SonarQube host at first boot);
# it is passed to the scanner through the SONAR_TOKEN environment variable — never on a command line, never printed.
#   BRANCH_NAME (Jenkins)   SONAR_URL (global env on the agent)   AWS_REGION   SSM_PREFIX (default /multihub)
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$(repo_root)"
require_env BRANCH_NAME
if [ "$BRANCH_NAME" != "main" ]; then log "branch '$BRANCH_NAME' is not main — Sonar skipped by policy"; exit 0; fi
require_env SONAR_URL AWS_REGION
require_cmd aws sonar-scanner
forbid_static_aws_keys
SONAR_TOKEN="$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption --name "${SSM_PREFIX:-/multihub}/sonarqube/token" --query Parameter.Value --output text)" \
  || die "could not read the Sonar token from SSM (is the SonarQube host finished booting?)"
export SONAR_TOKEN
log "running sonar-scanner against ${SONAR_URL} (quality gate wait enabled)"
mkdir -p build
sonar-scanner -Dsonar.host.url="$SONAR_URL" -Dsonar.scanner.metadataFilePath="$PWD/build/sonar-report-task.txt"
