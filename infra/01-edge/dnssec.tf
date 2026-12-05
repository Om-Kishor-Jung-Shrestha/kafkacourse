# DNSSEC signing for the public zone (Route 53). Signed answers let resolvers detect forged DNS data.
#
# IMPORTANT ORDER (see docs/eks/MultiHub-Observability-Identity-Connectivity-Guide.pdf, section 8.6):
#   1. terraform apply            -> the zone is signed, but nothing is enforced yet (no DS record in the parent).
#   2. delegate NS / nameservers at your registrar and wait until `dig NS <domain>` shows the AWS servers.
#   3. only THEN publish the DS record (output `dnssec_ds_record`) at the parent / registrar.
# A DS record published before the zone answers correctly, or removed in the wrong order, makes validating resolvers
# return SERVFAIL for the whole domain.
#
# Route 53 requires an asymmetric ECC_NIST_P256 KMS key in us-east-1 (the key costs about $1/month).

data "aws_caller_identity" "current" {}

resource "aws_kms_key" "dnssec" {
  count                    = var.enable_dnssec ? 1 : 0
  provider                 = aws.us_east_1
  description              = "${var.project_name} Route 53 DNSSEC key-signing key"
  customer_master_key_spec = "ECC_NIST_P256"
  key_usage                = "SIGN_VERIFY"
  deletion_window_in_days  = 7

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "EnableAccountAdministration"
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "AllowRoute53DNSSECSigning"
        Effect    = "Allow"
        Principal = { Service = "dnssec-route53.amazonaws.com" }
        Action    = ["kms:DescribeKey", "kms:GetPublicKey", "kms:Sign"]
        Resource  = "*"
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
          ArnLike      = { "aws:SourceArn" = "arn:aws:route53:::hostedzone/*" }
        }
      },
      {
        Sid       = "AllowRoute53DNSSECGrants"
        Effect    = "Allow"
        Principal = { Service = "dnssec-route53.amazonaws.com" }
        Action    = "kms:CreateGrant"
        Resource  = "*"
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
          Bool         = { "kms:GrantIsForAWSResource" = "true" }
        }
      },
    ]
  })
}

resource "aws_kms_alias" "dnssec" {
  count         = var.enable_dnssec ? 1 : 0
  provider      = aws.us_east_1
  name          = "alias/${var.project_name}-${var.environment}-dnssec"
  target_key_id = aws_kms_key.dnssec[0].key_id
}

resource "aws_route53_key_signing_key" "main" {
  count                      = var.enable_dnssec ? 1 : 0
  hosted_zone_id             = aws_route53_zone.main.zone_id
  key_management_service_arn = aws_kms_key.dnssec[0].arn
  name                       = "${var.project_name}-ksk"
  status                     = "ACTIVE"
}

resource "aws_route53_hosted_zone_dnssec" "main" {
  count          = var.enable_dnssec ? 1 : 0
  hosted_zone_id = aws_route53_key_signing_key.main[0].hosted_zone_id
  depends_on     = [aws_route53_key_signing_key.main]
}
