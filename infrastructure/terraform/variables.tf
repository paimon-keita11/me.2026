variable "name" {
  description = "Unique prefix for the demo stack in this AWS account."
  type        = string
  default     = "me2026-hackathon"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,28}$", var.name))
    error_message = "Use 3–29 characters starting with a lowercase letter, followed by lowercase letters, digits or hyphens."
  }
}

variable "operator_public_key" {
  description = "Dedicated SSH public key for transfer via Session Manager."
  type        = string

  validation {
    condition     = can(regex("^ssh-ed25519 [A-Za-z0-9+/=]+( .*)?$", trimspace(var.operator_public_key)))
    error_message = "Supply a single ssh-ed25519 public key (.pub)."
  }
}

variable "ubuntu_ami_id" {
  description = "Optional known Ubuntu 24.04 amd64 AMI ID for repeatable deployments."
  type        = string
  default     = null

  validation {
    condition     = var.ubuntu_ami_id == null || can(regex("^ami-[a-f0-9]{17}$", var.ubuntu_ami_id))
    error_message = "Set an EC2 AMI ID in ap-northeast-1 or leave this unset."
  }
}

variable "expected_aws_account_id" {
  description = "Optional account ID guard for the reviewed plan and later apply."
  type        = string
  default     = null

  validation {
    condition     = var.expected_aws_account_id == null || can(regex("^[0-9]{12}$", var.expected_aws_account_id))
    error_message = "Use a 12-digit AWS account ID."
  }
}

variable "public_hostname" {
  description = "DuckDNS hostname reserved for the public demo. Manage its address in the DuckDNS dashboard."
  type        = string
  default     = "me-2026.duckdns.org"

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.]duckdns[.]org$", var.public_hostname))
    error_message = "Use a lowercase DuckDNS hostname such as me-2026.duckdns.org."
  }
}
