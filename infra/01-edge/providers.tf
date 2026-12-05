provider "aws" {
  region = var.aws_region
  default_tags {
    tags = merge(local.common_tags, var.tags)
  }
}

# CloudFront certificates and CLOUDFRONT-scope WAF must live in us-east-1 whatever the workload region is.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  default_tags {
    tags = merge(local.common_tags, var.tags)
  }
}
