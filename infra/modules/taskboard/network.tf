# A dedicated VPC: one public subnet for the server, two private subnets (two AZs, as RDS
# requires) for the database. Database subnets have no internet route and no NAT gateway.
data "aws_availability_zones" "available" {
  count = var.create_network ? 1 : 0
  state = "available"
  filter {
    name   = "zone-type"
    values = ["availability-zone"]
  }
}

locals {
  availability_zones = var.create_network ? (
    length(var.availability_zones) == 0 ? slice(data.aws_availability_zones.available[0].names, 0, 2) : var.availability_zones
  ) : []
}

resource "aws_vpc" "taskboard" {
  count                = var.create_network ? 1 : 0
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "${local.name}-vpc" }
}

resource "aws_internet_gateway" "taskboard" {
  count  = var.create_network ? 1 : 0
  vpc_id = aws_vpc.taskboard[0].id
  tags   = { Name = "${local.name}-igw" }
}

resource "aws_subnet" "public" {
  count                   = var.create_network ? 1 : 0
  vpc_id                  = aws_vpc.taskboard[0].id
  cidr_block              = cidrsubnet(var.vpc_cidr, 8, 0)
  availability_zone       = local.availability_zones[0]
  map_public_ip_on_launch = false
  tags                    = { Name = "${local.name}-public", Type = "public" }
}

resource "aws_subnet" "database" {
  count                   = var.create_network ? 2 : 0
  vpc_id                  = aws_vpc.taskboard[0].id
  cidr_block              = cidrsubnet(var.vpc_cidr, 8, 16 + count.index)
  availability_zone       = local.availability_zones[count.index]
  map_public_ip_on_launch = false
  tags                    = { Name = "${local.name}-database-${count.index + 1}", Type = "private" }
}

resource "aws_route_table" "public" {
  count  = var.create_network ? 1 : 0
  vpc_id = aws_vpc.taskboard[0].id
  tags   = { Name = "${local.name}-public" }
}

resource "aws_route" "public" {
  count                  = var.create_network ? 1 : 0
  route_table_id         = aws_route_table.public[0].id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.taskboard[0].id
}

resource "aws_route_table_association" "public" {
  count          = var.create_network ? 1 : 0
  subnet_id      = aws_subnet.public[0].id
  route_table_id = aws_route_table.public[0].id
}

resource "aws_route_table" "database" {
  count  = var.create_network ? 1 : 0
  vpc_id = aws_vpc.taskboard[0].id
  tags   = { Name = "${local.name}-database" }
}

resource "aws_route_table_association" "database" {
  count          = var.create_network ? 2 : 0
  subnet_id      = aws_subnet.database[count.index].id
  route_table_id = aws_route_table.database[0].id
}

data "aws_subnet" "database" {
  for_each = var.create_network ? toset([]) : toset(var.database_subnet_ids)
  id       = each.value
}
