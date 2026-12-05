# web ACL: AWS managed Common rules (count or block, see var.waf_managed_rules_action) + per-IP rate limit (always block).
resource "aws_wafv2_web_acl" "web" {
  provider    = aws.us_east_1
  name        = "${var.project_name}-web"
  description = "app/api/cdn: managed common rules + rate limit"
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  rule {
    name     = "rate-limit-per-ip"
    priority = 10
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = var.waf_rate_limit
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.project_name}-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "aws-managed-common"
    priority = 20
    override_action {
      dynamic "count" {
        for_each = var.waf_managed_rules_action == "count" ? [1] : []
        content {}
      }
      dynamic "none" {
        for_each = var.waf_managed_rules_action == "block" ? [1] : []
        content {}
      }
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.project_name}-common"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.project_name}-web"
    sampled_requests_enabled   = true
  }
}

# ops ACL: DEFAULT BLOCK, only operator IPs pass. With an empty ops_allowed_cidrs nobody can open the UIs (fail closed).
resource "aws_wafv2_ip_set" "ops_allowed" {
  provider           = aws.us_east_1
  name               = "${var.project_name}-ops-allowed"
  description        = "Operators allowed to open the ops UIs"
  scope              = "CLOUDFRONT"
  ip_address_version = "IPV4"
  addresses          = var.ops_allowed_cidrs
}

resource "aws_wafv2_web_acl" "ops" {
  provider    = aws.us_east_1
  name        = "${var.project_name}-ops"
  description = "Operator UIs: allow-list only"
  scope       = "CLOUDFRONT"

  default_action {
    block {}
  }

  rule {
    name     = "allow-operator-ips"
    priority = 10
    action {
      allow {}
    }
    statement {
      ip_set_reference_statement {
        arn = aws_wafv2_ip_set.ops_allowed.arn
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.project_name}-ops-allow"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.project_name}-ops"
    sampled_requests_enabled   = true
  }
}
