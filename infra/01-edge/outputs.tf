output "route53_zone_id" {
  value = aws_route53_zone.main.zone_id
}

output "domain_name" {
  value = var.domain_name
}

output "route53_nameservers" {
  description = "Copy these 4 into your registrar's custom nameserver settings (one time)."
  value       = aws_route53_zone.main.name_servers
}

output "acm_certificate_arn" {
  value = aws_acm_certificate.edge.arn
}

output "assets_bucket_name" {
  value = aws_s3_bucket.assets.id
}

output "assets_bucket_arn" {
  value = aws_s3_bucket.assets.arn
}

output "cloudfront_web_distribution_id" {
  value = aws_cloudfront_distribution.web.id
}

output "cloudfront_web_domain_name" {
  value = aws_cloudfront_distribution.web.domain_name
}

output "cloudfront_ops_distribution_id" {
  value = aws_cloudfront_distribution.ops.id
}

output "cloudfront_ops_domain_name" {
  value = aws_cloudfront_distribution.ops.domain_name
}

output "cloudfront_cdn_distribution_id" {
  value = aws_cloudfront_distribution.cdn.id
}

output "cloudfront_cdn_domain_name" {
  value = aws_cloudfront_distribution.cdn.domain_name
}

output "jenkins_controller_eip_id" {
  value = aws_eip.jenkins_controller.id
}

output "jenkins_controller_public_ip" {
  value = aws_eip.jenkins_controller.public_ip
}

output "jenkins_agent_eip_id" {
  value = aws_eip.jenkins_agent.id
}

output "jenkins_agent_public_ip" {
  value = aws_eip.jenkins_agent.public_ip
}

output "aws_region" {
  value = var.aws_region
}

output "public_urls" {
  description = "Where the platform will be reachable once layer 02 and the Argo CD apps are up."
  value = {
    app            = "https://${local.app_fqdn}"
    api            = "https://${local.api_fqdn}"
    cdn            = "https://${local.cdn_fqdn}"
    grafana        = "https://grafana.ops.${var.domain_name}"
    prometheus     = "https://prometheus.ops.${var.domain_name}"
    kafka_ui       = "https://kafka-ui.ops.${var.domain_name}"
    redis_insight  = "https://redis-insight.ops.${var.domain_name}"
    adminer        = "https://adminer.ops.${var.domain_name}"
    alloy          = "https://alloy.ops.${var.domain_name}"
    dapr_dashboard = "https://dapr.ops.${var.domain_name}"
    argocd         = "https://argocd.ops.${var.domain_name}"
  }
}

output "ops_allowlist_warning" {
  value = length(var.ops_allowed_cidrs) == 0 ? "ops_allowed_cidrs is EMPTY: nobody can open the *.ops UIs (fail closed). Add your IP/32 and apply again." : "operator UIs are open to ${length(var.ops_allowed_cidrs)} CIDR(s) only"
}

# ---- DNSSEC: publish this at the PARENT (registrar) only after `dig NS <domain>` shows the AWS name servers ----
output "dnssec_ds_record" {
  description = "Full DS record text: <key tag> <algorithm> <digest type> <digest>. Null when enable_dnssec = false."
  value       = var.enable_dnssec ? aws_route53_key_signing_key.main[0].ds_record : null
}

output "dnssec_ds_fields" {
  description = "The same DS record split into the fields most registrar forms ask for."
  value = var.enable_dnssec ? {
    key_tag     = aws_route53_key_signing_key.main[0].key_tag
    algorithm   = aws_route53_key_signing_key.main[0].signing_algorithm_type # 13 = ECDSAP256SHA256
    digest_type = aws_route53_key_signing_key.main[0].digest_algorithm_type  # 2 = SHA-256
    digest      = aws_route53_key_signing_key.main[0].digest_value
    flags       = 257
  } : null
}

output "dnssec_public_key" {
  description = "DNSKEY public key (some registrars ask for the key instead of the digest)."
  value       = var.enable_dnssec ? aws_route53_key_signing_key.main[0].public_key : null
}
