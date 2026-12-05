# Distribution layout (documented in docs/decisions.md):
#   web  -> app.<domain> + api.<domain>   custom origin origin.<domain> (Kong NLB), nothing cached, Host forwarded so Kong routes by host
#   ops  -> *.ops.<domain>                same origin, WAF default-BLOCK with an operator IP allow-list (Grafana, Kafka UI, ...)
#   cdn  -> cdn.<domain>                  private S3 bucket through Origin Access Control
# Origin leg is HTTP (the NLB has no certificate); TLS ends at CloudFront. See docs/decisions.md for the trade-off and the hardening path.

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# AllViewer: forwards ALL viewer headers (Host, Authorization, cookies) and query strings to the origin — required so Kong routes by
# the public hostname and the backend receives Authorization and cookies. Valid together with CachingDisabled.
data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewer"
}

resource "aws_cloudfront_origin_access_control" "assets" {
  name                              = "${var.project_name}-assets-oac"
  description                       = "OAC for the private assets bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

locals {
  dynamic_origin_id = "kong-origin"
}

resource "aws_cloudfront_distribution" "web" {
  enabled         = true
  comment         = "${var.project_name} app + api -> Kong"
  aliases         = [local.app_fqdn, local.api_fqdn]
  http_version    = "http2and3"
  is_ipv6_enabled = true
  price_class     = "PriceClass_All"
  web_acl_id      = aws_wafv2_web_acl.web.arn

  origin {
    domain_name = local.origin_fqdn
    origin_id   = local.dynamic_origin_id
    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "http-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 60
      origin_keepalive_timeout = 30
    }
  }

  default_cache_behavior {
    target_origin_id         = local.dynamic_origin_id
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = true
    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.edge.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }
}

resource "aws_cloudfront_distribution" "ops" {
  enabled         = true
  comment         = "${var.project_name} operator UIs -> Kong (WAF allow-list)"
  aliases         = [local.ops_alias]
  http_version    = "http2"
  is_ipv6_enabled = false # the WAF allow-list is IPv4-only
  price_class     = "PriceClass_All"
  web_acl_id      = aws_wafv2_web_acl.ops.arn

  origin {
    domain_name = local.origin_fqdn
    origin_id   = local.dynamic_origin_id
    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "http-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 60
      origin_keepalive_timeout = 30
    }
  }

  default_cache_behavior {
    target_origin_id         = local.dynamic_origin_id
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = true
    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.edge.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }
}

resource "aws_cloudfront_distribution" "cdn" {
  enabled         = true
  comment         = "${var.project_name} static assets (private S3 via OAC)"
  aliases         = [local.cdn_fqdn]
  http_version    = "http2and3"
  is_ipv6_enabled = true
  price_class     = "PriceClass_All"
  web_acl_id      = aws_wafv2_web_acl.web.arn

  origin {
    domain_name              = aws_s3_bucket.assets.bucket_regional_domain_name
    origin_id                = "assets-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.assets.id
  }

  default_cache_behavior {
    target_origin_id       = "assets-s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = data.aws_cloudfront_cache_policy.optimized.id
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.edge.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }
}
