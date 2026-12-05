# ---------- identity / naming ----------
variable "aws_region" {
  type    = string
  default = "ap-southeast-2"
}

variable "project_name" {
  type    = string
  default = "multihub"
}

variable "environment" {
  type    = string
  default = "lab"
}

variable "cluster_name" {
  type    = string
  default = "multihub-eks"
}

variable "tags" {
  type    = map(string)
  default = {}
}

# ---------- remote state of layer 01-edge ----------
variable "edge_state_bucket" {
  description = "S3 bucket holding layer 01-edge state (output `state_bucket` of infra/00-state-bootstrap)."
  type        = string
}

variable "edge_state_key" {
  type    = string
  default = "multihub/01-edge/terraform.tfstate"
}

variable "edge_state_region" {
  description = "Region of the state bucket."
  type        = string
  default     = "ap-southeast-2"
}

# ---------- access ----------
variable "key_pair_name" {
  description = "EXISTING EC2 key pair (created in the AWS console from your .pem) used for every EC2 instance. Terraform only references it by name."
  type        = string
  default     = "omkishorjungshrestha"
}

variable "allowed_ssh_cidrs" {
  description = "CIDRs allowed to SSH to the Jenkins controller and agent, e.g. [\"203.0.113.7/32\"]. Required; 0.0.0.0/0 is rejected."
  type        = list(string)
  validation {
    condition     = length(var.allowed_ssh_cidrs) > 0 && alltrue([for c in var.allowed_ssh_cidrs : can(cidrhost(c, 0)) && c != "0.0.0.0/0"])
    error_message = "Provide at least one valid CIDR and never 0.0.0.0/0."
  }
}

variable "jenkins_ui_allowed_cidrs" {
  description = "CIDRs allowed to open the Jenkins UI (TCP 8080). Empty = same as allowed_ssh_cidrs."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.jenkins_ui_allowed_cidrs : can(cidrhost(c, 0)) && c != "0.0.0.0/0"])
    error_message = "Valid CIDRs only, never 0.0.0.0/0."
  }
}

variable "jenkins_ui_open_to_world" {
  description = "true opens the Jenkins UI (plain HTTP, TCP 8080) to the WHOLE internet (0.0.0.0/0). Login stays required (no sign-up, no anonymous read, random admin password), but the page and its login are exposed to scans and password guessing. SSH stays limited to allowed_ssh_cidrs."
  type        = bool
  default     = false
}

variable "sonarqube_ui_open_to_world" {
  description = "true moves SonarQube to a PUBLIC subnet with its own Elastic IP and opens its UI (plain HTTP, TCP 9000) to the whole internet. false (default) keeps it private, reachable only from the Jenkins agent and through an SSH tunnel. SSH to SonarQube is never opened; use SSM Session Manager."
  type        = bool
  default     = false
}

variable "eks_public_access_cidrs" {
  description = "CIDRs allowed to reach the PUBLIC EKS API endpoint (your laptop / the machine running Terraform). Empty = allowed_ssh_cidrs."
  type        = list(string)
  default     = []
}

variable "operator_principal_arns" {
  description = "Extra IAM principals (users/roles) that get cluster-admin through EKS access entries, besides whoever runs terraform apply."
  type        = list(string)
  default     = []
}

# ---------- network ----------
variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
  validation {
    condition     = can(cidrhost(var.vpc_cidr, 0))
    error_message = "vpc_cidr must be a valid CIDR."
  }
}

variable "azs" {
  description = "Exactly two Availability Zones. Empty = the first two available in the region."
  type        = list(string)
  default     = []
  validation {
    condition     = length(var.azs) == 0 || length(var.azs) == 2
    error_message = "Provide exactly two AZs or leave empty."
  }
}

variable "single_nat_gateway" {
  description = "true = one NAT gateway (cheaper, one AZ is a single point of failure for egress)."
  type        = bool
  default     = true
}

# ---------- EKS ----------
variable "kubernetes_version" {
  description = "EKS version. 1.35 is standard-supported at the time of writing; check `aws eks describe-cluster-versions` before apply."
  type        = string
  default     = "1.35"
}

variable "infra_node_instance_type" {
  type    = string
  default = "m7i-flex.large"
  validation {
    condition     = contains(["t3.small", "c7i-flex.large", "m7i-flex.large"], var.infra_node_instance_type)
    error_message = "Use one of the instance families available to this account: t3.small, c7i-flex.large, m7i-flex.large."
  }
}

variable "application_node_instance_type" {
  type    = string
  default = "c7i-flex.large"
  validation {
    condition     = contains(["t3.small", "c7i-flex.large", "m7i-flex.large"], var.application_node_instance_type)
    error_message = "Use one of: t3.small, c7i-flex.large, m7i-flex.large."
  }
}

variable "infra_node_scaling" {
  type = object({ desired = number, min = number, max = number })
  default = {
    desired = 1
    min     = 1
    max     = 1
  }
  validation {
    condition     = var.infra_node_scaling.min <= var.infra_node_scaling.desired && var.infra_node_scaling.desired <= var.infra_node_scaling.max && var.infra_node_scaling.min >= 1
    error_message = "Need 1 <= min <= desired <= max."
  }
}

variable "application_node_scaling" {
  type = object({ desired = number, min = number, max = number })
  default = {
    desired = 2
    min     = 2
    max     = 2
  }
  validation {
    condition     = var.application_node_scaling.min <= var.application_node_scaling.desired && var.application_node_scaling.desired <= var.application_node_scaling.max && var.application_node_scaling.min >= 1
    error_message = "Need 1 <= min <= desired <= max."
  }
}

variable "node_disk_gib" {
  type    = number
  default = 40
}

# ---------- EC2 hosts ----------
variable "jenkins_controller_instance_type" {
  type    = string
  default = "t3.small"
  validation {
    condition     = contains(["t3.small", "c7i-flex.large", "m7i-flex.large"], var.jenkins_controller_instance_type)
    error_message = "Use one of: t3.small, c7i-flex.large, m7i-flex.large."
  }
}

variable "jenkins_controller_root_volume_gib" {
  type    = number
  default = 30
}

variable "jenkins_home_volume_gib" {
  description = "Separate EBS volume for JENKINS_HOME so job history/config survive instance replacement. It is deleted with `terraform destroy` of this layer (documented)."
  type        = number
  default     = 20
}

variable "jenkins_agent_instance_type" {
  type    = string
  default = "c7i-flex.large"
  validation {
    condition     = contains(["c7i-flex.large", "m7i-flex.large"], var.jenkins_agent_instance_type)
    error_message = "Use c7i-flex.large or m7i-flex.large for the build agent."
  }
}

variable "jenkins_agent_root_volume_gib" {
  type    = number
  default = 50
}

variable "sonarqube_instance_type" {
  type    = string
  default = "c7i-flex.large"
  validation {
    condition     = contains(["c7i-flex.large", "m7i-flex.large"], var.sonarqube_instance_type)
    error_message = "SonarQube needs at least 4 GiB RAM: c7i-flex.large or m7i-flex.large."
  }
}

variable "sonarqube_volume_gib" {
  description = "Persistent data volume mounted at /opt/sonarqube (minimum 30)."
  type        = number
  default     = 30
  validation {
    condition     = var.sonarqube_volume_gib >= 30
    error_message = "SonarQube needs at least 30 GiB."
  }
}

variable "sonarqube_image_tag" {
  description = "Pinned SonarQube Community Build image tag. VERIFY the tag exists on Docker Hub before apply: https://hub.docker.com/_/sonarqube/tags"
  type        = string
  default     = "26.1.0.118079-community"
}

variable "agent_swap_gib" {
  type    = number
  default = 4
}

# ---------- registries / apps ----------
variable "ecr_repositories" {
  description = "ECR repository names (private, immutable tags, scan on push)."
  type        = list(string)
  default     = ["multihub-backend", "multihub-frontend"]
}

variable "ecr_force_delete" {
  description = "true lets `terraform destroy` delete repositories that still contain images (they are rebuilt by the pipeline)."
  type        = bool
  default     = true
}

variable "aws_secret_name" {
  description = "AWS Secrets Manager secret holding the application's secrets (flat JSON)."
  type        = string
  default     = "omkafkacourse"
}

variable "git_repo_url" {
  description = "HTTPS URL of THIS repository (Jenkins scans it; Argo CD deploys from it)."
  type        = string
}

# ---------- Helm chart versions (verify before apply: `helm search repo <chart> --versions | head`) ----------
variable "lbc_chart_version" {
  type    = string
  default = "1.14.0"
}

variable "kong_chart_version" {
  type    = string
  default = "0.20.0"
}

variable "dapr_chart_version" {
  type    = string
  default = "1.14.4"
}

variable "dapr_dashboard_chart_version" {
  type    = string
  default = "0.15.0"
}

variable "argocd_chart_version" {
  type    = string
  default = "7.7.16"
}

variable "kong_proxy_service_name" {
  description = "Name of the Kong proxy Service created by the kong/ingress chart for release `kong` (VERIFY: kubectl -n kong get svc)."
  type        = string
  default     = "kong-gateway-proxy"
}

variable "origin_record_ttl" {
  type    = number
  default = 60
}
