data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_caller_identity" "current" {}

locals {
  common_tags = {
    Project     = var.project_name
    Environment = var.environment
    Layer       = "02-eks"
    ManagedBy   = "terraform"
  }

  azs = length(var.azs) == 2 ? var.azs : slice(data.aws_availability_zones.available.names, 0, 2)

  domain_name = data.terraform_remote_state.edge.outputs.domain_name
  zone_id     = data.terraform_remote_state.edge.outputs.route53_zone_id
  assets_arn  = data.terraform_remote_state.edge.outputs.assets_bucket_arn

  jenkins_ui_cidrs  = var.jenkins_ui_open_to_world ? ["0.0.0.0/0"] : (length(var.jenkins_ui_allowed_cidrs) > 0 ? var.jenkins_ui_allowed_cidrs : var.allowed_ssh_cidrs)
  eks_public_cidrs  = length(var.eks_public_access_cidrs) > 0 ? var.eks_public_access_cidrs : var.allowed_ssh_cidrs
  ecr_registry      = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com"
  origin_fqdn       = "origin.${local.domain_name}"
  secret_arn_prefix = "arn:aws:secretsmanager:${var.aws_region}:${data.aws_caller_identity.current.account_id}:secret:${var.aws_secret_name}"
  ssm_prefix        = "/${var.project_name}"
}
