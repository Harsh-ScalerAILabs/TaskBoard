resource "aws_db_subnet_group" "database" {
  name       = "${local.name}-database"
  subnet_ids = local.database_subnet_ids
  lifecycle {
    precondition {
      condition = var.create_network ? true : (
        length(distinct([for subnet in data.aws_subnet.database : subnet.availability_zone])) >= 2 &&
        alltrue([for subnet in data.aws_subnet.database : subnet.vpc_id == var.vpc_id && !subnet.map_public_ip_on_launch])
      )
      error_message = "Database subnets must be private, in this VPC, and span at least two AZs."
    }
  }
}

# Reject any connection that does not use TLS.
resource "aws_db_parameter_group" "database" {
  name_prefix = "${local.name}-postgres17-"
  family      = "postgres17"
  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_cloudwatch_log_group" "database" {
  for_each          = toset(["postgresql", "upgrade"])
  name              = "/aws/rds/instance/${local.name}-database/${each.key}"
  retention_in_days = var.database_log_retention_days
}

resource "aws_db_instance" "database" {
  identifier                      = "${local.name}-database"
  engine                          = "postgres"
  engine_version                  = var.database_engine_version
  instance_class                  = var.database_instance_class
  db_name                         = "taskboard"
  username                        = "taskboard_admin"
  manage_master_user_password     = true # RDS keeps the admin password in Secrets Manager
  allocated_storage               = var.database_allocated_storage
  max_allocated_storage           = var.database_max_allocated_storage
  storage_type                    = "gp3"
  storage_encrypted               = true
  db_subnet_group_name            = aws_db_subnet_group.database.name
  parameter_group_name            = aws_db_parameter_group.database.name
  vpc_security_group_ids          = [aws_security_group.database.id]
  publicly_accessible             = false
  port                            = 5432
  multi_az                        = var.database_multi_az
  backup_retention_period         = var.database_backup_retention_days
  backup_window                   = "03:00-04:00"
  maintenance_window              = "sun:04:30-sun:05:30"
  auto_minor_version_upgrade      = true
  apply_immediately               = false
  deletion_protection             = true
  skip_final_snapshot             = false
  final_snapshot_identifier       = "${local.name}-final"
  copy_tags_to_snapshot           = true
  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]
  depends_on                      = [aws_cloudwatch_log_group.database]
  lifecycle {
    prevent_destroy = true
  }
}
