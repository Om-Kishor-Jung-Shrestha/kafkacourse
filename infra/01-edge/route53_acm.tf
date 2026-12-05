resource "aws_route53_zone" "main" {
  name    = var.domain_name
  comment = "${var.project_name} public zone (managed by Terraform layer 01-edge)"
}

# One certificate for everything CloudFront serves. `*.domain` covers app/api/cdn but NOT two-label names, hence the extra *.ops SAN.
resource "aws_acm_certificate" "edge" {
  provider                  = aws.us_east_1
  domain_name               = var.domain_name
  subject_alternative_names = ["*.${var.domain_name}", local.ops_alias]
  validation_method         = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

# apex and wildcard share ONE validation record; keying by domain name + allow_overwrite handles the duplicate safely.
resource "aws_route53_record" "cert_validation" {
  for_each = {
    for o in aws_acm_certificate.edge.domain_validation_options : o.domain_name => {
      name   = o.resource_record_name
      record = o.resource_record_value
      type   = o.resource_record_type
    }
  }
  zone_id         = aws_route53_zone.main.zone_id
  name            = each.value.name
  type            = each.value.type
  records         = [each.value.record]
  ttl             = 60
  allow_overwrite = true
}

# Waits until the certificate is ISSUED. This only completes after the registrar's nameservers point at the zone above:
# `terraform apply` prints route53_nameservers early in the run only if it gets that far — see README (two-step first apply).
resource "aws_acm_certificate_validation" "edge" {
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.edge.arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
  timeouts {
    create = "45m"
  }
}

# --- public DNS names -> CloudFront (A + AAAA aliases) ---
locals {
  cloudfront_records = {
    app = { name = local.app_fqdn, dist = aws_cloudfront_distribution.web }
    api = { name = local.api_fqdn, dist = aws_cloudfront_distribution.web }
    cdn = { name = local.cdn_fqdn, dist = aws_cloudfront_distribution.cdn }
    ops = { name = local.ops_alias, dist = aws_cloudfront_distribution.ops }
  }
  alias_types = ["A", "AAAA"]
  alias_records = {
    for pair in setproduct(keys(local.cloudfront_records), local.alias_types) :
    "${pair[0]}-${pair[1]}" => { key = pair[0], type = pair[1] }
  }
}

resource "aws_route53_record" "cloudfront" {
  for_each = local.alias_records
  zone_id  = aws_route53_zone.main.zone_id
  name     = local.cloudfront_records[each.value.key].name
  type     = each.value.type
  alias {
    name                   = local.cloudfront_records[each.value.key].dist.domain_name
    zone_id                = local.cloudfront_records[each.value.key].dist.hosted_zone_id
    evaluate_target_health = false
  }
}

# CAA: only these certificate authorities may issue certificates for the domain (defence against mis-issuance). Amazon's CAs cover ACM.
# Using Let's Encrypt (cert-manager) later? Add "letsencrypt.org" to var.caa_issuers, otherwise its issuance will be refused.
resource "aws_route53_record" "caa" {
  zone_id = aws_route53_zone.main.zone_id
  name    = var.domain_name
  type    = "CAA"
  ttl     = 3600
  records = [for ca in var.caa_issuers : "0 issue \"${ca}\""]
}

# Optional TXT records at the apex (domain-ownership proofs such as Google Search Console).
resource "aws_route53_record" "apex_txt" {
  count   = length(var.apex_txt_records) > 0 ? 1 : 0
  zone_id = aws_route53_zone.main.zone_id
  name    = var.domain_name
  type    = "TXT"
  ttl     = 300
  records = var.apex_txt_records
}
