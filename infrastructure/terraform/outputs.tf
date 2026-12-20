output "instance_id" {
  description = "Target for AWS Systems Manager Session Manager."
  value       = aws_instance.demo.id
}

output "elastic_ip" {
  description = "Copy this IPv4 address to the chosen DuckDNS domain's current IP field."
  value       = aws_eip.demo.public_ip
}

output "ami_id" {
  description = "Pin this ID in ubuntu_ami_id for repeat deployments."
  value       = aws_instance.demo.ami
}

output "public_hostname" {
  description = "DuckDNS hostname to pass to the deployment script."
  value       = var.public_hostname
}

output "public_url" {
  description = "HTTPS URL after the DuckDNS record and Caddy certificate are ready."
  value       = "https://${var.public_hostname}"
}
