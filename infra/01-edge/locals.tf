locals {
  common_tags = {
    Project     = var.project_name
    Environment = var.environment
    Layer       = "01-edge"
    ManagedBy   = "terraform"
  }

  app_fqdn    = "app.${var.domain_name}"
  api_fqdn    = "api.${var.domain_name}"
  cdn_fqdn    = "cdn.${var.domain_name}"
  origin_fqdn = "origin.${var.domain_name}" # created by layer 02-eks (CNAME -> Kong NLB)
  ops_alias   = "*.ops.${var.domain_name}"  # grafana.ops.<domain>, kafka-ui.ops.<domain>, ...
}
