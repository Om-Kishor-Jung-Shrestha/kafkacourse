provider "aws" {
  region = var.aws_region
  default_tags {
    tags = merge(local.common_tags, var.tags)
  }
}

# Helm / Kubernetes talk to the cluster created in eks.tf. Short-lived tokens come from the AWS CLI (`aws eks get-token`), so the machine
# running Terraform needs the AWS CLI v2 on PATH and the AWS identity that creates the cluster (it becomes cluster admin).
provider "helm" {
  kubernetes {
    host                   = module.eks.cluster_endpoint
    cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
    exec {
      api_version = "client.authentication.k8s.io/v1beta1"
      command     = "aws"
      args        = ["eks", "get-token", "--cluster-name", module.eks.cluster_name, "--region", var.aws_region]
    }
  }
}

provider "kubernetes" {
  host                   = module.eks.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
  exec {
    api_version = "client.authentication.k8s.io/v1beta1"
    command     = "aws"
    args        = ["eks", "get-token", "--cluster-name", module.eks.cluster_name, "--region", var.aws_region]
  }
}
