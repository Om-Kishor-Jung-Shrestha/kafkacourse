terraform {
  required_version = ">= 1.6.0, < 2.0.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.95"
    }
  }
  # Partial backend: values come from backend.hcl (see backend.hcl.example) -> terraform init -backend-config=backend.hcl
  backend "s3" {}
}
