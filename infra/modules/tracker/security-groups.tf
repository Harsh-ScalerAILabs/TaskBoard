resource "aws_security_group" "server" {
  name_prefix = "${local.name}-server-"
  description = "Weekly Tracker HTTPS and ACME; administration through SSM, no SSH"
  vpc_id      = local.vpc_id
  tags        = { Name = "${local.name}-server" }
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "web" {
  for_each = {
    http  = { protocol = "tcp", port = 80 }
    https = { protocol = "tcp", port = 443 }
    quic  = { protocol = "udp", port = 443 }
  }
  security_group_id = aws_security_group.server.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = each.value.protocol
  from_port         = each.value.port
  to_port           = each.value.port
  description       = "Public ${each.key}"
}

resource "aws_vpc_security_group_egress_rule" "outbound" {
  security_group_id = aws_security_group.server.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
  description       = "Database, Google OAuth, Slack, ECR, SSM, Secrets Manager, Let's Encrypt and packages"
}

resource "aws_security_group" "database" {
  name_prefix = "${local.name}-database-"
  description = "PostgreSQL only from the Weekly Tracker server"
  vpc_id      = local.vpc_id
  tags        = { Name = "${local.name}-database" }
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "database" {
  security_group_id            = aws_security_group.database.id
  referenced_security_group_id = aws_security_group.server.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
  description                  = "PostgreSQL from the app server"
}
