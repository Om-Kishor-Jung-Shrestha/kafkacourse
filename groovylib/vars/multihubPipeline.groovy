import org.multihub.Branch

/**
 * MultiHub CI/CD pipeline (declarative, runs on the `docker-agent` node).
 *
 *  every branch / PR : checks -> unit+API+integration tests -> quality (lint/type) -> E2E (failures make the build UNSTABLE, never FAILED)
 *  main only         : + SonarQube analysis & quality gate -> build+scan images -> push to ECR (digests) -> manual approval ->
 *                      sync secrets -> promote digests to branch gitops/dev (Argo CD deploys) -> wait for rollout -> smoke test
 *
 * Policy decisions (see docs/jenkins/README.md): E2E failure = UNSTABLE and the pipeline CONTINUES; Sonar and deploy run on the exact
 * branch name `main` only; no stage ever prints a secret; AWS access is the EC2 instance role only.
 */
def call(Map cfg = [:]) {
  pipeline {
    agent { label 'docker-agent' }
    options {
      timestamps()
      ansiColor('xterm')
      disableConcurrentBuilds()
      timeout(time: 90, unit: 'MINUTES')
      buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '5'))
    }
    environment {
      CI = 'true'
      CI_COMPOSE_PROJECT = "multihub-ci-b${env.BUILD_NUMBER}"
      COMPOSE_FILE = 'docker-compose.yml:docker-compose.ci.yml'
      // Image vulnerabilities are REPORTED (build/trivy/*.txt, archived) but do not block the dev deploy while the remaining
      // findings need major upgrades (Prisma, OpenTelemetry). Secrets in the repo still block. Set to '1' to enforce again.
      TRIVY_IMAGE_EXIT_CODE = '0'
    }
    stages {
      stage('Preflight') {
        steps {
          script {
            env.GIT_COMMIT_FULL = sh(returnStdout: true, script: 'git rev-parse HEAD').trim()
            echo "branch=${env.BRANCH_NAME} commit=${env.GIT_COMMIT_FULL.take(12)} main=${Branch.isMain(env.BRANCH_NAME)}"
          }
          sh 'scripts/ci/verify-pipeline.sh'
          sh 'scripts/ci/ci-stack.sh reap'
        }
      }
      stage('Static checks') {
        parallel {
          stage('Kubernetes manifests') { steps { sh 'scripts/verify-k8s.sh' } }
          stage('Secret + dependency scan') { steps { sh 'scripts/ci/trivy-scan.sh fs' } }
        }
      }
      stage('Tests') {
        steps { sh './scripts/test.sh fast' }
      }
      stage('Quality') {
        steps { sh './scripts/test.sh backend-quality frontend-quality' }
      }
      stage('SonarQube (main only)') {
        when { expression { Branch.isMain(env.BRANCH_NAME) } }
        steps { sh 'BRANCH_NAME="$BRANCH_NAME" scripts/ci/sonar-scan.sh' }
      }
      stage('E2E') {
        steps {
          // E2E policy: report, mark UNSTABLE, keep going. (Change buildResult to 'FAILURE' to make it blocking.)
          catchError(buildResult: 'UNSTABLE', stageResult: 'UNSTABLE') {
            sh './scripts/test.sh e2e'
          }
        }
      }
      stage('Build + scan images') {
        when { expression { Branch.isMain(env.BRANCH_NAME) } }
        steps { sh 'GIT_COMMIT="$GIT_COMMIT_FULL" scripts/ci/build-push.sh build' }
      }
      stage('Push to ECR') {
        when { expression { Branch.isMain(env.BRANCH_NAME) } }
        steps {
          sh 'GIT_COMMIT="$GIT_COMMIT_FULL" scripts/ci/build-push.sh push'
          stash name: 'digests', includes: 'build/image-digests.env'
        }
      }
      stage('Approve deploy to dev') {
        when { expression { Branch.isMain(env.BRANCH_NAME) } }
        steps {
          timeout(time: 60, unit: 'MINUTES') {
            input message: "Deploy ${env.GIT_COMMIT_FULL.take(12)} to dev?", ok: 'Deploy', submitter: 'admin'
          }
        }
      }
      stage('Deploy to dev (GitOps)') {
        when { expression { Branch.isMain(env.BRANCH_NAME) } }
        steps {
          unstash 'digests'
          sh 'scripts/ci/update-kubeconfig.sh'
          sh 'scripts/k8s/sync-secrets.sh'
          withCredentials([usernamePassword(credentialsId: 'git-credentials', usernameVariable: 'GIT_USERNAME', passwordVariable: 'GIT_TOKEN')]) {
            sh '''
              set -a; . build/image-digests.env; set +a
              SOURCE_COMMIT="$GIT_COMMIT_FULL" \
              BACKEND_DIGEST="${BACKEND_IMAGE##*@}" MIGRATE_DIGEST="${MIGRATE_IMAGE##*@}" FRONTEND_DIGEST="${FRONTEND_IMAGE##*@}" \
              scripts/ci/gitops-promote.sh
            '''
          }
          script {
            // ROLLBACK STRATEGY: if the new release does not become healthy (rollout deadline, probes, smoke test), the previous
            // release is restored automatically by reverting the deploy commit on gitops/dev (Argo CD then re-applies the old digests).
            try {
              sh 'scripts/ci/wait-rollout.sh'
              sh 'scripts/ci/smoke.sh'
            } catch (err) {
              echo "Deploy failed (${err.message}) — rolling back to the previous release"
              env.ROLLED_BACK = 'true'
              withCredentials([usernamePassword(credentialsId: 'git-credentials', usernameVariable: 'GIT_USERNAME', passwordVariable: 'GIT_TOKEN')]) {
                sh 'REASON="automatic rollback: build ${BUILD_NUMBER} failed its rollout/smoke test" scripts/ci/gitops-rollback.sh'
              }
              throw err
            }
          }
        }
      }
    }
    post {
      always {
        sh 'scripts/ci/ci-stack.sh down || true'
        sh 'scripts/ci/ci-stack.sh uploads || true'
        junit allowEmptyResults: true, testResults: 'backend/reports/**/*.xml, frontend/reports/**/*.xml'
        archiveArtifacts allowEmptyArchive: true, artifacts: 'build/trivy/**, frontend/tests/e2e/artifacts/**', excludes: '**/*.webm'
        sh 'scripts/ci/ci-stack.sh prune || true'
      }
      failure {
        notifyEmail('FAILED', env.ROLLED_BACK == 'true' ? 'The deployment failed and the previous release was RESTORED automatically (gitops/dev reverted).' : 'See the console log.')
      }
      unstable {
        echo 'UNSTABLE: E2E (or another tolerated check) reported failures. The build continued as configured.'
        notifyEmail('UNSTABLE', 'E2E (or another tolerated check) reported failures; the build continued by policy.')
      }
      fixed { notifyEmail('BACK TO NORMAL', 'The previous build was not successful; this one is.') }
      success {
        script { if (Branch.isMain(env.BRANCH_NAME)) { notifyEmail('SUCCESS — deployed to dev', "Images: ${env.GIT_COMMIT_FULL?.take(12)} (digests in gitops/dev).") } }
      }
    }
  }
}
