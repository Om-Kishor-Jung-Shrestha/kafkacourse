variable "domain_name" {
  description = "Registered apex domain, e.g. example.com (no scheme, no trailing dot)."
  type        = string
  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.domain_name)) && !endswith(var.domain_name, "yourdomain.com")
    error_message = "domain_name must be a real lowercase domain such as example.com."
  }
}

variable "aws_region" {
  description = "Workload region (Elastic IPs live here)."
  type        = string
  default     = "ap-southeast-2"
}

variable "project_name" {
  description = "Prefix for resource names."
  type        = string
  default     = "multihub"
}

variable "environment" {
  description = "Environment tag."
  type        = string
  default     = "lab"
}

variable "assets_bucket_name" {
  description = "Globally unique name of the private assets/media bucket (cdn.<domain>)."
  type        = string
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$", var.assets_bucket_name)) && !can(regex("\\.\\.", var.assets_bucket_name))
    error_message = "3-63 chars, lowercase letters, digits, hyphens and dots; start/end alphanumeric; no consecutive dots."
  }
}

variable "assets_force_destroy" {
  description = "true lets `terraform destroy` delete the bucket WITH its objects. Leave false unless you really want that."
  type        = bool
  default     = false
}

variable "assets_versioning" {
  description = "Keep old object versions (recovery) — costs storage."
  type        = bool
  default     = true
}

variable "waf_rate_limit" {
  description = "Requests per 5 minutes per client IP before the rate rule blocks (WAF minimum 10)."
  type        = number
  default     = 2000
  validation {
    condition     = var.waf_rate_limit >= 10
    error_message = "WAF rate-based rules need a limit of at least 10."
  }
}

variable "waf_managed_rules_action" {
  description = "`count` = log only (use first to find false positives; the Common rule set also blocks request bodies > 8 KB, i.e. file uploads), `block` = enforce."
  type        = string
  default     = "count"
  validation {
    condition     = contains(["count", "block"], var.waf_managed_rules_action)
    error_message = "Use count or block."
  }
}

variable "ops_allowed_cidrs" {
  description = "IPv4 CIDRs allowed to open the operator UIs (*.ops.<domain>: Grafana, Prometheus, Kafka UI, RedisInsight, Adminer, Alloy, Dapr, Argo CD). Everyone else is blocked by WAF. Example: [\"203.0.113.7/32\"]."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.ops_allowed_cidrs : can(cidrhost(c, 0))])
    error_message = "Each entry must be a valid IPv4 CIDR."
  }
}

variable "tags" {
  description = "Extra tags for every resource."
  type        = map(string)
  default     = {}
}

variable "caa_issuers" {
  description = "Certificate authorities allowed to issue for the domain (CAA). ACM uses Amazon's CAs."
  type        = list(string)
  default     = ["amazon.com", "amazontrust.com", "awstrust.com", "amazonaws.com"]
}

variable "apex_txt_records" {
  description = "TXT values to publish at the domain apex, e.g. [\"google-site-verification=abc123\"] (Google Search Console domain verification for Google sign-in)."
  type        = list(string)
  default     = []
}

variable "enable_dnssec" {
  description = "Sign the public zone with DNSSEC (creates a us-east-1 KMS key, about $1/month). The DS record must still be published at your registrar AFTER delegation works (output dnssec_ds_record)."
  type        = bool
  default     = true
}
