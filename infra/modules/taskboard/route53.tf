# Optional: when hosted_zone_id is set, point the domain at the server's fixed IP.
# Otherwise create the DNS A record yourself using the public_ip output.
data "aws_route53_zone" "public" {
  count        = var.hosted_zone_id == null ? 0 : 1
  zone_id      = var.hosted_zone_id
  private_zone = false
}

resource "aws_route53_record" "app" {
  count   = var.hosted_zone_id == null ? 0 : 1
  zone_id = var.hosted_zone_id
  name    = var.domain
  type    = "A"
  ttl     = 300
  records = [aws_eip.server.public_ip]
  lifecycle {
    precondition {
      condition = (
        var.domain == trimsuffix(data.aws_route53_zone.public[0].name, ".") ||
        endswith(var.domain, ".${trimsuffix(data.aws_route53_zone.public[0].name, ".")}")
      )
      error_message = "The domain must belong to the supplied hosted zone."
    }
  }
}
