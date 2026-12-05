/** Sends a build e-mail through the Jenkins Mailer (Gmail SMTP, app password from SSM). Never fails the build: a mail problem is only logged. */
def call(String status, String extra = '') {
  def to = (env.ALERT_EMAIL_TO ?: '').trim()
  if (!to) { echo "notifyEmail: ALERT_EMAIL_TO is empty — e-mail skipped (run scripts/jenkins/put-mail-credentials.sh)"; return }
  try {
    mail to: to,
         subject: "[MultiHub CI] ${status}: ${env.JOB_NAME} #${env.BUILD_NUMBER}",
         body: """Result : ${status}
Job    : ${env.JOB_NAME} #${env.BUILD_NUMBER}
Branch : ${env.BRANCH_NAME ?: '-'}
Commit : ${(env.GIT_COMMIT_FULL ?: '-').take(12)}
Duration: ${currentBuild.durationString}
URL    : ${env.BUILD_URL}
${extra}
"""
  } catch (err) {
    echo "notifyEmail: could not send mail (${err.message})"
  }
}
