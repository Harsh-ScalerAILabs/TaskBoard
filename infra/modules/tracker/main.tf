# Weekly Tracker on AWS: one EC2 app server (Docker + Caddy) and a private RDS PostgreSQL.
# Modelled on Loop's infrastructure, but every resource here belongs to the tracker alone.
locals {
  name                = var.resource_prefix
  secret_name         = "weekly-tracker/${var.environment}"
  vpc_id              = var.create_network ? aws_vpc.tracker[0].id : var.vpc_id
  public_subnet_id    = var.create_network ? aws_subnet.public[0].id : var.public_subnet_id
  database_subnet_ids = var.create_network ? aws_subnet.database[*].id : var.database_subnet_ids
  ami_id              = var.ami_id != null ? var.ami_id : nonsensitive(data.aws_ssm_parameter.ami[0].value)
}

data "aws_partition" "current" {}

data "aws_ssm_parameter" "ami" {
  count = var.ami_id == null ? 1 : 0
  name  = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

data "aws_ami" "server" {
  owners = ["amazon"]
  filter {
    name   = "image-id"
    values = [local.ami_id]
  }
}

data "aws_ec2_instance_type" "server" {
  instance_type = var.instance_type
}

data "aws_subnet" "server" {
  count = var.create_network ? 0 : 1
  id    = var.public_subnet_id
}
