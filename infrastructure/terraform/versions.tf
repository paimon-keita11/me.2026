terraform {
  required_version = ">= 1.8, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region              = "ap-northeast-1"
  allowed_account_ids = var.expected_aws_account_id == null ? null : [var.expected_aws_account_id]

  default_tags {
    tags = {
      Project     = "me.2026"
      Environment = "hackathon"
      Stack       = var.name
      ManagedBy   = "Terraform"
    }
  }
}
