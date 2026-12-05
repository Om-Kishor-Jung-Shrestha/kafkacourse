# Layer 0 — Terraform remote-state bootstrap. Creates the S3 bucket + DynamoDB lock table that layers 01-edge and 02-eks store their
# state in. THIS layer keeps its own state locally (terraform.tfstate next to this file) because it cannot store state in a bucket that
# does not exist yet; the file is tiny and can be recreated with `terraform import` if lost. Never destroy it while layers 01/02 exist.
terraform {
  required_version = ">= 1.6.0, < 2.0.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.95"
    }
  }
}

variable "aws_region" {
  description = "Region for the state bucket and lock table."
  type        = string
  default     = "ap-southeast-2"
}

variable "state_bucket_name" {
  description = "Globally unique bucket name, e.g. multihub-tfstate-<account-id>. Lowercase letters, digits, hyphens."
  type        = string
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.state_bucket_name))
    error_message = "3-63 characters: lowercase letters, digits and hyphens; must start and end with a letter or digit."
  }
}

variable "lock_table_name" {
  description = "DynamoDB table used for state locking."
  type        = string
  default     = "multihub-tfstate-lock"
}

variable "tags" {
  description = "Extra tags."
  type        = map(string)
  default     = {}
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = merge({ Project = "multihub", Layer = "00-state-bootstrap", ManagedBy = "terraform" }, var.tags)
  }
}

resource "aws_s3_bucket" "state" {
  bucket = var.state_bucket_name
  # State is precious: never let Terraform silently delete it.
  force_destroy = false
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

data "aws_iam_policy_document" "state_tls_only" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "state" {
  bucket     = aws_s3_bucket.state.id
  policy     = data.aws_iam_policy_document.state_tls_only.json
  depends_on = [aws_s3_bucket_public_access_block.state]
}

resource "aws_dynamodb_table" "lock" {
  name         = var.lock_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "LockID"
  attribute {
    name = "LockID"
    type = "S"
  }
  point_in_time_recovery {
    enabled = true
  }
}

output "state_bucket" {
  description = "Put this in infra/01-edge/backend.hcl and infra/02-eks/backend.hcl."
  value       = aws_s3_bucket.state.id
}

output "lock_table" {
  value = aws_dynamodb_table.lock.name
}

output "region" {
  value = var.aws_region
}

output "backend_hcl_edge" {
  description = "Paste into infra/01-edge/backend.hcl"
  value       = <<-EOT
    bucket         = "${aws_s3_bucket.state.id}"
    key            = "multihub/01-edge/terraform.tfstate"
    region         = "${var.aws_region}"
    dynamodb_table = "${aws_dynamodb_table.lock.name}"
    encrypt        = true
  EOT
}

output "backend_hcl_eks" {
  description = "Paste into infra/02-eks/backend.hcl"
  value       = <<-EOT
    bucket         = "${aws_s3_bucket.state.id}"
    key            = "multihub/02-eks/terraform.tfstate"
    region         = "${var.aws_region}"
    dynamodb_table = "${aws_dynamodb_table.lock.name}"
    encrypt        = true
  EOT
}
