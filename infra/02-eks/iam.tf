# EC2 instance roles. NO static access keys anywhere: every host authenticates through its instance profile.
data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

# ---------- Jenkins controller: orchestration only ----------
resource "aws_iam_role" "jenkins_controller" {
  name               = "${var.project_name}-jenkins-controller"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "controller_ssm" {
  role       = aws_iam_role.jenkins_controller.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore" # Session Manager (shell without SSH)
}

data "aws_iam_policy_document" "controller" {
  statement {
    sid       = "PublishBootstrapValues"
    actions   = ["ssm:PutParameter"]
    resources = ["arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter${local.ssm_prefix}/jenkins/*"]
  }
}

resource "aws_iam_role_policy" "controller" {
  name   = "bootstrap-parameters"
  role   = aws_iam_role.jenkins_controller.id
  policy = data.aws_iam_policy_document.controller.json
}

resource "aws_iam_instance_profile" "jenkins_controller" {
  name = "${var.project_name}-jenkins-controller"
  role = aws_iam_role.jenkins_controller.name
}

# ---------- Jenkins agent: builds, pushes, deploys ----------
resource "aws_iam_role" "jenkins_agent" {
  name               = "${var.project_name}-jenkins-agent"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "agent_ssm" {
  role       = aws_iam_role.jenkins_agent.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "agent" {
  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # this action does not support resource-level permissions
  }
  statement {
    sid = "EcrPushPull"
    actions = [
      "ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload",
      "ecr:PutImage", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:DescribeImages", "ecr:DescribeRepositories",
      "ecr:DescribeImageScanFindings",
    ]
    resources = [for r in aws_ecr_repository.app : r.arn]
  }
  statement {
    sid       = "EksKubeconfig"
    actions   = ["eks:DescribeCluster"]
    resources = [module.eks.cluster_arn]
  }
  statement {
    sid       = "ReadAppSecret"
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
    resources = ["${local.secret_arn_prefix}-*"]
  }
  statement {
    sid       = "ReadCiParameters"
    actions   = ["ssm:GetParameter", "ssm:GetParameters"]
    resources = ["arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter${local.ssm_prefix}/*"]
  }
  statement {
    sid       = "AssetsUpload"
    actions   = ["s3:PutObject", "s3:GetObject", "s3:ListBucket"]
    resources = [local.assets_arn, "${local.assets_arn}/*"]
  }
}

resource "aws_iam_role_policy" "agent" {
  name   = "ci-permissions"
  role   = aws_iam_role.jenkins_agent.id
  policy = data.aws_iam_policy_document.agent.json
}

resource "aws_iam_instance_profile" "jenkins_agent" {
  name = "${var.project_name}-jenkins-agent"
  role = aws_iam_role.jenkins_agent.name
}

# ---------- SonarQube host ----------
resource "aws_iam_role" "sonarqube" {
  name               = "${var.project_name}-sonarqube"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "sonarqube_ssm" {
  role       = aws_iam_role.sonarqube.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "sonarqube" {
  statement {
    sid       = "PublishBootstrapValues"
    actions   = ["ssm:PutParameter"]
    resources = ["arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter${local.ssm_prefix}/sonarqube/*"]
  }
}

resource "aws_iam_role_policy" "sonarqube" {
  name   = "bootstrap-parameters"
  role   = aws_iam_role.sonarqube.id
  policy = data.aws_iam_policy_document.sonarqube.json
}

resource "aws_iam_instance_profile" "sonarqube" {
  name = "${var.project_name}-sonarqube"
  role = aws_iam_role.sonarqube.name
}
