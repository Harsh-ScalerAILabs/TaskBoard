resource "aws_instance" "server" {
  ami                         = local.ami_id
  instance_type               = var.instance_type
  subnet_id                   = local.public_subnet_id
  vpc_security_group_ids      = [aws_security_group.server.id]
  iam_instance_profile        = aws_iam_instance_profile.server.name
  associate_public_ip_address = true
  monitoring                  = true
  disable_api_termination     = true
  user_data_replace_on_change = true
  user_data = templatefile("${path.module}/templates/bootstrap.sh.tftpl", {
    environment = var.environment
    secret_name = local.secret_name
    aws_region  = var.aws_region
    dns_suffix  = data.aws_partition.current.dns_suffix
    log_group   = aws_cloudwatch_log_group.containers.name
  })

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
  root_block_device {
    volume_type = "gp3"
    volume_size = var.root_volume_size
    encrypted   = true
  }
  tags = { Name = local.name, app = "weekly-tracker", env = var.environment }

  depends_on = [aws_iam_role_policy_attachment.ssm, aws_iam_role_policy.runtime, aws_vpc_security_group_egress_rule.outbound, aws_route.public, aws_route_table_association.public]
  lifecycle {
    prevent_destroy = true
    # A new AMI release must not silently replace the server; OS replacement is a reviewed operation.
    ignore_changes = [ami]
    precondition {
      condition     = var.create_network ? true : data.aws_subnet.server[0].vpc_id == var.vpc_id
      error_message = "The public subnet must belong to vpc_id."
    }
    precondition {
      condition     = data.aws_ami.server.architecture == "arm64" && startswith(data.aws_ami.server.name, "al2023-ami-")
      error_message = "Select an Amazon Linux 2023 ARM64 AMI."
    }
    precondition {
      condition     = contains(data.aws_ec2_instance_type.server.supported_architectures, "arm64")
      error_message = "The instance type must support ARM64 (for example t4g.small)."
    }
  }
}

# A fixed public IP, so DNS keeps pointing at the server across stops and starts.
resource "aws_eip" "server" {
  domain   = "vpc"
  instance = aws_instance.server.id
  tags     = { Name = local.name }
  lifecycle {
    prevent_destroy = true
  }
}
